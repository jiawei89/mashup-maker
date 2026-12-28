// Offline trial_task settlement harness (local test only — never live calls,
// never a claim about the running site). It drives the real handleApi from
// backend/api.mjs with a mock D1 binding and a mock provider fetch, and checks
// the four settlement facts the measurement policy asks for: free gate, paid
// success, paid failure, and replay dedupe/promotion. Run: node
// scripts/offline-trial-task-test.mjs
import { createHash } from "node:crypto";
import { handleApi, trialJobId, trialPeriodStart } from "../backend/api.mjs";

const PROJECT = "prj_e19f92d1-0e3";

// ---------- mock D1 ----------
class MockDB {
  constructor() {
    this.events = new Map(); // id -> { name, props, occurred_at }
    this.separations = [];
    this.packOrders = 0;
    this.otherEvents = []; // recordEvent's aggregate rows (never trial_task)
    this.log = []; // every SQL statement that reached the mock, in order
    this.session = null; // { tokenHash, sub, email, plan, expires_at }
  }
  prepare(sql) {
    return { bind: (...p) => ({ run: () => this.#exec(sql, p), first: () => this.#exec(sql, p) }) };
  }
  async #exec(sql, p) {
    const s = String(sql);
    this.log.push(s);
    if (s.includes("FROM shipsite_sessions s LEFT JOIN shipsite_users")) {
      const sess = this.session && this.session.tokenHash === p[0] ? this.session : null;
      if (!sess) return null;
      return { sub: sess.sub, session_email: sess.email, email: sess.email, name: null, picture: null, plan: sess.plan, expires_at: sess.expires_at };
    }
    if (/DELETE FROM shipsite_sessions/.test(s)) { this.session = null; return {}; }
    if (s.includes("SELECT props FROM shipsite_events WHERE id = ?")) return this.events.get(p[0]) ?? null; // promoteTrialOutcome
    if (s.includes("FROM shipsite_orders") && s.includes("tier = ?")) return { n: this.packOrders };
    if (s.includes("FROM shipsite_separations") && s.includes("kind = 'pack'")) return { n: this.separations.filter((r) => r.kind === "pack").length };
    if (s.includes("FROM shipsite_separations") && s.includes("kind != 'pack' AND created_at >=")) {
      return { n: this.separations.filter((r) => r.kind !== "pack" && r.created_at >= p[1]).length };
    }
    if (/INSERT INTO shipsite_events/i.test(s)) {
      if (!sql.includes("ON CONFLICT(id) DO NOTHING")) { this.otherEvents.push(p); return {}; } // recordEvent(name, props, occurred_at)
      const [id, props, occurred] = p; // ON CONFLICT(id) DO NOTHING: a replay never makes a second row
      if (this.events.has(id)) return {};
      this.events.set(id, { name: "trial_task", props, occurred_at: occurred });
      return {};
    }
    if (/UPDATE shipsite_events SET props/i.test(s)) {
      const row = this.events.get(p[1]);
      if (row) row.props = p[0];
      return {};
    }
    if (/INSERT INTO shipsite_separations/i.test(s)) {
      this.separations.push({ user_sub: p[1], kind: p[2], created_at: p[3] });
      return {};
    }
    throw new Error("mock DB: unhandled SQL: " + s.slice(0, 120));
  }
}

// ---------- mock provider ----------
function mockFetch(mode) {
  return async (url, init) => {
    const u = String(url);
    if (u === "https://api.replicate.com/v1/files") {
      if (mode === "upload_fail") return { ok: false, status: 500, json: async () => ({}) };
      return { ok: true, json: async () => ({ urls: { serve: "https://replicate.delivery/mock/file" } }) };
    }
    if (u === "https://api.replicate.com/v1/predictions") {
      const status = mode === "fail" ? "failed" : "succeeded";
      return { ok: true, json: async () => ({
        id: "pred_mock", status,
        ...(status === "succeeded" ? { output: ["https://replicate.delivery/mock/vocals.wav", "https://replicate.delivery/mock/no_vocals.wav"] } : {}),
      }) };
    }
    throw new Error("mock fetch: unexpected URL " + u);
  };
}

// ---------- harness ----------
let failures = 0;
const check = (label, cond, extra = "") => {
  console.log(`${cond ? "PASS" : "FAIL"}  ${label}${cond ? "" : "  " + extra}`);
  if (!cond) failures += 1;
};
const realFetch = globalThis.fetch;

function freshEnv() {
  const db = new MockDB();
  db.session = {
    tokenHash: createHash("sha256").update("t".repeat(40)).digest("hex"),
    sub: "account-1", email: "visitor@example.com", plan: "free",
    expires_at: new Date(Date.now() + 86400e3).toISOString(),
  };
  const env = { DB: db, SHIPSITE_ENVIRONMENT: "production", SHIPSITE_PROJECT_ID: PROJECT, REPLICATE_API_TOKEN: "tok", REPLICATE_MODEL_VERSION: "v1" };
  return { env, db };
}

async function callSeparate(env, { plan, probe, fetchMode }) {
  globalThis.fetch = mockFetch(fetchMode ?? "ok");
  const pending = [];
  const ctx = { waitUntil: (task) => pending.push(Promise.resolve(task).catch(() => {})) };
  const form = new FormData();
  form.append("audio", new File([new Uint8Array(4096)], "song.mp3", { type: "audio/mpeg", lastModified: 1700000000000 }));
  const headers = { Cookie: `shm_session=${"t".repeat(40)}` };
  if (probe) headers["x-shipsite-probe"] = "1";
  const request = new Request("https://site.example/api/separate", { method: "POST", headers, body: form });
  const response = await handleApi(request, env, ctx);
  await Promise.all(pending); // settle every waitUntil write before asserting
  globalThis.fetch = realFetch;
  return { status: response.status, body: await response.json() };
}

const propsOf = (db) => [...db.events.values()].map((r) => ({ name: r.name, ...JSON.parse(r.props) }));
const evsIdOf = (jobId) =>
  "evs_" + createHash("sha256").update(JSON.stringify(["trial_task", PROJECT, jobId])).digest("hex").slice(0, 16);

async function jsonPostEvents(env, body, probe) {
  const ctx = { waitUntil: () => {} };
  const headers = { "Content-Type": "application/json" };
  if (probe) headers["x-shipsite-probe"] = "1";
  const request = new Request("https://site.example/api/_site/events", { method: "POST", headers, body: JSON.stringify(body) });
  const response = await handleApi(request, env, ctx);
  return { status: response.status, body: await response.json() };
}

// 1 — free account hits its 0-separation limit: 402, access free, outcome
//     error, hit 1, allowance 0, cost/covered_from null; a replay adds no row.
{
  const { env, db } = freshEnv();
  const first = await callSeparate(env, {});
  const jobId = trialJobId("account-1", "gate", trialPeriodStart(), "free-limit");
  const id = evsIdOf(jobId);
  check("free gate answers 402 upgrade_required", first.status === 402 && first.body.error === "upgrade_required", JSON.stringify(first));
  check("free gate: exactly one trial_task row under the deterministic evs_ id", db.events.size === 1 && db.events.has(id), JSON.stringify([...db.events.keys()]));
  let props = propsOf(db)[0];
  check("free gate: access free, outcome error, hit 1, allowance 0, cost/covered null", props.access === "free" && props.outcome === "error" && props.hit === 1 && props.allowance === 0 && props.cost_micros === null && props.covered_from === null, JSON.stringify(props));
  const replay = await callSeparate(env, {});
  check("free gate replay: 402 again, still exactly one row", replay.status === 402 && db.events.size === 1);
  // 1b — a probe header is excluded from measurement
  const { env: env2, db: db2 } = freshEnv();
  await callSeparate(env2, { probe: true });
  check("probe request records nothing", db2.events.size === 0, JSON.stringify([...db2.events.keys()]));
  // 1c — non-production (preview) records nothing
  const { env: env3, db: db3 } = freshEnv();
  env3.SHIPSITE_ENVIRONMENT = "preview";
  await callSeparate(env3, {});
  check("preview environment records nothing", db3.events.size === 0);
}

// 2 — paid success: outcome ok, access paid, hit 0, separation counted.
{
  const { env, db } = freshEnv();
  db.session.plan = "pro";
  const result = await callSeparate(env, {});
  const jobId = trialJobId("account-1", createHash("sha256").update(new Uint8Array(4096)).digest("hex").slice(0, 32));
  const props = propsOf(db)[0];
  check("paid success answers 200 with both stems", result.status === 200 && Boolean(result.body.vocals_url) && Boolean(result.body.accompaniment_url) && result.body.remaining === 29, JSON.stringify(result));
  check("paid success: one trial_task row, ok/paid/hit 0", db.events.size === 1 && db.events.has(evsIdOf(jobId)) && props.outcome === "ok" && props.access === "paid" && props.hit === 0, JSON.stringify({ props, keys: [...db.events.keys()], want: evsIdOf(jobId) }));
  check("paid success: separation counted for the plan", db.separations.length === 1 && db.separations[0].kind === "pro");
}

// 3 — paid failure: outcome error, no allowance consumed, cost stays null.
{
  const { env, db } = freshEnv();
  db.session.plan = "pro";
  const result = await callSeparate(env, { fetchMode: "fail" });
  const props = propsOf(db)[0];
  check("paid failure answers 502 separation_failed", result.status === 502 && result.body.error === "separation_failed", JSON.stringify(result));
  check("paid failure: outcome error, access paid, no separation counted", props.outcome === "error" && props.access === "paid" && props.cost_micros === null && db.separations.length === 0, JSON.stringify(props));
}

// 4 — replay after failure: the retry of the same logical job promotes the one
//     error row to ok; there is never a second row for the job.
{
  const { env, db } = freshEnv();
  db.session.plan = "pro";
  await callSeparate(env, { fetchMode: "fail" });
  check("failed retry first settles one error row", db.events.size === 1 && propsOf(db)[0].outcome === "error");
  const again = await callSeparate(env, {});
  check("retry succeeds and answers 200", again.status === 200);
  const props = propsOf(db)[0];
  check("replay: still exactly one row for the job, promoted to outcome ok", db.events.size === 1 && props.outcome === "ok" && props.access === "paid", JSON.stringify({ props, keys: [...db.events.keys()], sql: db.log }));
}

// 5 — trial_task is never accepted from a browser.
{
  const { env } = freshEnv();
  const rejected = await jsonPostEvents(env, { name: "trial_task", path: "/", props: { access: "paid", outcome: "ok" } });
  check("browser POST of trial_task to /api/_site/events is rejected 403", rejected.status === 403);
  const normal = await jsonPostEvents(env, { name: "cta_click", path: "/", props: {} });
  check("other event names still ingest normally", normal.status === 200);
}

console.log(failures ? `\n${failures} check(s) FAILED` : "\nall checks passed");
process.exit(failures ? 1 : 0);
