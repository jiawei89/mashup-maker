"use client";

// Mashup Maker's mixer: two lanes, one primary action, the mashup in place.
// Everything below runs in the visitor's tab — decode, detection, alignment,
// the offline mixdown and the MP3 export. No audio byte leaves the browser.

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import type { RefObject } from "react";
import {
  alignTempo,
  analyzeTrack,
  decodeFile,
  fmtTime,
  PEAK_COUNT,
  renderMix,
  wavBlobOf,
  type Alignment,
  type TrackAnalysis,
} from "../../lib/mashup/engine";
import { encodeMp3 } from "../../lib/mashup/mp3";
import SampleAudioDemo from "./SampleAudioDemo";
import { OfferCard, LimitCard, type PaywallOffer } from "../Paywall";
import { formatMessage, type UiStrings } from "../../lib/ui-strings";

type Slot = "a" | "b";
type Listen = "mashup" | "first" | "second";
type Phase = "idle" | "working" | "ready" | "playing";
type Step = "read" | "detect" | "align" | "render";
type Lane = { file: File; objectUrl: string; analysis?: TrackAnalysis; busy?: boolean };
type Result = { mixUrl: string; alignment: Alignment; durationSec: number };

const AUDIO_ACCEPT = "audio/*,.mp3,.wav,.m4a,.aac,.flac,.ogg,.oga,.opus,.aif,.aiff";
// The guide's checked example pair — Kevin MacLeod, CC BY 3.0, credited in the UI.
const EXAMPLE_A_URL = "/examples/somewhere-sunny.mp3";
const EXAMPLE_A_NAME = "Somewhere Sunny.mp3";
const EXAMPLE_B_URL = "/examples/basic-implosion.mp3";
const EXAMPLE_B_NAME = "Basic Implosion.mp3";
const AUDIO_EXT = /\.(mp3|wav|m4a|aac|flac|ogg|oga|opus|aif|aiff|webm)$/i;
const W = 640;
const H = 150;
const MID = H / 2;

// The pricing contract's entry offer: Pro, $1 for the first month.
const entryOffer = (t: UiStrings): PaywallOffer => ({
  id: "pro-intro",
  tierId: "pro",
  button: t.offerButton,
  terms: t.offerTerms,
  href: "/api/pay/checkout?plan=pro",
});

const MAX_FREE_BYTES = 50 * 1024 * 1024;
const fmtMB = (bytes: number): string => `${Math.round(bytes / (1024 * 1024))} MB`;

export default function MashupTool({ strings: t }: { strings: UiStrings }) {
  const [a, setA] = useState<Lane | null>(null);
  const [b, setB] = useState<Lane | null>(null);
  const [over, setOver] = useState<Slot | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [reason, setReason] = useState<string | null>(null);
  const [errSlot, setErrSlot] = useState<Slot | null>(null);
  const [phase, setPhase] = useState<Phase>("idle");
  const [progress, setProgress] = useState(0);
  const [done, setDone] = useState<Record<Step, boolean>>({ read: false, detect: false, align: false, render: false });
  const [result, setResult] = useState<Result | null>(null);
  const [listen, setListen] = useState<Listen>("mashup");
  const [gainA, setGainA] = useState(1);
  const [gainB, setGainB] = useState(1);
  const [quality, setQuality] = useState(192);
  const [exportPct, setExportPct] = useState<number | null>(null);
  const [exportDone, setExportDone] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [pos, setPos] = useState(0);
  const [dur, setDur] = useState(0);

  const audioRef = useRef<HTMLAudioElement>(null);
  const inputA = useRef<HTMLInputElement>(null);
  const inputB = useRef<HTMLInputElement>(null);
  const work = useRef<{ a?: AudioBuffer; b?: AudioBuffer; bAligned?: AudioBuffer }>({});
  const pendingSeek = useRef<number | null>(null);
  const pendingRender = useRef(false);
  const rearm = useRef<Phase>("idle");

  const ready = Boolean(a?.analysis && b?.analysis);
  const shown = phase === "ready" || phase === "playing";
  const state = shown && playing ? "playing" : phase;

  const setLane = useCallback((slot: Slot, lane: Lane | null) => {
    const apply = (prev: Lane | null): Lane | null => {
      if (prev && (!lane || prev.file !== lane.file)) URL.revokeObjectURL(prev.objectUrl);
      return lane;
    };
    if (slot === "a") setA(apply);
    else setB(apply);
  }, []);

  const discardResult = useCallback(() => {
    setResult((r) => {
      if (r) URL.revokeObjectURL(r.mixUrl);
      return null;
    });
    audioRef.current?.pause();
    setPlaying(false);
    setListen("mashup");
    setExportDone(null);
    setPos(0);
    rearm.current = "idle";
  }, []);

  const analyze = useCallback(
    async (slot: Slot, file: File | undefined) => {
      if (!file) return;
      setError(null);
      setReason(null);
      const typeOk = file.type.startsWith("audio/") || AUDIO_EXT.test(file.name);
      if (!typeOk) {
        setError(t.errUnsupported);
        setReason("unsupported_file");
        setErrSlot(slot);
        setLane(slot, null);
        return;
      }
      if (file.size > MAX_FREE_BYTES) {
        setError(formatMessage(t.errTooLarge, { size: fmtMB(file.size) }));
        setReason("file_too_large");
        setErrSlot(slot);
        setLane(slot, null);
        return;
      }
      const url = URL.createObjectURL(file);
      setLane(slot, { file, objectUrl: url, busy: true });
      try {
        const buffer = await decodeFile(file);
        if (buffer.duration < 0.05) throw new Error("empty");
        const analysis = analyzeTrack(file, buffer);
        work.current[slot] = buffer;
        setLane(slot, { file, objectUrl: url, analysis });
        discardResult();
        setErrSlot(null);
      } catch {
        URL.revokeObjectURL(url);
        setLane(slot, null);
        setError(t.errDecode);
        setReason("decode_failed");
        setErrSlot(slot);
      }
    },
    [discardResult, setLane, t.errDecode, t.errUnsupported],
  );

  const [exBusy, setExBusy] = useState(false);

  // One tap loads the guide's checked pair into both lanes (stays on-device:
  // the files are fetched from this site and decoded in the visitor's tab).
  const loadExamplePair = useCallback(async () => {
    if (exBusy) return;
    setExBusy(true);
    setError(null);
    setReason(null);
    try {
      const grab = (url: string) =>
        fetch(url).then((r) => {
          if (!r.ok) throw new Error(`example ${url}`);
          return r.blob();
        });
      const [blobA, blobB] = await Promise.all([grab(EXAMPLE_A_URL), grab(EXAMPLE_B_URL)]);
      await Promise.all([
        analyze("a", new File([blobA], EXAMPLE_A_NAME, { type: "audio/mpeg" })),
        analyze("b", new File([blobB], EXAMPLE_B_NAME, { type: "audio/mpeg" })),
      ]);
    } catch {
      setError(t.errGeneric);
      setReason("example_load_failed");
      setErrSlot(null);
    } finally {
      setExBusy(false);
    }
  }, [analyze, exBusy, t.errGeneric]);

  const swapLanes = () => {
    const first = a;
    const second = b;
    const buffers = work.current;
    setA(second);
    setB(first);
    work.current = { a: buffers.b, b: buffers.a, bAligned: undefined };
    if (result) discardResult();
  };

  const start = async () => {
    if (!ready) {
      if (!a?.analysis) inputA.current?.focus();
      else inputB.current?.focus();
      return;
    }
    const bufA = work.current.a;
    const bufB = work.current.b;
    const bpmA = a?.analysis?.bpm;
    const bpmB = b?.analysis?.bpm;
    if (!bufA || !bufB || !bpmA || !bpmB) return;
    setError(null);
    setReason(null);
    discardResult();
    setPhase("working");
    setProgress(30);
    setDone({ read: true, detect: true, align: false, render: false });
    await new Promise((r) => setTimeout(r, 30));
    try {
      setProgress(45);
      const al = alignTempo(bufB, bpmA, bpmB);
      work.current.bAligned = al.buffer;
      setDone({ read: true, detect: true, align: true, render: false });
      setProgress(65);
      await new Promise((r) => setTimeout(r, 30));
      const mix = await renderMix(bufA, al.buffer, gainA, gainB);
      const url = URL.createObjectURL(wavBlobOf(mix));
      setResult({ mixUrl: url, alignment: al, durationSec: mix.duration });
      setDone({ read: true, detect: true, align: true, render: true });
      setProgress(100);
      setPhase("ready");
    } catch {
      setError(t.errGeneric);
      setReason("render_failed");
      setPhase("idle");
      setProgress(0);
    }
  };

  // Fader moves remix the mashup in place; the position is kept.
  const remix = useCallback(async () => {
    const bufA = work.current.a;
    const bufB = work.current.bAligned;
    if (!bufA || !bufB) return;
    pendingSeek.current = audioRef.current?.currentTime ?? null;
    try {
      const mix = await renderMix(bufA, bufB, gainA, gainB);
      const url = URL.createObjectURL(wavBlobOf(mix));
      setResult((r) => {
        if (r) URL.revokeObjectURL(r.mixUrl);
        return r ? { ...r, mixUrl: url, durationSec: mix.duration } : r;
      });
    } catch {
      /* keep the last good result */
    }
  }, [gainA, gainB]);

  useEffect(() => {
    if (!result) return;
    if (playing) {
      pendingRender.current = true;
      return;
    }
    const h = window.setTimeout(() => void remix(), 350);
    return () => window.clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gainA, gainB]);

  // Source follows the listen toggle.
  const srcUrl =
    result && listen === "mashup"
      ? result.mixUrl
      : listen === "first"
        ? a?.objectUrl
        : b?.objectUrl;

  const togglePlay = async () => {
    const el = audioRef.current;
    if (!el || !srcUrl) return;
    if (el.paused) {
      try {
        await el.play();
      } catch {
        setError(t.errGeneric);
        setReason("audio_play_failed");
      }
    } else {
      el.pause();
      if (pendingRender.current) {
        pendingRender.current = false;
        void remix();
      }
    }
  };

  const doExport = async () => {
    if (!result || exportPct !== null) return;
    const bufA = work.current.a;
    const bufB = work.current.bAligned;
    if (!bufA || !bufB) return;
    setExportPct(0);
    setExportDone(null);
    setError(null);
    setReason(null);
    try {
      const mix = await renderMix(bufA, bufB, gainA, gainB);
      const blob = await encodeMp3(mix, quality, (f) => setExportPct(Math.round(f * 100)));
      const base = (a?.analysis?.name ?? "song").replace(/\.[^.]+$/, "").replace(/[^\w.-]+/g, "-").slice(0, 40);
      const second = (b?.analysis?.name ?? "song").replace(/\.[^.]+$/, "").replace(/[^\w.-]+/g, "-").slice(0, 40);
      const name = `${base}-x-${second}-mashup.mp3`;
      const href = URL.createObjectURL(blob);
      const link = document.createElement("a");
      link.href = href;
      link.download = name;
      document.body.appendChild(link);
      link.click();
      link.remove();
      window.setTimeout(() => URL.revokeObjectURL(href), 30000);
      setExportDone(t.exportDone);
    } catch {
      setError(t.errGeneric);
      setReason("mp3_encode_failed");
    } finally {
      setExportPct(null);
    }
  };

  const stage = !done.read ? "read" : !done.detect ? "detect" : !done.align ? "align" : "render";
  const stageText = stage === "read" ? t.stageRead : stage === "detect" ? t.stageDetect : stage === "align" ? t.stageAlign : t.stageRender;

  const gap = result ? Math.abs(Math.round(a?.analysis?.bpm ?? 0) - Math.round(b?.analysis?.bpm ?? 0)) : 0;
  const gapText = result
    ? formatMessage(result.alignment.capped ? t.gapCapped : t.gapLine, {
        gap,
        pct: Math.abs(result.alignment.stretchPct).toFixed(1),
      })
    : "";

  const bars = useBarLines(result ? (a?.analysis?.bpm ?? 120) : 0, result ? result.durationSec : 0);
  const anaA = a?.analysis;
  const anaB = b?.analysis;
  const [moreOpen, setMoreOpen] = useState(false);

  return (
    <section
      className="ss-tool"
      data-tool
      data-capability="mashup-maker"
      data-operation="align-and-play"
      data-state={state}
      aria-busy={phase === "working" || exportPct !== null ? true : undefined}
      {...(reason && error ? { "data-task-reason": reason } : {})}
    >
      <div className="ss-lanes">
        <LaneColumn
          slot="a"
          lane={a}
          label={t.laneFirst}
          t={t}
          over={over === "a"}
          inputRef={inputA}
          onPick={(f) => void analyze("a", f)}
          onDragOver={(v) => setOver(v ? "a" : null)}
          errorSlot={errSlot}
          errorText={error}
          errorReason={reason}
        />
        {a || b ? (
          <button type="button" className="ss-swap" onClick={swapLanes} aria-label={t.swap} title={t.swap}>
            ⇄
          </button>
        ) : null}
        <LaneColumn
          slot="b"
          lane={b}
          label={t.laneSecond}
          t={t}
          over={over === "b"}
          inputRef={inputB}
          onPick={(f) => void analyze("b", f)}
          onDragOver={(v) => setOver(v ? "b" : null)}
          errorSlot={errSlot}
          errorText={error}
          errorReason={reason}
        />
      </div>

      {phase === "idle" && (!a || !b) ? (
        <details className="ss-moreoptions" onToggle={(e) => setMoreOpen(e.currentTarget.open)}>
          <summary>{t.moreOptions}</summary>
          {moreOpen ? (
          <div className="ss-moreoptions-body">
            <p className="ss-hint">{t.fileFormats}</p>
            <div className="ss-example">
              <button
                type="button"
                className="ss-secondary"
                data-shipsite-example
                aria-busy={exBusy || undefined}
                onClick={() => void loadExamplePair()}
              >
                {exBusy ? t.exampleLoading : t.exampleBtn}
              </button>
              <p className="ss-hint" data-shipsite-example-credit>
                {t.exampleCredit}{" "}
                <a href="https://creativecommons.org/licenses/by/3.0/" rel="license noopener">
                  CC BY 3.0
                </a>
              </p>
            </div>
          </div>
          ) : null}
        </details>
      ) : null}

      {phase === "working" ? (
        <div className="ss-progress" role="progressbar" aria-label={t.progressLabel} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress}>
          <div className="ss-progress-bar">
            <div className="ss-progress-fill" style={{ width: `${progress}%` }} />
          </div>
          <p className="ss-progress-stage">{stageText}</p>
          <ol className="ss-steps">
            {(["read", "detect", "align", "render"] as Step[]).map((s) => (
              <li key={s} className={done[s] ? "is-done" : s === stage ? "is-now" : undefined}>
                {s === "read" ? t.stageRead : s === "detect" ? t.stageDetect : s === "align" ? t.stageAlign : t.stageRender}
              </li>
            ))}
          </ol>
        </div>
      ) : null}

      {phase === "idle" || phase === "ready" || phase === "playing" ? (
        phase === "idle" ? (
          <div className="ss-action">
            <button
              type="button"
              className={`ss-primary${ready ? "" : " ss-primary--waiting"}`}
              aria-disabled={!ready ? true : undefined}
              onClick={start}
            >
              {ready ? t.alignPlay : a ? t.addSecond : t.addBoth}
            </button>
          </div>
        ) : null
      ) : null}

      <p className="ss-hint">{t.privacyLine}</p>
      {error && errSlot === null ? (
        <div className="ss-errwrap">
          <p className="ss-error" role="alert">
            {error}
          </p>
        </div>
      ) : null}

      <audio
        ref={audioRef}
        src={srcUrl}
        preload="metadata"
        className="ss-audio"
        aria-hidden="true"
        tabIndex={-1}
        onPlay={() => {
          setPlaying(true);
          rearm.current = "playing";
          setPhase("playing");
        }}
        onPause={() => {
          setPlaying(false);
          setPhase((p) => (p === "playing" ? "ready" : p));
        }}
        onEnded={() => {
          setPlaying(false);
          setPhase((p) => (p === "playing" ? "ready" : p));
          setPos(0);
        }}
        onLoadedMetadata={() => {
          const el = audioRef.current;
          if (!el) return;
          setDur(el.duration || 0);
          if (pendingSeek.current != null) {
            try {
              el.currentTime = pendingSeek.current;
            } catch {
              /* ignore */
            }
            pendingSeek.current = null;
          }
        }}
        onTimeUpdate={() => setPos(audioRef.current?.currentTime ?? 0)}
      />

      {result && anaA && anaB ? (
        <div className="ss-result" data-tool-output>
          <h3 className="ss-result-title">{t.resultTitle}</h3>
          <p className="ss-chiprow">
            <span className="ss-chip ss-chip--a">{formatMessage(t.chipBpm, { bpm: Math.round(anaA.bpm) })}</span>
            <span className="ss-chip ss-chip--a">
              {anaA.key.tonic} {anaA.key.mode === "major" ? t.keyMajor : t.keyMinor}
            </span>
            <span className="ss-chip ss-chip--b">{formatMessage(t.chipBpm, { bpm: Math.round(anaB.bpm) })}</span>
            <span className="ss-chip ss-chip--b">
              {anaB.key.tonic} {anaB.key.mode === "major" ? t.keyMajor : t.keyMinor}
            </span>
          </p>
          <p className="ss-gapline">{gapText}</p>
          <WaveGrid peaksA={anaA.peaks} peaksB={anaB.peaks} bars={bars} progress={dur > 0 ? pos / dur : 0} alt={t.waveAlt} />
          <div className="ss-transport">
            <button type="button" className="ss-playbtn" onClick={() => void togglePlay()}>
              <span aria-hidden="true">{playing ? "❚❚" : "▶"}</span>
              <span>{playing ? t.pause : t.play}</span>
            </button>
            <span className="ss-time">{fmtTime(pos)}</span>
            <input
              className="ss-seek"
              type="range"
              aria-label={t.seekLabel}
              min={0}
              max={Math.max(dur, 0.1)}
              step={0.1}
              value={Math.min(pos, dur || 0)}
              onChange={(e) => {
                const el = audioRef.current;
                if (!el) return;
                const v = Number(e.target.value);
                el.currentTime = v;
                setPos(v);
              }}
            />
            <span className="ss-time">{fmtTime(dur)}</span>
          </div>
          <div className="ss-mixline">
            <div className="ss-vol">
              <label htmlFor="vol-a">{t.volumeFirstLabel}</label>
              <input
                id="vol-a"
                type="range"
                min={0}
                max={1.5}
                step={0.05}
                value={gainA}
                onChange={(e) => setGainA(Number(e.target.value))}
              />
              <output htmlFor="vol-a">{Math.round(gainA * 100)}%</output>
            </div>
            <div className="ss-vol">
              <label htmlFor="vol-b">{t.volumeSecondLabel}</label>
              <input
                id="vol-b"
                type="range"
                min={0}
                max={1.5}
                step={0.05}
                value={gainB}
                onChange={(e) => setGainB(Number(e.target.value))}
              />
              <output htmlFor="vol-b">{Math.round(gainB * 100)}%</output>
            </div>
          </div>
          <div className="ss-listen" role="group" aria-label={t.listenLabel}>
            {(
              [
                ["mashup", t.listenMashup],
                ["first", t.listenFirst],
                ["second", t.listenSecond],
              ] as [Listen, string][]
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                className="ss-seg"
                aria-pressed={listen === key}
                disabled={key === "mashup" ? !result : key === "first" ? !a : !b}
                onClick={() => setListen(key)}
              >
                {label}
              </button>
            ))}
          </div>
          <div className="ss-result-actions">
            <button
              type="button"
              className="ss-export"
              onClick={() => void doExport()}
              aria-busy={exportPct !== null ? true : undefined}
            >
              {exportPct !== null ? formatMessage(t.exportWorking, { pct: exportPct }) : t.exportMp3}
            </button>
            {exportDone ? <span className="ss-exportdone">{exportDone}</span> : null}
          </div>
          <details className="ss-moreoptions">
            <summary>{t.moreOptions}</summary>
            <div className="ss-moreoptions-body">
              <label className="ss-quality">
                {t.exportQuality}
                <span className="select-wrap">
                  <select value={quality} onChange={(e) => setQuality(Number(e.target.value))}>
                    <option value={192}>{t.qualityStandard}</option>
                    <option value={320}>{t.qualityHigh}</option>
                  </select>
                </span>
              </label>
            </div>
          </details>
          <div className="ss-afterresult">
            <OfferCard
              moment="result"
              offer={entryOffer(t)}
              title={t.upgradeTitle}
              bullets={[t.offer1, t.offer2, t.offer3]}
              workaround={t.offerFree}
            />
            <SampleAudioDemo t={t} />
          </div>
        </div>
      ) : null}
    </section>
  );
}

function LaneColumn({
  slot,
  lane,
  label,
  t,
  over,
  inputRef,
  onPick,
  onDragOver,
  errorSlot,
  errorText,
  errorReason,
}: {
  slot: Slot;
  lane: Lane | null;
  label: string;
  t: UiStrings;
  over: boolean;
  inputRef: RefObject<HTMLInputElement | null>;
  onPick: (file: File | undefined) => void;
  onDragOver: (over: boolean) => void;
  errorSlot: Slot | null;
  errorText: string | null;
  errorReason: string | null;
}) {
  const analysis = lane?.analysis;
  return (
    <div className="ss-lane">
      <span className="ss-lane-label" id={`lane-label-${slot}`}>
        {label}
      </span>
      <div
        className={`ss-drop${over ? " ss-drop--over" : ""}${lane ? " ss-drop--filled" : ""}`}
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => {
          e.preventDefault();
          onDragOver(true);
        }}
        onDragLeave={() => onDragOver(false)}
        onDrop={(e) => {
          e.preventDefault();
          onDragOver(false);
          onPick(e.dataTransfer.files?.[0]);
        }}
      >
        <input
          ref={inputRef}
          id={`file-${slot}`}
          className="ss-file"
          type="file"
          accept={AUDIO_ACCEPT}
          data-tool-input={slot === "a" ? "g1" : "g2"}
          aria-labelledby={`lane-label-${slot}`}
          onChange={(e) => {
            onPick(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <span className="ss-drop-name">{lane ? lane.file.name : slot === "a" ? t.noFileFirst : t.noFileSecond}</span>
        <span className="choose">{t.chooseFile}</span>
      </div>
      {lane?.busy ? (
        <p className="ss-lane-meta">…</p>
      ) : analysis ? (
        <p className="ss-lane-meta">
          {formatMessage(t.chipBpm, { bpm: Math.round(analysis.bpm) })} · {analysis.key.tonic}{" "}
          {analysis.key.mode === "major" ? t.keyMajor : t.keyMinor} · {fmtTime(analysis.durationSec)}
        </p>
      ) : null}
      {errorSlot === slot && errorText ? (
        <div className="ss-errwrap">
          <p className="ss-error" role="alert">
            {errorText}
          </p>
          {errorReason === "file_too_large" ? (
            <LimitCard
              offer={entryOffer(t)}
              title={t.limitTitle}
              limit={{ free: 50, paid: 200, unit: "megabyte" }}
              freeLabel={t.limitFree}
              paidLabel={t.limitPaid}
              workaround={t.limitWorkaround}
              lang="en"
            />
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

function useBarLines(bpm: number, durationSec: number): number[] {
  return useMemo(() => {
    if (!bpm || !durationSec) return [];
    const barSec = (4 * 60) / bpm;
    const total = durationSec / barSec;
    const k = Math.max(1, Math.ceil(total / 48));
    const out: number[] = [];
    for (let i = 0; i * k <= total; i++) out.push(Math.min(1, (i * k * barSec) / durationSec));
    return out;
  }, [bpm, durationSec]);
}

function WaveGrid({
  peaksA,
  peaksB,
  bars,
  progress,
  alt,
}: {
  peaksA: number[];
  peaksB: number[];
  bars: number[];
  progress: number;
  alt: string;
}) {
  const path = (peaks: number[], dir: 1 | -1): string => {
    const step = W / Math.max(1, peaks.length || PEAK_COUNT);
    let d = "";
    peaks.forEach((p, i) => {
      const h = Math.max(1.5, p * (MID - 8));
      const x = i * step;
      d += `M${x.toFixed(1)} ${MID - dir * 2}v${(-dir * h).toFixed(1)}h${step.toFixed(1)}v${(dir * h).toFixed(1)}z`;
    });
    return d;
  };
  return (
    <svg className="ss-wave" viewBox={`0 0 ${W} ${H}`} preserveAspectRatio="none" role="img" aria-label={alt} focusable="false">
      {bars.map((f, i) => (
        <line key={i} x1={f * W} x2={f * W} y1={6} y2={H - 6} className="ss-wave-grid" />
      ))}
      <path d={path(peaksA, -1)} className="ss-wave-a" />
      <path d={path(peaksB, 1)} className="ss-wave-b" />
      {progress > 0 ? <line x1={progress * W} x2={progress * W} y1={0} y2={H} className="ss-wave-playhead" /> : null}
    </svg>
  );
}
