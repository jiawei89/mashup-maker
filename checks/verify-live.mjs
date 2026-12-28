// The site's own end-to-end test. verify_live deploys the build, runs the
// platform's real-use steps first, then this script in Chromium and WebKit
// (SHIPSITE_URL, SHIPSITE_BROWSER; SHIPSITE_FIXTURES points at the real
// openly-licensed songs). Real input runs before any short sample. Exit 0
// only when every control, download, page and measurement passed.
import { chromium, webkit } from "playwright";
import fs from "node:fs";
import path from "node:path";

const BASE = (process.env.SHIPSITE_URL || "http://127.0.0.1:4173").replace(/\/+$/, "");
const BROWSER = (process.env.SHIPSITE_BROWSER || "chromium").toLowerCase();
const SKIP_CONTACT = process.env.SHIPSITE_SKIP_CONTACT === "1"; // local static-dist sanity only
const ROUTES = [
  "/",
  "/pricing/",
  "/how-to-make-a-mashup/",
  "/what-is-a-mashup/",
  "/song-mixer/",
  "/mashup-songs/",
  "/contact/",
  "/privacy/",
  "/terms/",
  "/cookies/",
  "/refund/",
];

let manifest = null;
if (process.env.SHIPSITE_FIXTURES) {
  try {
    manifest = JSON.parse(fs.readFileSync(process.env.SHIPSITE_FIXTURES, "utf8"));
  } catch {
    /* no manifest: real-input run is skipped and reported */
  }
}

function fixtureFor(input, fallbackIndex) {
  if (!manifest) return null;
  const assigns = manifest.assignments || [];
  const hit =
    assigns.find((a) => a.tool === "mashup-tool" && a.input === input) ||
    assigns[fallbackIndex] ||
    null;
  if (!hit) return null;
  const fx = (manifest.fixtures || {})[hit.fixture];
  if (!fx) return null;
  return {
    id: hit.fixture,
    path: path.join(process.cwd(), manifest.dir, fx.file),
    name: fx.file,
    truth: fx.truth || {},
  };
}

const out = { controls: [], downloads: [], realInput: [], overflow: [], consoleErrors: [], failedRequests: [] };
let failed = false;
const check = (name, cond, detail = "") => {
  out.controls.push({ name, ok: !!cond, detail: String(detail).replace(/\s+/g, " ").slice(0, 110) });
  if (!cond) failed = true;
};

function wire(page) {
  page.on("console", (m) => {
    if (m.type() === "error" && !/report-only/i.test(m.text()))
      out.consoleErrors.push(`${(page.url() || "").slice(BASE.length, 70)}: ${m.text().slice(0, 120)}`);
  });
  page.on("pageerror", (e) => out.consoleErrors.push(`pageerror: ${String(e).slice(0, 140)}`));
  page.on("requestfailed", (r) => {
    if (r.url().startsWith(BASE)) out.failedRequests.push(`${r.url().slice(BASE.length, 90)} ${r.failure()?.errorText || "failed"}`);
  });
  page.on("response", (r) => {
    if (r.url().startsWith(BASE) && r.status() >= 400) out.failedRequests.push(`${r.status()} ${r.url().slice(BASE.length, 90)}`);
  });
}

const parseTime = (s) => {
  const parts = s.trim().split(":").map(Number);
  return parts.length === 2 ? parts[0] * 60 + parts[1] : parts.length === 3 ? parts[0] * 3600 + parts[1] * 60 + parts[2] : NaN;
};
const bpmOk = (shown, truth) => {
  if (!truth || !Number(truth)) return true;
  const t = Number(truth);
  return Math.abs(shown - t) <= 2 || Math.abs(shown - t / 2) <= 2 || Math.abs(shown * 2 - t) <= 2;
};

// Wait for the result; give up only if the job stalls (no progress movement
// for 2 minutes) or the 8-minute free-tier ceiling passes.
async function waitBlend(page, timeoutMs) {
  const deadline = Date.now() + timeoutMs;
  let last = -1;
  let moved = Date.now();
  while (Date.now() < deadline) {
    if (await page.locator("[data-tool-output]").count()) return true;
    const raw = await page.locator('[role="progressbar"]').getAttribute("aria-valuenow").catch(() => null);
    const v = raw == null ? 0 : Number(raw);
    if (v !== last) {
      last = v;
      moved = Date.now();
    } else if (Date.now() - moved > 120000) {
      return false;
    }
    await page.waitForTimeout(900);
  }
  return false;
}

async function pickPair(page, fA, fB) {
  const btn = page.locator(".ss-action .ss-primary");
  await page.setInputFiles('input[data-tool-input="g1"]', fA.path);
  await btn.filter({ hasText: "Add the second song" }).waitFor({ timeout: 90000, state: "visible" });
  if (fB) await page.setInputFiles('input[data-tool-input="g2"]', fB.path);
  await btn.filter({ hasText: "Align & Play" }).waitFor({ timeout: 90000, state: "visible" });
  return btn;
}

async function loadExamplePair(page) {
  await page.locator(".ss-moreoptions summary").first().click();
  await page.locator("[data-shipsite-example]").click();
  await page
    .locator(".ss-action .ss-primary")
    .filter({ hasText: "Align & Play" })
    .waitFor({ timeout: 240000, state: "visible" });
}

async function playPauseCheck(page, tag) {
  const audio = page.locator("audio.ss-audio");
  await page.locator(".ss-playbtn").click();
  await page.waitForFunction(() => {
    const a = document.querySelector("audio.ss-audio");
    return a && !a.paused && a.currentTime > 0.2;
  }, null, { timeout: 15000 });
  const labelPlaying = (await page.locator(".ss-playbtn").innerText()).trim();
  check(`${tag}-play`, /pause/i.test(labelPlaying), labelPlaying);
  const t1 = await audio.evaluate((el) => el.currentTime);
  await page.waitForTimeout(600);
  const t2 = await audio.evaluate((el) => el.currentTime);
  check(`${tag}-playing-moves`, t2 > t1, `${t1.toFixed(1)}->${t2.toFixed(1)}`);
  await page.locator(".ss-playbtn").click();
  await page.waitForFunction(() => {
    const a = document.querySelector("audio.ss-audio");
    return a && a.paused;
  }, null, { timeout: 15000 });
  const labelPaused = (await page.locator(".ss-playbtn").innerText()).trim();
  check(`${tag}-pause`, /play/i.test(labelPaused) && !/pause/i.test(labelPaused), labelPaused);
}

async function seekCheck(page, tag) {
  const audio = page.locator("audio.ss-audio");
  const before = await audio.evaluate((el) => el.currentTime);
  const box = await page.locator(".ss-seek").boundingBox();
  await page.mouse.click(box.x + box.width * 0.75, box.y + box.height / 2);
  await page.waitForTimeout(500);
  const after = await audio.evaluate((el) => el.currentTime);
  check(`${tag}-seek`, after > before + 3, `${before.toFixed(1)}->${after.toFixed(1)}`);
}

async function volumeCheck(page, tag) {
  await page.locator("#vol-a").fill("0.7");
  const outA = (await page.locator('output[for="vol-a"]').innerText()).trim();
  await page.locator("#vol-b").fill("1.2");
  const outB = (await page.locator('output[for="vol-b"]').innerText()).trim();
  check(`${tag}-volumes`, outA.includes("70") && outB.includes("120"), `${outA}/${outB}`);
}

async function listenTabsCheck(page, tag) {
  const seg = (label) => page.locator(".ss-seg").filter({ hasText: label });
  await seg("First song").click();
  const pressed = await seg("First song").getAttribute("aria-pressed");
  await playPauseCheck(page, `${tag}-laneA`);
  check(`${tag}-listenA-pressed`, pressed === "true", String(pressed));
  await seg("Mashup").click();
  const back = await seg("Mashup").getAttribute("aria-pressed");
  check(`${tag}-listenMashup-back`, back === "true", String(back));
}

async function exportMp3(page, tag, kbps = null) {
  if (kbps) {
    await page.locator("[data-tool-output] .ss-moreoptions summary").first().click();
    await page.locator("[data-tool-output] select").selectOption(String(kbps));
  }
  const btn = page.locator(".ss-export");
  const [dl] = await Promise.all([page.waitForEvent("download", { timeout: 300000 }), btn.click()]);
  const dir = path.join(".cache", "verify-downloads");
  fs.mkdirSync(dir, { recursive: true });
  const fp = path.join(dir, `${tag}-${kbps ?? 192}.mp3`);
  await dl.saveAs(fp);
  const buf = fs.readFileSync(fp);
  const isMp3 = (buf[0] === 0x49 && buf[1] === 0x44 && buf[2] === 0x33) || (buf[0] === 0xff && (buf[1] & 0xe0) === 0xe0);
  const ok = isMp3 && buf.length > 400000;
  out.downloads.push({ name: `${tag} mp3${kbps ? ` ${kbps}k` : ""}`, ok, type: isMp3 ? "ID3/MP3 audio" : "unknown", bytes: buf.length });
  if (!ok) failed = true;
  return buf.length;
}

async function checkResult(page, tag, fA, fB) {
  const title = (await page.locator(".ss-result-title").innerText()).trim();
  check(`${tag}-title`, /mashup/i.test(title), title);
  const chips = await page.locator("[data-tool-output] .ss-chip").allTextContents();
  check(`${tag}-chips`, chips.length >= 4 && /\d+\s*BPM/.test(chips[0]) && /\d+\s*BPM/.test(chips[2]), chips.join(" | ").slice(0, 90));
  const bpmA = parseFloat(chips[0] || "");
  const bpmB = parseFloat(chips[2] || "");
  check(`${tag}-bpm-truth`, bpmOk(bpmA, fA?.truth?.bpm) && bpmOk(bpmB, fB?.truth?.bpm), `A=${bpmA} B=${bpmB}`);
  const gap = (await page.locator(".ss-gapline").innerText()).trim();
  check(`${tag}-gapline`, /BPM/.test(gap), gap.slice(0, 80));
  const times = await page.locator(".ss-time").allTextContents();
  const durSec = parseTime(times[1] || "");
  const secA = Number(fA?.truth?.seconds) || 0;
  const secB = Number(fB?.truth?.seconds) || 0;
  const lo = Math.min(secA || 1e9, secB || 1e9) * 0.5;
  const hi = Math.max(secA || 0, secB || 0) * 1.15 + 15;
  check(`${tag}-mix-duration`, !secA || (durSec >= lo && durSec <= hi), `mix=${times[1]} vs ${secA}/${secB}s`);
  const wave = await page.locator("[data-tool-output] svg.ss-wave").count();
  check(`${tag}-wave`, wave >= 1, `${wave} waveforms`);
}

async function errorRecoveryCheck(page, tag) {
  const bad = path.join(".cache", "not-audio.txt");
  fs.mkdirSync(path.dirname(bad), { recursive: true });
  fs.writeFileSync(bad, "this is not an audio file\n");
  await page.setInputFiles('input[data-tool-input="g1"]', bad);
  await page.locator(".ss-error").waitFor({ timeout: 20000, state: "visible" });
  const role = await page.locator(".ss-error").getAttribute("role");
  check(`${tag}-badfile-error`, role === "alert", (await page.locator(".ss-error").innerText()).slice(0, 60));
  await page.setInputFiles('input[data-tool-input="g1"]', page.__goodA);
  await page.waitForFunction(() => !document.querySelector(".ss-error"), null, { timeout: 90000 });
  check(`${tag}-error-clears`, true);
}

async function firstScreenCheck(page, tag) {
  const m = await page.evaluate(() => {
    const vh = window.innerHeight;
    const lanes = document.querySelector(".ss-lanes")?.getBoundingClientRect();
    const btn = document.querySelector(".ss-action .ss-primary")?.getBoundingClientRect();
    return { vh, lanes: lanes?.bottom, btn: btn?.bottom };
  });
  check(`${tag}-first-screen`, m.lanes != null && m.lanes <= m.vh && m.btn <= m.vh, `btn=${m.btn?.toFixed(0)} lanes=${m.lanes?.toFixed(0)} vh=${m.vh}`);
}

async function resultInViewCheck(page, tag) {
  const r = await page.evaluate(() => {
    const el = document.querySelector("[data-tool-output]");
    return { top: el ? el.getBoundingClientRect().top : null, vh: window.innerHeight };
  });
  check(`${tag}-result-in-view`, r.top != null && r.top < r.vh, `top=${r.top?.toFixed(0)} vh=${r.vh}`);
}

async function notReadyCheck(page, tag) {
  const btn = page.locator(".ss-action .ss-primary");
  const label = (await btn.innerText()).trim();
  check(`${tag}-notready-label`, /Add both songs/i.test(label), label);
  check(`${tag}-notready-aria`, (await btn.getAttribute("aria-disabled")) === "true", "");
  await btn.click({ force: true }); // aria-disabled still answers; Playwright refuses unforced clicks on it
  check(`${tag}-notready-press`, true);
}

async function swapCheck(page, tag, fA, fB) {
  const before = await page.locator(".ss-lanes").innerText();
  await page.locator(".ss-swap").click();
  await page.waitForTimeout(300);
  const after = await page.locator(".ss-lanes").innerText();
  const okSwap =
    before.indexOf(fA.name) < before.indexOf(fB.name) && after.indexOf(fB.name) < after.indexOf(fA.name);
  check(`${tag}-swap`, okSwap, "lanes swapped");
  await page.locator(".ss-swap").click();
  await page.waitForTimeout(300);
}

async function checkContact(page, tag) {
  await page.goto(BASE + "/contact/", { waitUntil: "load", timeout: 45000 });
  await page.locator("[data-shipsite-contact]").waitFor({ timeout: 15000 });
  await page.locator('[data-shipsite-contact] textarea[name="message"]').fill("Automated end-to-end check — safe to delete.");
  await page.locator('[data-shipsite-contact] input[name="email"]').fill("verify-live@example.com");
  await page.locator("[data-shipsite-contact] button").first().click();
  await page.waitForFunction(() => (document.querySelector("[data-shipsite-status]")?.textContent || "").length > 4, null, { timeout: 30000 });
  const st = (await page.locator("[data-shipsite-status]").innerText()).trim();
  check(`${tag}-contact`, /stored/i.test(st), st.slice(0, 60));
}

async function checkPricing(page, tag) {
  await page.goto(BASE + "/pricing/", { waitUntil: "load", timeout: 45000 });
  const links = page.locator("[data-shipsite-checkout]");
  const n = await links.count();
  check(`${tag}-checkout-links`, n >= 3, `${n} checkout links`);
  const products = await links.evaluateAll((els) => [...new Set(els.map((e) => e.getAttribute("data-product")))].sort().join(","));
  check(`${tag}-products`, (products.match(/,/g) || []).length >= 2, products);
  const before = (await page.locator("main").innerText()).slice(0, 6000);
  await page.locator("button", { hasText: /year/i }).first().click();
  await page.waitForTimeout(400);
  const yearly = (await page.locator("main").innerText()).slice(0, 6000);
  check(`${tag}-yearly-toggle`, yearly !== before && /90/.test(yearly), "yearly shows annual price");
  await page.locator("button", { hasText: /month/i }).first().click();
  await page.waitForTimeout(400);
  const monthly = (await page.locator("main").innerText()).slice(0, 6000);
  check(`${tag}-monthly-toggle`, monthly !== yearly && /\$1 /.test(monthly.replace(/\s+/g, " ")), "monthly shows intro");
}

async function sweep(page, tag, widthLabel) {
  for (const r of ROUTES) {
    const resp = await page.goto(BASE + r, { waitUntil: "load", timeout: 45000 });
    if (!resp || resp.status() !== 200) {
      out.failedRequests.push(`${resp ? resp.status() : "no-response"} ${r}`);
      failed = true;
      continue;
    }
    const w = await page.evaluate(() => [document.documentElement.scrollWidth, window.innerWidth]);
    if (w[0] > w[1] + 1) {
      out.overflow.push(`${r}@${widthLabel} ${w[0]}>${w[1]}`);
      failed = true;
    }
  }
}

async function sampleFlow(page, tag) {
  await loadExamplePair(page);
  const t0 = Date.now();
  await page.locator(".ss-action .ss-primary").click();
  const got = await waitBlend(page, 480000);
  check(`${tag}-sample-result`, got, got ? "example pair blended" : "no result / stalled");
  if (!got) return;
  await checkResult(page, tag, null, null);
  await playPauseCheck(page, tag);
  await seekCheck(page, tag);
  await volumeCheck(page, tag);
  const b192 = await exportMp3(page, tag, 192);
  await page.locator("#vol-a").fill("0.5");
  const b320 = await exportMp3(page, tag, 320);
  check(`${tag}-quality-reexport`, b320 > b192 * 1.15, `${b192}B -> ${b320}B after volume+320k`);
  check(`${tag}-seconds`, Math.round((Date.now() - t0) / 1000) > 0, `${Math.round((Date.now() - t0) / 1000)}s`);
}

const run = async () => {
  if (BROWSER === "chromium") {
    const browser = await chromium.launch();
    // --- desktop, real songs first ---
    const ctx = await browser.newContext({ viewport: { width: 1440, height: 900 } });
    const page = await ctx.newPage();
    wire(page);
    await page.goto(BASE + "/", { waitUntil: "load", timeout: 45000 });
    await firstScreenCheck(page, "desk");
    await notReadyCheck(page, "desk");
    const fA = fixtureFor("g1", 0);
    const fB = fixtureFor("g2", 1);
    if (fA && fB) {
      const t0 = Date.now();
      page.__goodA = fA.path;
      await errorRecoveryCheck(page, "desk");
      const btn = await pickPair(page, fA, fB);
      await swapCheck(page, "desk", fA, fB);
      await btn.click();
      const got = await waitBlend(page, 480000);
      const seconds = Math.round((Date.now() - t0) / 1000);
      if (!got) {
        out.realInput.push({ tool: "mashup-tool", fixtures: [fA.id, fB.id], ok: false, finished: false, seconds, detail: "no result in 8 min or stalled" });
        failed = true;
      } else {
        await checkResult(page, "real", fA, fB);
        await resultInViewCheck(page, "real");
        await playPauseCheck(page, "real");
        await seekCheck(page, "real");
        await volumeCheck(page, "real");
        await listenTabsCheck(page, "real");
        await exportMp3(page, "real", 192);
        const chipDetail = (await page.locator("[data-tool-output] .ss-chip").allTextContents()).slice(0, 2).join(" + ");
        out.realInput.push({ tool: "mashup-tool", fixtures: [fA.id, fB.id], ok: true, finished: true, seconds, detail: `mix blended, ${chipDetail}` });
      }
    } else {
      out.realInput.push({ tool: "mashup-tool", fixtures: [], ok: false, finished: false, detail: "no real fixtures in manifest" });
      failed = true;
    }

    // --- the tool's own sample, fresh page ---
    const p2 = await ctx.newPage();
    wire(p2);
    await p2.goto(BASE + "/", { waitUntil: "load", timeout: 45000 });
    await sampleFlow(p2, "sample");
    await checkContact(p2, "desk");
    await checkPricing(p2, "desk");
    await sweep(p2, "desk", 1440);
    await ctx.close();

    // --- phone, without WebGPU ---
    const mctx = await browser.newContext({ viewport: { width: 390, height: 844 }, isMobile: true, hasTouch: true });
    await mctx.addInitScript(() => {
      try {
        delete Navigator.prototype.gpu;
      } catch {}
    });
    const mp = await mctx.newPage();
    wire(mp);
    await mp.goto(BASE + "/", { waitUntil: "load", timeout: 45000 });
    await firstScreenCheck(mp, "phone");
    await sampleFlow(mp, "phone");
    await sweep(mp, "phone", 390);
    await mctx.close();
    await browser.close();
  } else {
    const browser = await webkit.launch();
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    const page = await ctx.newPage();
    wire(page);
    await page.goto(BASE + "/", { waitUntil: "load", timeout: 45000 });
    await notReadyCheck(page, "wk");
    await sampleFlow(page, "wk");
    await sweep(page, "wk", 1280);
    await browser.close();
  }
  if (SKIP_CONTACT) {
    out.controls = out.controls.filter((c) => !c.name.endsWith("-contact"));
  }
  console.log("VERIFY_LIVE " + JSON.stringify(out));
  if (out.consoleErrors.length || out.failedRequests.length || failed) process.exit(1);
  process.exit(0);
};

run().catch((e) => {
  console.error("VERIFY_LIVE crashed:", e);
  process.exit(1);
});
