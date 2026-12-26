"use client";

// The /mashup-songs/ guide's fit checker: two songs in, each track's tempo
// and key out. It is the site's own detection engine (lib/mashup/engine),
// preset for exactly the pair question the page promises — nothing else.
// Every byte stays in the visitor's browser, like the mixer.

import { useCallback, useRef, useState } from "react";
import { analyzeTrack, decodeFile, fmtTime, type TrackAnalysis } from "../../lib/mashup/engine";

const AUDIO_ACCEPT = "audio/*,.mp3,.wav,.m4a,.aac,.flac,.ogg,.oga,.opus,.aif,.aiff";
// The guide's licensed example pair — Kevin MacLeod, CC BY 3.0, the same
// checked pair the mixer loads at "Try the example pair".
const EXAMPLES = [
  { url: "/examples/somewhere-sunny.mp3", name: "Somewhere Sunny.mp3" },
  { url: "/examples/basic-implosion.mp3", name: "Basic Implosion.mp3" },
] as const;

// Below this, the engine's read is treated as an uncertain measurement and
// the checker says so instead of presenting a confident number.
const LOW_CONFIDENCE = 0.35;

type Slot = "a" | "b";

function keyLabel(key: TrackAnalysis["key"]): string {
  return `${key.tonic} ${key.mode === "major" ? "major" : "minor"} (${key.camelot})`;
}

/** Same key, or neighbours on the Camelot wheel (±1 number, or the same number's A/B). */
function keyFit(a: string, b: string): "same" | "neighbours" | "far" {
  const parse = (c: string) => ({ n: Number(c.slice(0, -1)), letter: c.slice(-1) });
  const x = parse(a);
  const y = parse(b);
  if (x.n === y.n && x.letter === y.letter) return "same";
  const numNear = Math.abs(x.n - y.n) === 1 || Math.abs(x.n - y.n) === 11;
  const letterNear = x.letter !== y.letter ? x.n === y.n : numNear;
  return numNear && letterNear ? "neighbours" : "far";
}

function FitLane({
  slot,
  label,
  empty,
  track,
  busy,
  onPick,
}: {
  slot: Slot;
  label: string;
  empty: string;
  track: TrackAnalysis | null;
  busy: boolean;
  onPick: (slot: Slot, file: File | undefined) => void;
}) {
  const inputRef = useRef<HTMLInputElement>(null);
  return (
    <div className="ss-lane">
      <span className="ss-lane-label" id={`fit-label-${slot}`}>
        {label}
      </span>
      <div
        className={`ss-drop${track ? " ss-drop--filled" : ""}`}
        onClick={() => inputRef.current?.click()}
        onDragOver={(e) => e.preventDefault()}
        onDrop={(e) => {
          e.preventDefault();
          onPick(slot, e.dataTransfer.files?.[0]);
        }}
      >
        <input
          ref={inputRef}
          id={`fit-file-${slot}`}
          className="ss-file"
          type="file"
          accept={AUDIO_ACCEPT}
          aria-labelledby={`fit-label-${slot}`}
          onChange={(e) => {
            onPick(slot, e.target.files?.[0]);
            e.target.value = "";
          }}
        />
        <span className="ss-drop-name">{busy ? "Checking…" : track ? track.name : empty}</span>
        <span className="choose">Choose file</span>
      </div>
      {track ? (
        <p className="ss-lane-meta">
          {Math.round(track.bpm)} BPM · {keyLabel(track.key)} · {fmtTime(track.durationSec)}
        </p>
      ) : null}
    </div>
  );
}

export default function FitChecker() {
  const [tracks, setTracks] = useState<Record<Slot, TrackAnalysis | null>>({ a: null, b: null });
  const [busy, setBusy] = useState<Record<Slot, boolean>>({ a: false, b: false });
  const [samplesLoading, setSamplesLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const check = useCallback(async (slot: Slot, file: File | undefined) => {
    if (!file) return;
    setError(null);
    setBusy((prev) => ({ ...prev, [slot]: true }));
    try {
      const buffer = await decodeFile(file);
      const analysis = analyzeTrack(file, buffer);
      setTracks((prev) => ({ ...prev, [slot]: analysis }));
    } catch {
      setError("That file could not be read as audio — try an MP3 or WAV.");
    } finally {
      setBusy((prev) => ({ ...prev, [slot]: false }));
    }
  }, []);

  const loadSamples = useCallback(async () => {
    setSamplesLoading(true);
    setError(null);
    try {
      const files = await Promise.all(
        EXAMPLES.map(async (ex) => {
          const res = await fetch(ex.url);
          if (!res.ok) throw new Error(String(res.status));
          const blob = await res.blob();
          return new File([blob], ex.name, { type: blob.type || "audio/mpeg" });
        }),
      );
      await Promise.all([check("a", files[0]), check("b", files[1])]);
    } catch {
      setError("The sample pair could not be loaded — try again.");
    } finally {
      setSamplesLoading(false);
    }
  }, [check]);

  const a = tracks.a;
  const b = tracks.b;
  const both = a !== null && b !== null;
  const gap = both ? Math.abs(Math.round(a.bpm - b.bpm)) : null;
  const fit = both ? keyFit(a.key.camelot, b.key.camelot) : null;
  const uncertain = (t: TrackAnalysis) => t.bpmConfidence < LOW_CONFIDENCE || t.key.confidence < LOW_CONFIDENCE;

  return (
    <div className="ss-tool">
      <div className="ss-lanes">
        <FitLane slot="a" label="First song" empty="No first song yet" track={tracks.a} busy={busy.a} onPick={(s, f) => void check(s, f)} />
        <FitLane slot="b" label="Second song" empty="No second song yet" track={tracks.b} busy={busy.b} onPick={(s, f) => void check(s, f)} />
      </div>

      <div className="ss-action">
        <button type="button" className="ss-secondary" onClick={() => void loadSamples()} disabled={samplesLoading}>
          {samplesLoading ? "Loading the sample pair…" : "Load the site's sample pair"}
        </button>
      </div>

      {error ? (
        <p className="ss-error" role="alert">
          {error}
        </p>
      ) : null}

      {both ? (
        <div className="ss-result">
          <h3 className="ss-result-title">Fit report</h3>
          <div className="ss-scroll">
            <table className="ss-table">
              <thead>
                <tr>
                  <th scope="col">Track</th>
                  <th scope="col">Tempo</th>
                  <th scope="col">Key</th>
                </tr>
              </thead>
              <tbody>
                <tr>
                  <th scope="row">{a.name}</th>
                  <td>
                    <strong>{Math.round(a.bpm)}</strong> BPM
                  </td>
                  <td>{keyLabel(a.key)}</td>
                </tr>
                <tr>
                  <th scope="row">{b.name}</th>
                  <td>
                    <strong>{Math.round(b.bpm)}</strong> BPM
                  </td>
                  <td>{keyLabel(b.key)}</td>
                </tr>
              </tbody>
            </table>
          </div>
          <p className="ss-gapline">
            Tempo gap: {gap} BPM
            {fit === "same" ? " · same key: every note lands in tune." : fit === "neighbours" ? " · neighbouring keys on the circle of fifths: the next-best pairing." : " · far apart on the circle of fifths: this pairing is likely to clash."}
          </p>
          {uncertain(a) || uncertain(b) ? (
            <p className="ss-hint" role="status">
              {uncertain(a) && uncertain(b)
                ? "Both readings are uncertain — listen to the pair with your own ears before you commit."
                : `The reading for ${uncertain(a) ? a.name : b.name} is uncertain — listen to the pair with your own ears before you commit.`}
            </p>
          ) : null}
        </div>
      ) : null}

      <p className="ss-hint">Nothing is uploaded: the check runs entirely in your browser.</p>
    </div>
  );
}
