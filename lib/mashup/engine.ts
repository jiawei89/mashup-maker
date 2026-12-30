"use client";

// The mashup engine: everything the tool computes happens in the visitor's
// tab — decode, BPM and key detection, one-tap tempo alignment (a light
// overlap-add time stretch), per-track waveforms and the beat grid. No audio
// byte leaves the browser.

export const PEAK_COUNT = 160;

export type KeyResult = {
  tonic: string;
  mode: "major" | "minor";
  camelot: string;
  confidence: number;
};

export type TrackAnalysis = {
  name: string;
  durationSec: number;
  bpm: number;
  bpmConfidence: number;
  key: KeyResult;
  peaks: number[];
  firstBeatSec: number;
};

export type Alignment = {
  speed: number;
  stretchPct: number;
  capped: boolean;
  buffer: AudioBuffer;
};

const TONICS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"] as const;
// Camelot numbers walk the circle of fifths from C = 8.
const CAMELOT_BY_PC = [8, 3, 10, 5, 12, 7, 2, 9, 4, 11, 6, 1] as const;

// Krumhansl–Schmuckler pitch profiles.
const KS_MAJOR = [6.35, 2.23, 3.48, 2.33, 4.38, 4.09, 2.52, 5.19, 2.39, 3.66, 2.29, 2.88];
const KS_MINOR = [6.33, 2.68, 3.52, 5.38, 2.6, 3.53, 2.54, 4.75, 3.98, 2.69, 3.34, 3.17];

export async function decodeFile(file: File): Promise<AudioBuffer> {
  const bytes = await file.arrayBuffer();
  const Ctor: typeof AudioContext | undefined =
    typeof window !== "undefined"
      ? window.AudioContext ?? (window as unknown as { webkitAudioContext?: typeof AudioContext }).webkitAudioContext
      : undefined;
  if (!Ctor) throw new Error("web_audio_unavailable");
  const ctx = new Ctor();
  try {
    return await ctx.decodeAudioData(bytes);
  } finally {
    void ctx.close();
  }
}

function monoMix(buffer: AudioBuffer): Float32Array {
  const out = new Float32Array(buffer.length);
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const data = buffer.getChannelData(c);
    for (let i = 0; i < out.length; i++) out[i] += data[i];
  }
  const k = 1 / buffer.numberOfChannels;
  if (k !== 1) for (let i = 0; i < out.length; i++) out[i] *= k;
  return out;
}

/** Onset-strength envelope (positive difference of a short-window RMS). */
function onsetEnvelope(buffer: AudioBuffer): { onset: Float32Array; rate: number } {
  const ch = monoMix(buffer);
  const hop = 512;
  const n = Math.max(2, Math.floor(ch.length / hop));
  const env = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    let sum = 0;
    const off = i * hop;
    for (let j = 0; j < hop; j++) {
      const s = ch[off + j] || 0;
      sum += s * s;
    }
    env[i] = Math.sqrt(sum / hop);
  }
  const onset = new Float32Array(n);
  let max = 0;
  for (let i = 1; i < n; i++) {
    const d = env[i] - env[i - 1];
    onset[i] = d > 0 ? d : 0;
    if (onset[i] > max) max = onset[i];
  }
  if (max > 0) for (let i = 0; i < n; i++) onset[i] /= max;
  return { onset, rate: buffer.sampleRate / hop };
}

export function detectBpm(buffer: AudioBuffer): { bpm: number; confidence: number; firstBeatSec: number } {
  const { onset, rate } = onsetEnvelope(buffer);
  const n = onset.length;
  const minLag = Math.max(4, Math.floor((60 / 200) * rate));
  const maxLag = Math.min(n - 2, Math.ceil((60 / 60) * rate));
  let bestLag = minLag;
  let bestScore = -1;
  let scoreSum = 0;
  let scoreCount = 0;
  const onsetSum = (lag: number): number => {
    let s = 0;
    for (let i = lag; i < n; i++) s += onset[i] * onset[i - lag];
    return s / (n - lag);
  };
  for (let lag = minLag; lag <= maxLag; lag++) {
    const s = onsetSum(lag);
    let score = s;
    const l2 = lag * 2;
    if (l2 < n) score += 0.5 * onsetSum(l2);
    const lh = Math.floor(lag / 2);
    if (lh >= minLag) score += 0.25 * onsetSum(lh);
    scoreSum += score;
    scoreCount += 1;
    if (score > bestScore) {
      bestScore = score;
      bestLag = lag;
    }
  }
  const y0 = onsetSum(bestLag - 1);
  const y1 = onsetSum(bestLag);
  const y2 = onsetSum(bestLag + 1);
  const denom = y0 - 2 * y1 + y2;
  const shift = denom !== 0 ? (0.5 * (y0 - y2)) / denom : 0;
  const lagFloat = Math.max(1, bestLag + Math.max(-1, Math.min(1, shift)));
  let bpm = (60 * rate) / lagFloat;
  // Fold into the musical range [84, 168).
  while (bpm < 84) bpm *= 2;
  while (bpm >= 168) bpm /= 2;
  const mean = scoreCount > 0 ? scoreSum / scoreCount : 0;
  const confidence = mean > 0 ? Math.max(0, Math.min(1, (bestScore / mean - 1) / 2)) : 0;
  // First strong onset = where the beat grid starts.
  let firstBeatSec = 0;
  const threshold = 0.3;
  for (let i = 1; i < n; i++) {
    if (onset[i] >= threshold) {
      firstBeatSec = i / rate;
      break;
    }
  }
  return { bpm: Math.round(bpm * 10) / 10, confidence, firstBeatSec };
}

export function detectKey(buffer: AudioBuffer): KeyResult {
  const ch = monoMix(buffer);
  const sr = buffer.sampleRate;
  const N = 4096;
  const hann = new Float32Array(N);
  for (let i = 0; i < N; i++) hann[i] = 0.5 * (1 - Math.cos((2 * Math.PI * i) / (N - 1)));
  const windows = Math.min(160, Math.max(1, Math.floor(ch.length / N)));
  const step = Math.max(N, Math.floor((ch.length - N) / windows));
  const chroma = new Float32Array(12);
  const re = new Float32Array(N);
  const im = new Float32Array(N);
  for (let w = 0; w < windows; w++) {
    const off = w * step;
    if (off + N > ch.length) break;
    for (let i = 0; i < N; i++) {
      re[i] = (ch[off + i] || 0) * hann[i];
      im[i] = 0;
    }
    fftInPlace(re, im);
    for (let k = 2; k < N / 2; k++) {
      const freq = (k * sr) / N;
      if (freq < 55 || freq > 2093) continue;
      const mag = Math.sqrt(re[k] * re[k] + im[k] * im[k]);
      if (mag <= 0) continue;
      const midi = 69 + 12 * Math.log2(freq / 440);
      const pc = ((Math.round(midi) % 12) + 12) % 12;
      chroma[pc] += Math.sqrt(mag);
    }
  }
  let chromaMax = 0;
  for (let i = 0; i < 12; i++) if (chroma[i] > chromaMax) chromaMax = chroma[i];
  if (chromaMax > 0) for (let i = 0; i < 12; i++) chroma[i] /= chromaMax;

  let best = { r: -2, pc: 0, mode: "major" as "major" | "minor" };
  let second = -2;
  for (let pc = 0; pc < 12; pc++) {
    const rMaj = pearson(chroma, rotate(KS_MAJOR, pc));
    const rMin = pearson(chroma, rotate(KS_MINOR, pc));
    if (rMaj > best.r) {
      second = best.r;
      best = { r: rMaj, pc, mode: "major" };
    } else if (rMaj > second) {
      second = rMaj;
    }
    if (rMin > best.r) {
      second = best.r;
      best = { r: rMin, pc, mode: "minor" };
    } else if (rMin > second) {
      second = rMin;
    }
  }
  const tonic = TONICS[best.pc];
  const camelot = `${CAMELOT_BY_PC[best.pc]}${best.mode === "major" ? "B" : "A"}`;
  return { tonic, mode: best.mode, camelot, confidence: Math.max(0, best.r) };
}

function rotate(profile: number[], tonic: number): number[] {
  const out = new Array<number>(12);
  for (let i = 0; i < 12; i++) out[i] = profile[(((i - tonic) % 12) + 12) % 12];
  return out;
}

function pearson(a: ArrayLike<number>, b: number[]): number {
  const n = a.length;
  let ma = 0;
  let mb = 0;
  for (let i = 0; i < n; i++) {
    ma += a[i];
    mb += b[i];
  }
  ma /= n;
  mb /= n;
  let num = 0;
  let da = 0;
  let dbb = 0;
  for (let i = 0; i < n; i++) {
    const x = a[i] - ma;
    const y = b[i] - mb;
    num += x * y;
    da += x * x;
    dbb += y * y;
  }
  const den = Math.sqrt(da * dbb);
  return den === 0 ? 0 : num / den;
}

/** In-place radix-2 FFT. */
function fftInPlace(re: Float32Array, im: Float32Array): void {
  const n = re.length;
  for (let i = 1, j = 0; i < n; i++) {
    let bit = n >> 1;
    for (; j & bit; bit >>= 1) j ^= bit;
    j ^= bit;
    if (i < j) {
      const tr = re[i];
      re[i] = re[j];
      re[j] = tr;
      const ti = im[i];
      im[i] = im[j];
      im[j] = ti;
    }
  }
  for (let len = 2; len <= n; len <<= 1) {
    const ang = (-2 * Math.PI) / len;
    const wr = Math.cos(ang);
    const wi = Math.sin(ang);
    for (let i = 0; i < n; i += len) {
      let cr = 1;
      let ci = 0;
      for (let k = 0; k < len / 2; k++) {
        const ur = re[i + k];
        const ui = im[i + k];
        const vr = re[i + k + len / 2] * cr - im[i + k + len / 2] * ci;
        const vi = re[i + k + len / 2] * ci + im[i + k + len / 2] * cr;
        re[i + k] = ur + vr;
        im[i + k] = ui + vi;
        re[i + k + len / 2] = ur - vr;
        im[i + k + len / 2] = ui - vi;
        const ncr = cr * wr - ci * wi;
        ci = cr * wi + ci * wr;
        cr = ncr;
      }
    }
  }
}

export function peaksOf(buffer: AudioBuffer, count = PEAK_COUNT): number[] {
  const ch = monoMix(buffer);
  const peaks: number[] = new Array(count).fill(0);
  const per = Math.max(1, Math.floor(ch.length / count));
  for (let b = 0; b < count; b++) {
    const start = b * per;
    const end = Math.min(ch.length, start + per);
    let peak = 0;
    for (let i = start; i < end; i++) {
      const v = Math.abs(ch[i]);
      if (v > peak) peak = v;
    }
    peaks[b] = peak;
  }
  const max = Math.max(...peaks, 0.0001);
  return peaks.map((p) => Math.max(0.06, p / max));
}

export function analyzeTrack(file: File, buffer: AudioBuffer): TrackAnalysis {
  const { bpm, confidence, firstBeatSec } = detectBpm(buffer);
  const key = detectKey(buffer);
  return {
    name: file.name,
    durationSec: buffer.duration,
    bpm,
    bpmConfidence: confidence,
    key,
    peaks: peaksOf(buffer),
    firstBeatSec,
  };
}

export const MAX_STRETCH = 0.3;

/**
 * One-tap tempo alignment: the second song is time-stretched (overlap-add
 * windows, so pitch stays put) so its tempo sits on the first song's grid.
 * Gaps beyond ±30% are capped and reported.
 */
export function alignTempo(buffer: AudioBuffer, fromBpm: number, toBpm: number): Alignment {
  const raw = toBpm / fromBpm;
  const speed = Math.max(1 - MAX_STRETCH, Math.min(1 + MAX_STRETCH, raw));
  const capped = Math.abs(raw - 1) > MAX_STRETCH + 1e-9;
  const stretched = timeStretch(buffer, speed);
  return { speed, stretchPct: Math.round((speed - 1) * 1000) / 10, capped, buffer: stretched };
}

export function timeStretch(buffer: AudioBuffer, speed: number): AudioBuffer {
  const frame = 2048;
  const hopOut = frame / 2;
  const hopIn = Math.max(1, Math.round(hopOut * speed));
  const outLen = Math.max(frame * 2, Math.ceil(buffer.length / speed) + frame);
  const ctx = new OfflineAudioContext(buffer.numberOfChannels, outLen, buffer.sampleRate);
  const out = ctx.createBuffer(buffer.numberOfChannels, outLen, buffer.sampleRate);
  const win = new Float32Array(frame);
  for (let i = 0; i < frame; i++) win[i] = 0.5 - 0.5 * Math.cos((2 * Math.PI * i) / (frame - 1));
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const src = buffer.getChannelData(c);
    const dst = out.getChannelData(c);
    let outPos = 0;
    let inPos = 0;
    while (outPos + frame <= outLen && inPos + frame <= src.length) {
      for (let i = 0; i < frame; i++) dst[outPos + i] += src[inPos + i] * win[i];
      outPos += hopOut;
      inPos += hopIn;
    }
  }
  return out;
}

/** 16-bit PCM WAV blob (hands the aligned second song to the preview element). */
export function wavBlobOf(buffer: AudioBuffer): Blob {
  const channels = buffer.numberOfChannels;
  const len = buffer.length;
  const bytesPerSample = 2;
  const blockAlign = channels * bytesPerSample;
  const dataSize = len * blockAlign;
  const view = new DataView(new ArrayBuffer(44 + dataSize));
  const writeStr = (off: number, s: string): void => {
    for (let i = 0; i < s.length; i++) view.setUint8(off + i, s.charCodeAt(i));
  };
  writeStr(0, "RIFF");
  view.setUint32(4, 36 + dataSize, true);
  writeStr(8, "WAVE");
  writeStr(12, "fmt ");
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, channels, true);
  view.setUint32(24, buffer.sampleRate, true);
  view.setUint32(28, buffer.sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeStr(36, "data");
  view.setUint32(40, dataSize, true);
  let off = 44;
  const data: Float32Array[] = [];
  for (let c = 0; c < channels; c++) data.push(buffer.getChannelData(c));
  for (let i = 0; i < len; i++) {
    for (let c = 0; c < channels; c++) {
      let s = data[c][i];
      s = s < -1 ? -1 : s > 1 ? s : s;
      view.setInt16(off, s < 0 ? s * 0x8000 : s * 0x7fff, true);
      off += 2;
    }
  }
  return new Blob([view.buffer], { type: "audio/wav" });
}

/** Offline mixdown at the current fader positions — the MP3 export's source. */
export async function renderMix(
  a: AudioBuffer,
  b: AudioBuffer,
  gainA: number,
  gainB: number,
  offsetSec = 0,
): Promise<AudioBuffer> {
  const sr = a.sampleRate;
  // The fine offset places the second song: positive starts it later against
  // the first song's downbeat, negative pulls it earlier under the first song.
  const len = Math.max(1, Math.ceil(Math.max(a.duration, b.duration + offsetSec) * sr));
  const ctx = new OfflineAudioContext(2, len, sr);
  const ga = ctx.createGain();
  ga.gain.value = gainA;
  const gb = ctx.createGain();
  gb.gain.value = gainB;
  const sa = ctx.createBufferSource();
  sa.buffer = a;
  sa.connect(ga).connect(ctx.destination);
  const sb = ctx.createBufferSource();
  sb.buffer = b;
  sb.connect(gb).connect(ctx.destination);
  sa.start(0);
  if (offsetSec >= 0) sb.start(offsetSec);
  else sb.start(0, -offsetSec);
  return ctx.startRendering();
}

export function fmtTime(sec: number): string {
  const s = Math.max(0, Math.floor(sec));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
}
