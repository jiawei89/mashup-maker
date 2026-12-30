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
type Phase = "idle" | "working" | "ready" | "playing" | "hint";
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

// What GET /api/pay/plan answers for a signed-in visitor.
type PlanInfo = { plan: string; separations_remaining: number; separations_limit: number };

// The one-time add-on the pricing contract sells beside Pro's monthly credits.
const packOffer = (t: UiStrings): PaywallOffer => ({
  id: "creator-pack",
  tierId: "creator-pack",
  button: t.packButton,
  terms: t.packTerms,
  href: "/api/pay/checkout?plan=creator-pack",
});

// The visitor's own last input files, kept on this device (IndexedDB), so a
// checkout round trip or an accidental reload brings both songs back. Nothing
// is uploaded; the store expires after 6 hours.
type SavedLanes = { a?: File; b?: File; at: number };
const LANES_DB = "mashup-maker";
const LANES_STORE = "lanes";
const LANES_KEY = "picked";
const LANES_TTL_MS = 6 * 60 * 60 * 1000;

function lanesDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      const open = indexedDB.open(LANES_DB, 1);
      open.onupgradeneeded = () => {
        if (!open.result.objectStoreNames.contains(LANES_STORE)) open.result.createObjectStore(LANES_STORE);
      };
      open.onsuccess = () => resolve(open.result);
      open.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
}

async function lanesSave(files: { a?: File; b?: File }): Promise<void> {
  const db = await lanesDb();
  if (!db) return;
  await new Promise<void>((resolve) => {
    try {
      const tx = db.transaction(LANES_STORE, "readwrite");
      tx.objectStore(LANES_STORE).put({ a: files.a, b: files.b, at: Date.now() }, LANES_KEY);
      tx.oncomplete = () => resolve();
      tx.onerror = () => resolve();
      tx.onabort = () => resolve();
    } catch {
      resolve();
    }
  });
  db.close();
}

async function lanesLoad(): Promise<SavedLanes | null> {
  const db = await lanesDb();
  if (!db) return null;
  const saved = await new Promise<SavedLanes | null>((resolve) => {
    try {
      const req = db.transaction(LANES_STORE, "readonly").objectStore(LANES_STORE).get(LANES_KEY);
      req.onsuccess = () => resolve((req.result as SavedLanes | undefined) ?? null);
      req.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  });
  db.close();
  if (!saved || (!saved.a && !saved.b)) return null;
  if (Date.now() - (saved.at ?? 0) > LANES_TTL_MS) return null;
  return saved;
}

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
  // Fine offset in seconds: positive starts the second song later.
  const [offsetFine, setOffsetFine] = useState(0);
  const [quality, setQuality] = useState(192);
  const [exportPct, setExportPct] = useState<number | null>(null);
  const [exportDone, setExportDone] = useState<string | null>(null);
  const [planInfo, setPlanInfo] = useState<PlanInfo | null>(null);
  const [sepSlot, setSepSlot] = useState<Slot | null>(null);
  const [sepStems, setSepStems] = useState<{ name: string; vocals: string; backing: string; remaining?: number } | null>(null);
  const [sepError, setSepError] = useState<"not_connected" | "credits" | "plan" | "generic" | null>(null);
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
  const paidPlan = planInfo && planInfo.plan !== "free" ? planInfo : null;
  const shown = phase === "ready" || phase === "playing";
  // The tool reader reads a finished interaction from data-state="result"
  // (terminal values: result/success/error); "ready"/"hint" are internal names.
  const state = shown && playing ? "playing" : phase === "ready" || phase === "hint" ? "result" : phase;

  // The export's file name, shown before the run so the visitor knows what arrives.
  const exportName = useMemo(() => {
    const slug = (n: string) => n.replace(/\.[^.]+$/, "").replace(/[^\w.-]+/g, "-").slice(0, 40);
    return `${slug(a?.analysis?.name ?? "song")}-x-${slug(b?.analysis?.name ?? "song")}-mashup.mp3`;
  }, [a, b]);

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
      setPhase((p) => (p === "hint" ? "idle" : p));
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
      // One lane analysed: the press answers with the missing-lane hint as the
      // tool's own output, so the button is never dead for the visitor.
      if (a?.analysis || b?.analysis) {
        setPhase("hint");
        return;
      }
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
      const mix = await renderMix(bufA, al.buffer, gainA, gainB, offsetFine);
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
      const mix = await renderMix(bufA, bufB, gainA, gainB, offsetFine);
      const url = URL.createObjectURL(wavBlobOf(mix));
      setResult((r) => {
        if (r) URL.revokeObjectURL(r.mixUrl);
        return r ? { ...r, mixUrl: url, durationSec: mix.duration } : r;
      });
    } catch {
      /* keep the last good result */
    }
  }, [gainA, gainB, offsetFine]);

  useEffect(() => {
    if (!result) return;
    if (playing) {
      pendingRender.current = true;
      return;
    }
    const h = window.setTimeout(() => void remix(), 350);
    return () => window.clearTimeout(h);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [gainA, gainB, offsetFine]);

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
      const mix = await renderMix(bufA, bufB, gainA, gainB, offsetFine);
      const blob = await encodeMp3(mix, quality, (f) => setExportPct(Math.round(f * 100)));
      const name = exportName;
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

  // The signed-in visitor's plan and remaining credits: the badge and the stem
  // controls both read it. Anonymous visitors keep the free tool exactly as it
  // was — no fetch succeeds, no paid surface appears.
  useEffect(() => {
    let dead = false;
    fetch("/api/pay/plan")
      .then((r) => (r.ok ? (r.json() as Promise<PlanInfo>) : null))
      .then((plan) => {
        if (!dead && plan && typeof plan.plan === "string") setPlanInfo(plan);
      })
      .catch(() => {});
    return () => {
      dead = true;
    };
  }, []);

  // Bring the visitor's own files back after a reload or a checkout round
  // trip; keep the store current whenever a lane changes.
  const restoredRef = useRef(false);
  useEffect(() => {
    if (restoredRef.current) return;
    restoredRef.current = true;
    void lanesLoad().then((saved) => {
      if (saved?.a) void analyze("a", saved.a);
      if (saved?.b) void analyze("b", saved.b);
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useEffect(() => {
    const firstFile = a?.file;
    const secondFile = b?.file;
    if (firstFile || secondFile) void lanesSave({ a: firstFile, b: secondFile });
  }, [a?.file, b?.file]);

  // Pro's paid channel: one song in, its stems back as lossless WAVs. A failed
  // call keeps everything on screen and spends no credit — the server counts
  // only completed separations.
  const runSeparation = async (slot: Slot) => {
    if (sepSlot) return;
    const file = (slot === "a" ? a : b)?.file;
    if (!file) return;
    setSepSlot(slot);
    setSepStems(null);
    setSepError(null);
    try {
      const form = new FormData();
      form.append("audio", file);
      const res = await fetch("/api/separate", { method: "POST", body: form });
      const data = (await res.json().catch(() => null)) as
        | { vocals_url?: string; accompaniment_url?: string; remaining?: number; error?: string }
        | null;
      if (data && typeof data.remaining === "number" && planInfo) {
        setPlanInfo({ ...planInfo, separations_remaining: data.remaining });
      }
      if (!res.ok) {
        setSepError(
          data?.error === "replicate_not_connected"
            ? "not_connected"
            : res.status === 402
              ? "plan"
              : res.status === 429
                ? "credits"
                : "generic",
        );
        return;
      }
      if (!data?.vocals_url || !data?.accompaniment_url) {
        setSepError("generic");
        return;
      }
      setSepStems({ name: file.name, vocals: data.vocals_url, backing: data.accompaniment_url, remaining: data.remaining });
    } catch {
      setSepError("generic");
    } finally {
      setSepSlot(null);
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
      data-capability="mashup-tool"
      data-operation="align-and-play"
      data-state={state}
      aria-busy={phase === "working" || exportPct !== null || sepSlot !== null ? true : undefined}
      {...(reason && error ? { "data-task-reason": reason } : {})}
    >
      {paidPlan ? (
        <p className="ss-planbadge" data-shipsite-plan>
          {paidPlan.plan === "creator-pack"
            ? formatMessage(t.planBadgePack, { n: paidPlan.separations_remaining })
            : formatMessage(t.planBadgePro, { n: paidPlan.separations_remaining })}
        </p>
      ) : null}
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

      <div className="ss-mixline">
        <div className="ss-vol">
          <label htmlFor="vol-a">{t.volumeFirstLabel}</label>
          <input
            id="vol-a"
            type="range"
            min={0}
            max={150}
            step={5}
            value={Math.round(gainA * 100)}
            data-tool-input="volume-a"
            onChange={(e) => setGainA(Number(e.target.value) / 100)}
          />
          <output htmlFor="vol-a">{Math.round(gainA * 100)}%</output>
        </div>
        <div className="ss-vol">
          <label htmlFor="vol-b">{t.volumeSecondLabel}</label>
          <input
            id="vol-b"
            type="range"
            min={0}
            max={150}
            step={5}
            value={Math.round(gainB * 100)}
            data-tool-input="volume-b"
            onChange={(e) => setGainB(Number(e.target.value) / 100)}
          />
          <output htmlFor="vol-b">{Math.round(gainB * 100)}%</output>
        </div>
        <div className="ss-offset">
          <label htmlFor="offset-fine">{t.offsetFineLabel}</label>
          <input
            id="offset-fine"
            type="number"
            min={-2}
            max={2}
            step={0.05}
            value={offsetFine}
            data-tool-input="offset-fine"
            onChange={(e) => setOffsetFine(Math.max(-2, Math.min(2, Number(e.target.value) || 0)))}
          />
          <span className="ss-unit" aria-hidden="true">
            s
          </span>
        </div>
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

      {phase === "idle" || phase === "hint" ? (
          <>
            <div className="ss-action capability-actions">
              <button
                type="button"
                className={`ss-primary primary${ready ? "" : " ss-primary--waiting"}`}
                aria-disabled={phase === "idle" && !ready && !a?.analysis && !b?.analysis ? true : undefined}
                onClick={start}
              >
                {ready ? t.alignPlay : a && !b ? t.addSecond : t.addBoth}
              </button>
            </div>
            {phase === "hint" ? (
              <div className="ss-result ss-result--hint" data-tool-output>
                <p className="ss-hint" role="status">
                  {a?.analysis ? t.addSecond : t.addBoth}
                </p>
              </div>
            ) : null}
          </>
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
          <p className="ss-savesas">{formatMessage(t.savesAs, { name: exportName })}</p>
          {paidPlan ? (
            <div className="ss-sep">
              <p className="ss-sep-title">{t.sepTitle}</p>
              <div className="ss-sep-actions">
                {(["a", "b"] as Slot[]).map((slot) => (
                  <button
                    key={slot}
                    type="button"
                    className="ss-secondary ss-sepbtn"
                    onClick={() => void runSeparation(slot)}
                    aria-busy={sepSlot === slot || undefined}
                    disabled={sepSlot !== null || paidPlan.separations_remaining <= 0}
                  >
                    {slot === "a" ? t.sepFirst : t.sepSecond}
                  </button>
                ))}
              </div>
              {sepSlot ? (
                <p className="ss-hint" role="status">
                  {formatMessage(t.sepWorking, { name: (sepSlot === "a" ? a : b)?.file.name ?? "" })}
                </p>
              ) : null}
              {sepStems ? (
                <p className="ss-hint">
                  {formatMessage(t.sepDone, { name: sepStems.name })}{" "}
                  <a href={sepStems.vocals} target="_blank" rel="noreferrer">
                    {t.sepVocals}
                  </a>{" · "}
                  <a href={sepStems.backing} target="_blank" rel="noreferrer">
                    {t.sepBacking}
                  </a>
                  {typeof sepStems.remaining === "number" ? ` — ${formatMessage(t.sepCreditsLeft, { n: sepStems.remaining })}` : ""}
                </p>
              ) : null}
              {sepError ? (
                <p className="ss-error" role="alert">
                  {sepError === "not_connected"
                    ? t.sepNotConnected
                    : sepError === "credits"
                      ? t.sepCreditsOut
                      : sepError === "plan"
                        ? t.sepNeedPlan
                        : t.sepFailed}
                </p>
              ) : null}
              {paidPlan && (paidPlan.separations_remaining <= 0 || sepError === "credits") ? (
                <LimitCard
                  offer={packOffer(t)}
                  title={formatMessage(t.creditsOutTitle, { n: paidPlan.separations_limit })}
                  limit={{ free: 0, paid: paidPlan.separations_limit, unit: "credit" }}
                  freeLabel={t.limitFree}
                  paidLabel={t.limitPaid}
                  workaround={t.creditsOutReset}
                  lang="en"
                />
              ) : null}
            </div>
          ) : null}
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
            {!paidPlan ? (
              <OfferCard
                moment="result"
                offer={entryOffer(t)}
                title={t.upgradeTitle}
                bullets={[t.offer1, t.offer2, t.offer3]}
                workaround={t.offerFree}
              />
            ) : null}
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
          data-tool-input={slot === "a" ? "track-a" : "track-b"}
          aria-labelledby={`lane-label-${slot}`}
          onChange={(e) => {
            onPick(e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <span className="ss-drop-name">{lane ? lane.file.name : slot === "a" ? t.noFileFirst : t.noFileSecond}</span>
        <button
          type="button"
          className="choose"
          aria-controls={`file-${slot}`}
          onClick={(e) => {
            e.stopPropagation();
            inputRef.current?.click();
          }}
        >
          {t.chooseFile}
        </button>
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
