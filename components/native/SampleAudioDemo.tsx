"use client";

import { useEffect, useRef, useState } from "react";
import type { UiStrings } from "../../lib/ui-strings";

// The upgrade card's "hear the difference" sample. A small clip this tab
// synthesizes with WebAudio — never the visitor's songs or result — played
// twice: as a lossless master (what Pro's WAV export keeps) and through the
// band limit a lossy MP3 encode applies (what the free export smooths away).
// Marked data-shipsite-sample so the measurement kit keeps it out of the
// tool's metrics. The card's terms line says plainly that it is a synthetic
// example, not a result of the visitor's mix.
type Version = "pro" | "free";

async function renderSample(): Promise<AudioBuffer> {
  const rate = 44100;
  const ctx = new OfflineAudioContext(2, rate * 4, rate);
  const master = ctx.createGain();
  master.gain.value = 0.8;
  master.connect(ctx.destination);

  const tone = (time: number, hz: number, dur: number, type: OscillatorType, gain: number, lowpassHz?: number) => {
    const osc = ctx.createOscillator();
    osc.type = type;
    osc.frequency.value = hz;
    const amp = ctx.createGain();
    amp.gain.setValueAtTime(0, time);
    amp.gain.linearRampToValueAtTime(gain, time + 0.02);
    amp.gain.exponentialRampToValueAtTime(0.001, time + dur);
    let out: AudioNode = amp;
    if (lowpassHz) {
      const shape = ctx.createBiquadFilter();
      shape.type = "lowpass";
      shape.frequency.value = lowpassHz;
      amp.connect(shape);
      out = shape;
    }
    osc.connect(amp);
    out.connect(master);
    osc.start(time);
    osc.stop(time + dur + 0.05);
  };

  const cymbal = (time: number, dur: number) => {
    const len = Math.max(1, Math.floor(rate * dur));
    const noise = ctx.createBuffer(1, len, rate);
    const data = noise.getChannelData(0);
    for (let i = 0; i < len; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / len) ** 2;
    const src = ctx.createBufferSource();
    src.buffer = noise;
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 9000;
    const amp = ctx.createGain();
    amp.gain.value = 0.5;
    src.connect(hp);
    hp.connect(amp);
    amp.connect(master);
    src.start(time);
  };

  // A tiny tune with real high-frequency content (the hats), so the
  // compressed side has something audible to lose.
  const melody = [523.25, 659.25, 783.99, 880, 783.99, 659.25, 587.33, 523.25];
  melody.forEach((hz, i) => tone(i * 0.5, hz, 0.42, "sawtooth", 0.22, 5200));
  tone(0, 130.81, 4, "triangle", 0.18);
  tone(0, 196, 4, "triangle", 0.14);
  cymbal(2, 1.6);
  cymbal(3.25, 0.6);

  return ctx.startRendering();
}

export default function SampleAudioDemo({ t }: { t: UiStrings }) {
  const [playing, setPlaying] = useState<Version | null>(null);
  const [preparing, setPreparing] = useState(false);
  const [failed, setFailed] = useState(false);
  const clip = useRef<AudioBuffer | null>(null);
  const ctx = useRef<AudioContext | null>(null);
  const live = useRef<AudioBufferSourceNode | null>(null);

  const stop = () => {
    const node = live.current;
    live.current = null;
    if (node) {
      try {
        node.stop();
      } catch {
        /* already stopped */
      }
      node.disconnect();
    }
    setPlaying(null);
  };

  // Anything that plays can be stopped from where it was started: the button
  // toggles, and leaving the result area stops the sound.
  useEffect(
    () => () => {
      const node = live.current;
      live.current = null;
      if (node) {
        try {
          node.stop();
        } catch {
          /* already stopped */
        }
        node.disconnect();
      }
      void ctx.current?.close();
    },
    [],
  );

  const play = async (version: Version) => {
    if (playing === version) {
      stop();
      return;
    }
    stop();
    try {
      if (!clip.current) {
        setPreparing(true);
        clip.current = await renderSample();
        setPreparing(false);
      }
      ctx.current ??= new AudioContext();
      await ctx.current.resume();
      const src = ctx.current.createBufferSource();
      src.buffer = clip.current;
      if (version === "free") {
        // The honest model of the free MP3: the encode's band limit. The
        // card's terms line says the example is a simplified synthetic one.
        const limit = ctx.current.createBiquadFilter();
        limit.type = "lowpass";
        limit.frequency.value = 15500;
        src.connect(limit);
        limit.connect(ctx.current.destination);
      } else {
        src.connect(ctx.current.destination);
      }
      src.onended = () => {
        if (live.current === src) {
          live.current = null;
          setPlaying(null);
        }
      };
      src.start();
      live.current = src;
      setPlaying(version);
    } catch {
      setPreparing(false);
      setFailed(true);
    }
  };

  return (
    <div className="ss-sample" data-shipsite-sample="hear-the-difference">
      <p className="ss-sample-title">{t.sampleTitle}</p>
      <div className="ss-sample-versions" role="group" aria-label={t.sampleTitle}>
        {(
          [
            ["pro", t.samplePro],
            ["free", t.sampleFree],
          ] as [Version, string][]
        ).map(([version, label]) => (
          <div className="ss-sample-row" key={version}>
            <span className="ss-sample-label">{label}</span>
            <button
              type="button"
              className="ss-seg ss-sample-btn"
              aria-pressed={playing === version}
              disabled={preparing}
              onClick={() => void play(version)}
            >
              {preparing ? t.samplePreparing : playing === version ? t.pause : t.play}
            </button>
          </div>
        ))}
      </div>
      <p className="ss-upgrade-terms">{failed ? t.sampleFailed : t.sampleNote}</p>
    </div>
  );
}
