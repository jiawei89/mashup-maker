// Mashup Maker's own Worker backend (the plan's backend contract:
// .shipsite/plan/backend-contract.md). The four-step core job — upload, detect,
// align, export MP3 — runs entirely in the visitor's browser and makes no
// server call; the server exists for the contact form, first-party events, and
// the paid cloud separation + sign-in + billing lanes, which stay dormant until
// the owner adds their keys (fixed degraded answers, never fake results).
//
// D1 (binding DB) is the only store. Audio files are never stored: the free
// lane never leaves the browser, the separation lane keeps files only for the
// 7-day retention window on the provider's own storage.
import { randomUUID, randomBytes, createHash, createHmac, timingSafeEqual } from "node:crypto";

// The session cookie name is the platform's (lib/shipsite-auth.mjs writes the
// same shipsite_session cookie; both lanes hash the token into the same
// shipsite_sessions rows, so either sign-in path serves the other's session).
const SESSION_COOKIE = "shipsite_session";
const SESSION_HINT_COOKIE = "shipsite_session_hint";
const OAUTH_STATE_COOKIE = "shm_oauth_state";
const SESSION_DAYS = 30;

// Plan allowances from the pricing contract (separations per calendar month;
// separation-pack is a one-time bucket that never expires).
const PLAN_LIMITS = { free: 0, pro: 30, studio: 120 };
const PACK_TIER = "separation-pack";
const PACK_ALLOWANCE = 10;

// Canonical checkout tier ids, as the pricing contract names them.
const CHECKOUT_TIERS = {
  "pro": { tier: "pro", period: "monthly", priceVar: "STRIPE_PRICE_PRO", mode: "subscription" },
  "pro-annual": { tier: "pro", period: "annual", priceVar: "STRIPE_PRICE_PRO_ANNUAL", mode: "subscription" },
  "studio": { tier: "studio", period: "monthly", priceVar: "STRIPE_PRICE_STUDIO", mode: "subscription" },
  "studio-annual": { tier: "studio", period: "annual", priceVar: "STRIPE_PRICE_STUDIO_ANNUAL", mode: "subscription" },
  [PACK_TIER]: { tier: PACK_TIER, period: "one-time", priceVar: "STRIPE_PRICE_PACK", mode: "payment" },
};

// Accept the contract's sample spelling (`pro_monthly`) and `-yearly` too.
function checkoutTierOf(planRaw) {
  const key = String(planRaw || "").toLowerCase().replaceAll("_", "-");
  if (CHECKOUT_TIERS[key]) return CHECKOUT_TIERS[key];
  const alias = key.replace(/-(monthly|month)$/, "").replace(/-(yearly|year)$/, "-annual");
  return CHECKOUT_TIERS[alias] ?? null;
}

const EVENT_NAME_RE = /^[a-z][a-z0-9_.-]{0,39}$/i;
const AGGREGATE_STRIP = ["sid", "attempt_id", "attemptId", "session_id", "sessionId", "ref", "sfr", "email"];
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;

// ---------- small helpers ----------

const json = (data, status = 200, headers = {}) =>
  new Response(JSON.stringify(data), { status, headers: { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store", ...headers } });

const redirect = (location, status = 302, extra = {}) =>
  new Response(null, { status, headers: { Location: location, "Cache-Control": "no-store", ...extra } });

const digest = (value) => createHash("sha256").update(String(value)).digest("hex").slice(0, 16);
const hashToken = (token) => createHash("sha256").update(token).digest("hex");
const newToken = () => randomBytes(32).toString("hex");

function cookiesOf(request) {
  const header = request.headers.get("Cookie") ?? "";
  const out = {};
  for (const part of header.split(";")) {
    const at = part.indexOf("=");
    if (at > 0) out[part.slice(0, at).trim()] = decodeURIComponent(part.slice(at + 1).trim());
  }
  return out;
}

const sessionCookie = (token) => `${SESSION_COOKIE}=${token}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=${SESSION_DAYS * 86400}`;
const clearCookie = (name) => `${name}=; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=0`;

function safeNext(value, fallback = "/") {
  const next = String(value ?? "");
  return next.startsWith("/") && !next.startsWith("//") && !/^[?&]/.test(next.slice(1)) ? next : fallback;
}

// Best-effort per-isolate rate limiter (the contract's per-IP limits).
const rateBuckets = new Map();
function rateLimited(key, limit, windowMs) {
  const now = Date.now();
  let bucket = rateBuckets.get(key);
  if (!bucket || now - bucket.start > windowMs) {
    bucket = { start: now, count: 0 };
    rateBuckets.set(key, bucket);
  }
  bucket.count += 1;
  if (rateBuckets.size > 5000) rateBuckets.clear();
  return bucket.count > limit;
}

const ipOf = (request) => request.headers.get("CF-Connecting-IP") ?? "local";

// ---------- D1 ----------

const first = async (env, sql, ...params) => (await env.DB.prepare(sql).bind(...params).first()) ?? null;
const run = (env, sql, ...params) => env.DB.prepare(sql).bind(...params).run();

async function recordEvent(env, ctx, name, path, props = {}) {
  const clean = {};
  for (const [k, v] of Object.entries(props)) if (v !== undefined && v !== null && String(v).length <= 120) clean[k] = v;
  if (env.SHIPSITE_EVENT_VERSION) clean.site_version_id = String(env.SHIPSITE_EVENT_VERSION).slice(0, 64);
  const id = randomUUID();
  const task = run(env, "INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, NULL)",
    id, name, path.slice(0, 120), JSON.stringify(clean).slice(0, 2000), new Date().toISOString());
  if (ctx?.waitUntil) ctx.waitUntil(task.catch(() => {}));
  else await task.catch(() => {}); // no ctx (shared fulfillment): the write must commit before the reply
  return id;
}

async function userForRequest(env, request) {
  const token = cookiesOf(request)[SESSION_COOKIE];
  if (!token || token.length < 32) return null;
  const row = await first(env,
    `SELECT u.sub, u.email, u.name, u.picture, u.plan, s.expires_at
       FROM shipsite_sessions s JOIN shipsite_users u ON u.sub = s.user_sub
      WHERE s.token_hash = ?`, hashToken(token));
  if (!row) return null;
  if (row.expires_at && new Date(row.expires_at).getTime() < Date.now()) {
    await run(env, "DELETE FROM shipsite_sessions WHERE token_hash = ?", hashToken(token));
    return null;
  }
  return row;
}

function separationsLimitFor(user, packRemaining) {
  if (!user) return 0;
  if ((user.plan ?? "free") === PACK_TIER) return packRemaining;
  return PLAN_LIMITS[user.plan] ?? 0;
}

async function packRemaining(env, sub) {
  const row = await first(env, "SELECT COUNT(*) AS n FROM shipsite_orders WHERE user_sub = ? AND tier = ? AND status = 'completed'", sub, PACK_TIER);
  const used = await first(env, "SELECT COUNT(*) AS n FROM shipsite_separations WHERE user_sub = ? AND kind = 'pack'", sub);
  return Math.max(0, (row?.n ?? 0) * PACK_ALLOWANCE - (used?.n ?? 0));
}

async function monthlyUsed(env, sub) {
  const from = new Date();
  from.setUTCDate(1);
  from.setUTCHours(0, 0, 0, 0);
  const row = await first(env, "SELECT COUNT(*) AS n FROM shipsite_separations WHERE user_sub = ? AND kind != 'pack' AND created_at >= ?", sub, from.toISOString());
  return row?.n ?? 0;
}

// ---------- auth ----------

const googleReady = (env) => Boolean(env.GOOGLE_CLIENT_ID && env.GOOGLE_CLIENT_SECRET);

function oauthUrl(env, request, state) {
  const url = new URL("https://accounts.google.com/o/oauth2/v2/auth");
  url.searchParams.set("client_id", env.GOOGLE_CLIENT_ID);
  url.searchParams.set("redirect_uri", `${new URL(request.url).origin}/api/auth/google/callback`);
  url.searchParams.set("response_type", "code");
  url.searchParams.set("scope", "openid email profile");
  url.searchParams.set("state", state);
  return url.toString();
}

async function googleStart(request, env) {
  if (rateLimited(`gstart:${ipOf(request)}`, 10, 60_000)) return json({ error: "rate_limited" }, 429);
  if (!googleReady(env)) {
    // No provider configured: never a dead link to Google. Browsers get the
    // page's sign-in-unavailable notice, API callers an explicit 409.
    const accept = request.headers.get("Accept") ?? "";
    if (!accept.includes("text/html")) return json({ error: "sign_in_unavailable" }, 409);
    return redirect("/?sign_in=google_auth_not_configured", 302);
  }
  const next = safeNext(new URL(request.url).searchParams.get("next"), "/account/");
  const state = newToken();
  const mac = createHmac("sha256", env.GOOGLE_CLIENT_SECRET).update(state).digest("hex").slice(0, 32);
  return redirect(oauthUrl(env, request, `${state}.${mac}`), 302, {
    "Set-Cookie": `${OAUTH_STATE_COOKIE}=${encodeURIComponent(JSON.stringify({ s: state, n: next }))}; Path=/; HttpOnly; Secure; SameSite=Lax; Max-Age=600`,
  });
}

async function googleCallback(request, env, ctx) {
  const url = new URL(request.url);
  const code = url.searchParams.get("code");
  const state = url.searchParams.get("state") ?? "";
  const cookieState = cookiesOf(request)[OAUTH_STATE_COOKIE];
  let next = "/";
  try { next = safeNext(JSON.parse(decodeURIComponent(cookieState ?? "")).n, "/"); } catch { /* keep / */ }
  const fail = redirect(`/?sign_in=oauth_failed`, 302, { "Set-Cookie": clearCookie(OAUTH_STATE_COOKIE) });
  if (!code || !state || !cookieState) return fail;
  let saved;
  try { saved = JSON.parse(decodeURIComponent(cookieState)); } catch { return fail; }
  const [stateId, mac] = state.split(".");
  const expected = createHmac("sha256", env.GOOGLE_CLIENT_SECRET).update(stateId).digest("hex").slice(0, 32);
  if (!stateId || !mac || stateId !== saved.s || mac.length !== 32 || !timingSafeEqual(Buffer.from(mac), Buffer.from(expected))) return fail;

  let tokens;
  try {
    const tokenResponse = await fetch("https://oauth2.googleapis.com/token", {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({
        code, client_id: env.GOOGLE_CLIENT_ID, client_secret: env.GOOGLE_CLIENT_SECRET,
        redirect_uri: `${url.origin}/api/auth/google/callback`, grant_type: "authorization_code",
      }),
    });
    if (!tokenResponse.ok) return fail;
    tokens = await tokenResponse.json();
  } catch { return fail; }
  if (!tokens?.id_token) return fail;
  let claims;
  try {
    claims = JSON.parse(Buffer.from(tokens.id_token.split(".")[1], "base64url").toString("utf8"));
  } catch { return fail; }
  if (!claims?.sub || (claims.aud && claims.aud !== env.GOOGLE_CLIENT_ID)) return fail;

  const sub = String(claims.sub).slice(0, 64);
  const email = String(claims.email ?? "").slice(0, 120);
  await run(env,
    `INSERT INTO shipsite_users (sub, email, name, picture, plan, created_at) VALUES (?, ?, ?, ?, 'free', ?)
       ON CONFLICT(sub) DO UPDATE SET email = excluded.email, name = excluded.name, picture = excluded.picture`,
    sub, email, String(claims.name ?? "").slice(0, 120), String(claims.picture ?? "").slice(0, 300), new Date().toISOString());
  const token = newToken();
  const expires = new Date(Date.now() + SESSION_DAYS * 86400_000).toISOString();
  await run(env, "INSERT INTO shipsite_sessions (id, token_hash, user_sub, user_email, expires_at) VALUES (?, ?, ?, ?, ?)",
    randomUUID(), hashToken(token), sub, email, expires);
  ctx?.waitUntil?.(recordEvent(env, ctx, "sign_in_completed", "/api/auth/google/callback", { provider: "google" }));
  return redirect(next, 302, {
    "Set-Cookie": sessionCookie(token),
    "Set-Cookie2": clearCookie(OAUTH_STATE_COOKIE),
  });
}

// ---------- separation (Replicate HTDemucs, dormant until the owner's key) ----------

const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));

async function replicateSeparate(env, file, ctx) {
  const token = env.REPLICATE_API_TOKEN;
  if (!token) return { error: "replicate_not_connected" };
  const version = env.REPLICATE_MODEL_VERSION;
  if (!version) return { error: "replicate_not_connected" };
  let fileUrl;
  try {
    const form = new FormData();
    form.append("content", file, file.name || "audio.mp3");
    const upload = await fetch("https://api.replicate.com/v1/files", {
      method: "POST", headers: { Authorization: `Bearer ${token}` }, body: form,
    });
    if (!upload.ok) return { error: "replicate_upload_failed" };
    const uploaded = await upload.json();
    fileUrl = uploaded?.urls?.serve ?? uploaded?.urls?.get;
  } catch { return { error: "replicate_upload_failed" }; }
  if (!fileUrl) return { error: "replicate_upload_failed" };

  let prediction;
  try {
    const created = await fetch("https://api.replicate.com/v1/predictions", {
      method: "POST",
      headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
      body: JSON.stringify({ version, input: { audio: fileUrl, model: "htdemucs" } }),
    });
    if (!created.ok) return { error: "replicate_start_failed" };
    prediction = await created.json();
  } catch { return { error: "replicate_start_failed" }; }
  const startedAt = Date.now();
  while (prediction && ["starting", "processing"].includes(prediction.status) && Date.now() - startedAt < 9 * 60_000) {
    await sleep(5000);
    try {
      const polled = await fetch(`https://api.replicate.com/v1/predictions/${prediction.id}`, {
        headers: { Authorization: `Bearer ${token}` },
      });
      prediction = polled.ok ? await polled.json() : prediction;
    } catch { /* keep last state, loop ends at the cap */ }
  }
  const output = prediction?.output;
  const urls = Array.isArray(output) ? output : (output && typeof output === "object" ? Object.values(output).flat() : []);
  const vocals = urls.find((u) => /vocals?\.(wav|mp3)/i.test(String(u))) ?? urls.find((u) => /vocals?/i.test(String(u)));
  const accomp = urls.find((u) => /no_?vocals?|accompaniment|accomp/i.test(String(u)));
  if (prediction?.status !== "succeeded" || !vocals || !accomp) return { error: "separation_failed" };
  ctx?.waitUntil?.(recordEvent(env, ctx, "separation_completed", "/api/separate", { kind: "cloud" }));
  return { vocals_url: String(vocals), accompaniment_url: String(accomp) };
}

async function separate(request, env, ctx) {
  const user = await userForRequest(env, request);
  if (!user) return json({ error: "sign_in_required" }, 401);
  const plan = user.plan ?? "free";
  const limit = separationsLimitFor(user, plan === PACK_TIER ? await packRemaining(env, user.sub) : 0);
  const remaining = plan === PACK_TIER ? limit : Math.max(0, limit - (await monthlyUsed(env, user.sub)));
  if (limit === 0) return json({ error: "upgrade_required", detail: "no separation allowance on the free tier" }, 402);
  if (remaining <= 0) return json({ error: "allowance_exhausted" }, 429);

  let form;
  try { form = await request.formData(); } catch { return json({ error: "bad_request" }, 400); }
  const file = form.get("audio");
  if (!(file instanceof File)) return json({ error: "bad_request", detail: "audio file required" }, 400);
  if (file.size > 50 * 1024 * 1024) return json({ error: "file_too_large" }, 413);
  const kind = plan === PACK_TIER ? "pack" : plan;

  const result = await replicateSeparate(env, file, ctx);
  if (result.error) {
    // A failed call never consumes allowance; only a completed separation is counted.
    return json({ error: result.error }, result.error === "replicate_not_connected" ? 503 : 502);
  }
  await run(env, "INSERT INTO shipsite_separations (id, user_sub, kind, created_at) VALUES (?, ?, ?, ?)",
    randomUUID(), user.sub, kind, new Date().toISOString());
  const left = plan === PACK_TIER ? await packRemaining(env, user.sub) : Math.max(0, limit - (await monthlyUsed(env, user.sub)));
  return json({ ...result, remaining: left });
}

// ---------- payments ----------

function paymentReady(env) {
  // Selling opens only when the owner's release authority allows it
  // (SALES_ENABLED=1) and the live/test keys plus price ids are bound; any
  // missing piece keeps the paid lanes off with the contract's fixed answer.
  const key = env.SHIPSITE_ENVIRONMENT === "production" ? env.PAYMENT_SECRET_KEY : (env.PAYMENT_TEST_SECRET_KEY || env.PAYMENT_SECRET_KEY);
  if (env.SALES_ENABLED !== "1") {
    console.warn("payments-off: SALES_ENABLED!=1, checkout stays unavailable (release authority public_sales=false)");
    return null;
  }
  return key ? { key, test: !key.startsWith("sk_live_") && !key.startsWith("rk_live_") } : null;
}

async function stripeApi(key, path, body) {
  const response = await fetch(`https://api.stripe.com/v1/${path}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${key}`, ...(body ? { "Content-Type": "application/x-www-form-urlencoded" } : {}) },
    ...(body ? { body: new URLSearchParams(body) } : {}),
  });
  const data = await response.json().catch(() => ({}));
  return { ok: response.ok, data };
}

// GET /api/pay/status: what the storefront gates on — keys bound, the mode the
// checkout key charges in, whether selling is open, this project's id and the
// price ids checkout charges with.
const PAYMENT_PRICE_VARS = ["STRIPE_PRICE_PRO", "STRIPE_PRICE_PRO_ANNUAL", "STRIPE_PRICE_STUDIO", "STRIPE_PRICE_STUDIO_ANNUAL", "STRIPE_PRICE_PACK"];

// This project's id: the plain var the platform mounts carry into both
// environments (SHIPSITE_PROJECT_ID), falling back to the site's own var.
const projectIdOf = (env) => env.SHIPSITE_PROJECT_ID ?? env.PROJECT_ID ?? "";

function payStatus(env) {
  const key = env.SHIPSITE_ENVIRONMENT === "production" ? env.PAYMENT_SECRET_KEY : (env.PAYMENT_TEST_SECRET_KEY || env.PAYMENT_SECRET_KEY);
  const products = PAYMENT_PRICE_VARS.map((v) => env[v]).filter(Boolean);
  const keysBound = Boolean(key && products.length === PAYMENT_PRICE_VARS.length);
  const mode = key && (key.startsWith("sk_live_") || key.startsWith("rk_live_")) ? "live" : "test";
  return json({ keysBound, mode, ready: keysBound && env.SALES_ENABLED === "1", project: projectIdOf(env), products });
}

async function payCheckout(request, env, ctx, api = stripeApi) {
  const payment = paymentReady(env);
  const planRaw = new URL(request.url).searchParams.get("plan") ?? "";
  const plan = checkoutTierOf(planRaw);
  const accept = request.headers.get("Accept") ?? "";
  const wantsPage = accept.includes("text/html");
  if (!plan) return wantsPage ? redirect("/pricing/?checkout=unknown_plan", 302) : json({ error: "unknown_plan" }, 400);
  if (!env.PAYMENT_PROVIDER) return wantsPage ? redirect("/pricing/?checkout=unavailable", 302) : json({ error: "payment_not_connected" }, 503);
  if (!payment) return wantsPage ? redirect("/pricing/?checkout=unavailable", 302) : json({ error: "payment_not_connected" }, 503);
  const priceId = env[plan.priceVar];
  if (!priceId) return wantsPage ? redirect("/pricing/?checkout=unavailable", 302) : json({ error: "payment_not_connected" }, 503);

  // Sign the visitor out first, then on to the provider.
  const user = await userForRequest(env, request);
  const token = cookiesOf(request)[SESSION_COOKIE];
  if (token) await run(env, "DELETE FROM shipsite_sessions WHERE token_hash = ?", hashToken(token)).catch(() => {});

  const orderId = randomUUID();
  const origin = new URL(request.url).origin;
  // The page's first-month intro ($2 first month): the monthly Pro checkout
  // applies the contract's first-time coupon, and only for a customer with no
  // completed order — a returning buyer pays the page's renewal price ($9).
  const paidBefore = user?.sub
    ? await first(env, "SELECT id FROM shipsite_orders WHERE user_sub = ? AND status = 'completed' LIMIT 1", user.sub).catch(() => null)
    : null;
  const introDiscount = env.PAYMENT_INTRO_COUPON && plan.tier === "pro" && plan.period === "monthly" && !paidBefore
    ? env.PAYMENT_INTRO_COUPON
    : null;
  const { ok, data } = await api(payment.key, "checkout/sessions", {
    mode: plan.mode,
    "line_items[0][price]": priceId,
    "line_items[0][quantity]": 1,
    // Live accounts without Stripe's automatic payment-method selection answer
    // "No valid payment method types" without an explicit list; card is the
    // activated method on this account (verified against a live session).
    "allowed_payment_method_types[]": "card",
    client_reference_id: user?.sub ?? orderId,
    success_url: `${origin}/api/pay/return?session_id={CHECKOUT_SESSION_ID}`,
    cancel_url: `${origin}/pricing/?checkout=cancelled`,
    ...(introDiscount ? { "discounts[0][coupon]": introDiscount } : {}),
    "metadata[shipsite_project_id]": projectIdOf(env),
    "metadata[shipsite_tier_id]": plan.tier,
    "metadata[tier]": plan.tier,
    "metadata[period]": plan.period,
    "metadata[order_id]": orderId,
    // The relay and webhook fulfillment join on these ids too, so they ride on
    // the subscription and the payment intent itself, not only the session.
    ...(plan.mode === "subscription"
      ? {
          "subscription_data[metadata][shipsite_project_id]": projectIdOf(env),
          "subscription_data[metadata][order_id]": orderId,
          "subscription_data[metadata][shipsite_tier_id]": plan.tier,
        }
      : {
          "payment_intent_data[metadata][shipsite_project_id]": projectIdOf(env),
          "payment_intent_data[metadata][order_id]": orderId,
          "payment_intent_data[metadata][shipsite_tier_id]": plan.tier,
        }),
  });
  if (!ok || !data?.url) return json({ error: "checkout_failed" }, 502);
  const test = !String(env.PAYMENT_SECRET_KEY ?? "").startsWith("sk_live_") && env.SHIPSITE_ENVIRONMENT !== "production";
  await run(env,
    `INSERT INTO shipsite_orders (id, user_sub, session_id, provider, provider_order_id, tier, period, amount_usd, currency, status, test, created_at, updated_at)
     VALUES (?, ?, ?, 'stripe', ?, ?, ?, NULL, 'USD', 'pending', ?, ?, ?)`,
    orderId, user?.sub ?? null, data.id, data.id, plan.tier, plan.period, test ? 1 : 0, new Date().toISOString(), new Date().toISOString());
  ctx?.waitUntil?.(recordEvent(env, ctx, "checkout_started", "/api/pay/checkout", {
    tier: plan.tier, period: plan.period, mode: payment.test ? "test" : "live", order_id: digest(data.id), provider: "stripe",
  }));
  return wantsPage ? redirect(data.url, 302) : json({ redirect: data.url });
}

async function grantCompleted(env, ctx, session, paymentKey) {
  const metadata = session?.metadata ?? {};
  if ((metadata.shipsite_project_id ?? "") !== projectIdOf(env)) return { granted: false, reason: "project_mismatch" };
  if ((session.payment_status ?? "") !== "paid") return { granted: false, reason: "not_paid" };
  const providerOrderId = session.id;
  const existing = await first(env, "SELECT id, status, user_sub FROM shipsite_orders WHERE provider = 'stripe' AND provider_order_id = ?", providerOrderId);
  if (existing?.status === "completed") return { granted: false, reason: "already_granted", order: existing };

  const sub = session.client_reference_id && /^[0-9a-f-]{36}$/.test(session.client_reference_id) && !session.client_reference_id.includes(existing?.id ?? "-")
    ? session.client_reference_id
    : (existing?.user_sub ?? session.client_reference_id ?? null);
  const amountUsd = session.amount_total != null ? session.amount_total / 100 : null;
  const tier = String(metadata.tier ?? "").slice(0, 40);
  const period = String(metadata.period ?? "").slice(0, 20);
  // The email the buyer paid with (Stripe's checkout contact): the anchor a
  // guest's restore-purchase request is matched against, server-side only.
  const buyerEmail = String(session.customer_details?.email ?? session.customer_email ?? "").trim().slice(0, 200);

  await run(env,
    `INSERT INTO shipsite_orders (id, user_sub, session_id, provider, provider_order_id, tier, period, amount_usd, currency, status, test, buyer_email, created_at, updated_at)
     VALUES (?, ?, ?, 'stripe', ?, ?, ?, ?, ?, 'completed', ?, ?, ?, ?)
       ON CONFLICT(id) DO UPDATE SET status = 'completed', buyer_email = COALESCE(excluded.buyer_email, shipsite_orders.buyer_email), updated_at = excluded.updated_at`,
    existing?.id ?? randomUUID(), sub, session.id, providerOrderId, tier, period, amountUsd,
    String(session.currency ?? "usd").toUpperCase(),
    String(session.id ?? "").startsWith("cs_test_") ? 1 : 0,
    buyerEmail || null,
    existing?.created_at ?? new Date().toISOString(), new Date().toISOString());
  if (sub) await run(env, "UPDATE shipsite_users SET plan = ? WHERE sub = ?", tier, sub).catch(() => {});
  // Both lanes reach this point: with ctx (payReturn) recordEvent hands the
  // write to waitUntil; without it (webhook/relay fulfillment) it awaits so
  // the analytics row commits before { received: true } goes back.
  await recordEvent(env, ctx, "purchase", "/api/pay/webhook", {
    provider: "stripe", kind: "purchase", tier, period, amount_usd: amountUsd ?? 0, order_id: digest(providerOrderId),
    test: String(session.id ?? "").startsWith("cs_test_") ? "1" : "0",
  });
  return { granted: true, sub, tier };
}

async function payReturn(request, env, ctx) {
  const payment = paymentReady(env);
  const sessionId = new URL(request.url).searchParams.get("session_id") ?? "";
  const accept = request.headers.get("Accept") ?? "";
  const wantsPage = accept.includes("text/html");
  if (!payment || !sessionId) return json({ error: payment ? "unknown_session" : "payment_not_connected" }, payment ? 400 : 503);
  const { ok, data } = await stripeApi(payment.key, `checkout/sessions/${encodeURIComponent(sessionId)}`);
  if (!ok) return wantsPage ? redirect("/pricing/?checkout=unverified", 302) : json({ error: "unknown_session" }, 404);
  const result = await grantCompleted(env, ctx, data, payment.key);
  if (!result.granted && ["project_mismatch", "not_paid"].includes(result.reason)) {
    return wantsPage ? redirect("/pricing/?checkout=unverified", 302) : json({ error: "unverified" }, 402);
  }
  // Bounded authenticated refresh: the exact original checkout was retrieved
  // server-side above and matched to this project before any grant.
  return wantsPage
    ? redirect(`/?checkout=completed&ref=${encodeURIComponent(digest(data.id))}`, 302)
    : json({ status: "completed" });
}

// POST /api/pay/restore { email }: a guest (or a visitor on a new device)
// names the email they paid with; the server matches that email against its
// own completed orders and re-grants the entitlement as a signed-in session.
// Nothing is granted from a return URL: only this server-side order match.
async function payRestore(request, env, ctx) {
  const user = await userForRequest(env, request);
  let body = {};
  try { body = await request.json(); } catch { body = {}; }
  // A signed-in visitor's verified Google email is tried first; a guest names
  // the email in the form. Both are matched server-side, never from the URL.
  const email = String(body?.email ?? user?.email ?? "").trim().slice(0, 200).toLowerCase();
  if (!EMAIL_RE.test(email)) return json({ error: "invalid_email" }, 400);
  if (rateLimited(`restore:${ipOf(request)}`, 10, 3600_000)) return json({ error: "rate_limited" }, 429);
  const orders = await env.DB.prepare(
    `SELECT id, tier, period, user_sub FROM shipsite_orders
      WHERE provider = 'stripe' AND status = 'completed' AND lower(buyer_email) = ?
      ORDER BY created_at DESC LIMIT 10`).bind(email).all().catch(() => ({ results: [] }));
  const list = orders.results ?? [];
  if (!list.length) return json({ error: "no_purchase_found" }, 404);
  // The entitlement follows the paid email: the same email restores the same
  // plan on any device, and an order already tied to an account keeps it.
  const sub = list.find((o) => o.user_sub)?.user_sub ?? `email:${digest(email)}`;
  const tier = list[0].tier;
  await run(env,
    `INSERT INTO shipsite_users (sub, email, name, picture, plan, created_at)
     VALUES (?, ?, NULL, NULL, ?, ?)
     ON CONFLICT(sub) DO UPDATE SET email = excluded.email, plan = excluded.plan`,
    sub, email, tier, new Date().toISOString()).catch(() => {});
  await run(env, "UPDATE shipsite_orders SET user_sub = ?, updated_at = ? WHERE id = ? AND user_sub IS NULL",
    sub, new Date().toISOString(), list[0].id).catch(() => {});
  const token = newToken();
  await run(env, "INSERT INTO shipsite_sessions (id, token_hash, user_sub, user_email, expires_at) VALUES (?, ?, ?, ?, ?)",
    randomUUID(), hashToken(token), sub, email, new Date(Date.now() + SESSION_DAYS * 86400_000).toISOString());
  ctx?.waitUntil?.(recordEvent(env, ctx, "purchase_restored", "/api/pay/restore", {
    tier, order_id: digest(list[0].id), provider: "stripe",
  }));
  return json({ ok: true, plan: tier }, 200, { "Set-Cookie": sessionCookie(token) });
}

async function payWebhook(request, env, ctx) {
  const secret = env.STRIPE_WEBHOOK_SECRET ?? env.PAYMENT_WEBHOOK_SECRET;
  const body = await request.text();
  const header = request.headers.get("Stripe-Signature") ?? "";
  let verified = false;
  if (secret && header) {
    const parts = Object.fromEntries(header.split(",").map((p) => p.split("=", 2).map((s, i) => (i ? s.trim() : s.trim()))));
    const expected = createHmac("sha256", secret).update(`${parts.t}.${body}`).digest("hex");
    const age = Math.abs(Date.now() / 1000 - Number(parts.t));
    verified = Boolean(parts.v1 && parts.t && age < 300 * 4 &&
      parts.v1.length === expected.length && timingSafeEqual(Buffer.from(parts.v1), Buffer.from(expected)));
  }
  if (!verified) return json({ error: "bad_signature" }, 400);
  let event;
  try { event = JSON.parse(body); } catch { return json({ error: "bad_signature" }, 400); }

  // Already verified above: fulfillment is shared with the relay lane.
  return fulfillStripeEvent(event, env);
}

// Shared Stripe fulfillment for both lanes: /api/pay/webhook (verified against
// STRIPE_WEBHOOK_SECRET / PAYMENT_WEBHOOK_SECRET above) and /api/pay/relay
// (verified by the platform's handleShipsiteRelay before calling). Takes an
// ALREADY VERIFIED event — no signature or relay-secret check here. Dedupes by
// Stripe event id across both lanes (shipsite_stripe_events) and by business
// effect: grantCompleted upserts idempotently on the provider order id and the
// refund UPDATE only moves a row that is not refunded yet. Returns
// { received: true } only after the DB writes commit.
async function fulfillStripeEvent(event, env) {
  const eventId = String(event?.id ?? "");
  if (eventId) {
    const seen = await run(env,
      "INSERT INTO shipsite_stripe_events (event_id, seen_at) VALUES (?, ?) ON CONFLICT(event_id) DO NOTHING",
      eventId, new Date().toISOString());
    if (seen?.meta && seen.meta.changes === 0) return { received: true, duplicate: true };
  }
  const payment = paymentReady(env) ?? { key: env.PAYMENT_SECRET_KEY ?? env.PAYMENT_TEST_SECRET_KEY };
  const type = String(event?.type ?? "");
  if (type === "checkout.session.completed" && payment.key) {
    const session = event.data?.object ?? {};
    const grant = await grantCompleted(env, null, session, payment.key);
    if (!grant.granted && grant.reason !== "already_granted") console.warn(`fulfill-grant-skipped:${grant.reason}`);
  } else if (type === "refund.created" || type === "charge.refunded") {
    const refundId = event.data?.object?.id ?? "";
    const orderId = event.data?.object?.payment_intent ?? event.data?.object?.charge ?? "";
    await run(env, "UPDATE shipsite_orders SET status = 'refunded', updated_at = ? WHERE provider_order_id = ? AND status != 'refunded'",
      new Date().toISOString(), orderId).catch(() => {});
    await recordEvent(env, null, "purchase", "/api/pay/webhook", {
      provider: "stripe", kind: "refund", order_id: digest(orderId || refundId), refund_id: digest(refundId),
    });
  } else if (type === "checkout.session.expired") {
    await run(env, "UPDATE shipsite_orders SET status = 'expired', updated_at = ? WHERE provider_order_id = ? AND status = 'pending'",
      new Date().toISOString(), event.data?.object?.id ?? "").catch(() => {});
  }
  // Everything unrelated is acknowledged without side effects.
  return { received: true };
}

async function payPlan(request, env) {
  const user = await userForRequest(env, request);
  const plan = user?.plan ?? "free";
  if (plan === PACK_TIER) {
    const remaining = await packRemaining(env, user.sub);
    return json({ plan, separations_remaining: remaining, separations_limit: PACK_ALLOWANCE });
  }
  const limit = PLAN_LIMITS[plan] ?? 0;
  const remaining = plan === "free" || !user ? 0 : Math.max(0, limit - (await monthlyUsed(env, user.sub)));
  return json({ plan, separations_remaining: remaining, separations_limit: limit });
}

async function payPortal(request, env) {
  // A browser opening the manage-subscription link follows a real redirect to
  // the provider's portal; JSON callers get the URL to follow themselves.
  const wantsPage = acceptsHtml(request);
  const back = (why) => redirect(`/account/?portal=${why}`, 302);
  const payment = paymentReady(env);
  if (!payment) return wantsPage ? back("unavailable") : json({ error: "payment_not_connected" }, 503);
  const user = await userForRequest(env, request);
  if (!user) return wantsPage ? back("sign-in") : json({ error: "sign_in_required" }, 401);
  const customerId = user.stripe_customer_id;
  if (!customerId) return wantsPage ? back("none") : json({ error: "no_billing_profile" }, 404);
  const { ok, data } = await stripeApi(payment.key, "billing_portal/sessions", {
    customer: customerId, return_url: `${new URL(request.url).origin}/account/`,
  });
  if (!ok || !data?.url) return wantsPage ? back("failed") : json({ error: "portal_failed" }, 502);
  return wantsPage ? redirect(data.url, 302) : json({ redirect: data.url });
}

// ---------- site: contact + events ----------

async function siteContact(request, env, ctx) {
  if (rateLimited(`contact:${ipOf(request)}`, 10, 3600_000)) return json({ error: "rate_limited" }, 429);
  let body;
  try { body = await request.json(); } catch { return json({ error: "bad_request" }, 400); }
  const email = String(body?.email ?? "").trim().slice(0, 200);
  const message = String(body?.message ?? "").trim().slice(0, 5000);
  const path = String(body?.path ?? "/contact/").slice(0, 120);
  if (!EMAIL_RE.test(email)) return json({ error: "invalid_email" }, 400);
  if (message.length < 2) return json({ error: "invalid_message" }, 400);
  if (String(body?.website ?? "")) return json({ ok: true }); // honeypot: acknowledge silently
  const id = randomUUID();
  await run(env, "INSERT INTO shipsite_contact_messages (id, path, payload, created_at) VALUES (?, ?, ?, ?)",
    id, path, JSON.stringify({ email, message, name: String(body?.name ?? "").slice(0, 120) }), new Date().toISOString());
  ctx?.waitUntil?.(recordEvent(env, ctx, "contact_message", path, {}));
  return json({ ok: true, id });
}

async function siteEvents(request, env, ctx) {
  let body;
  try { body = await request.json(); } catch { return json({ error: "bad_request" }, 400); }
  const name = String(body?.name ?? "");
  if (!EVENT_NAME_RE.test(name)) return json({ error: "bad_event" }, 400);
  if (name === "trial_task") return json({ error: "rejected" }, 403); // trial-task records are server-only, never public ingestion
  const path = String(body?.path ?? "/").slice(0, 120);
  let props = body?.props;
  if (props == null || typeof props !== "object" || Array.isArray(props)) props = {};
  const sid = typeof body?.sid === "string" && body.sid.length >= 8 ? body.sid.slice(0, 64) : null;
  if (!sid) for (const field of AGGREGATE_STRIP) delete props[field]; // aggregate mode: no identifiers
  const clean = {};
  for (const [k, v] of Object.entries(props)) if (v !== undefined && v !== null && String(v).length <= 120) clean[k] = v;
  if (env.SHIPSITE_EVENT_VERSION) clean.site_version_id = String(env.SHIPSITE_EVENT_VERSION).slice(0, 64);
  await run(env, "INSERT INTO shipsite_events (id, name, path, props, occurred_at, sid) VALUES (?, ?, ?, ?, ?, ?)",
    randomUUID(), name, path, JSON.stringify(clean).slice(0, 2000), new Date().toISOString(), sid);
  return json({ ok: true });
}

// ---------- router ----------

export async function handleApi(request, env, ctx) {
  const url = new URL(request.url);
  const path = url.pathname.replace(/\/+$/, "") || "/";
  const method = request.method.toUpperCase();

  try {
    if (path === "/api/auth/config" && method === "GET") {
      if (rateLimited(`cfg:${ipOf(request)}`, 60, 60_000)) return json({ error: "rate_limited" }, 429);
      return json({ sign_in_ready: googleReady(env) });
    }
    if (path === "/api/auth/google/start" && method === "GET") return googleStart(request, env);
    if (path === "/api/auth/google/callback" && method === "GET") return googleCallback(request, env, ctx);
    if (path === "/api/auth/me" && method === "GET") {
      // The platform session shape (lib/shipsite-auth.mjs serves the same
      // shipsite_sessions rows in this shape when the broker pair is bound).
      const user = await userForRequest(env, request);
      if (!user) return json({ signedIn: false }, 401);
      const plan = user.plan ?? "free";
      return json({
        signedIn: true,
        user: { email: user.email ?? null, name: user.name ?? null, picture: user.picture ?? null },
        plan,
        subscription: plan === "pro" || plan === "studio",
      });
    }
    if (path === "/api/auth/logout" && (method === "GET" || method === "POST")) {
      const token = cookiesOf(request)[SESSION_COOKIE];
      if (token) await run(env, "DELETE FROM shipsite_sessions WHERE token_hash = ?", hashToken(token)).catch(() => {});
      // Both cookies either sign-in lane may have set. Browser navigation
      // lands back on the site; fetch callers get JSON — the same contract
      // lib/shipsite-auth.mjs uses.
      const setCookies = [clearCookie(SESSION_COOKIE), clearCookie(SESSION_HINT_COOKIE)];
      const wantsJson = request.headers.get("x-requested-with") === "fetch" || !acceptsHtml(request);
      if (wantsJson) {
        const headers = new Headers({ "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
        for (const c of setCookies) headers.append("Set-Cookie", c);
        return new Response(JSON.stringify({ ok: true }), { status: 200, headers });
      }
      const headers = new Headers({ Location: "/", "Cache-Control": "no-store" });
      for (const c of setCookies) headers.append("Set-Cookie", c);
      return new Response(null, { status: 303, headers });
    }
    if (path === "/api/separate") {
      if (method !== "POST") return json({ error: "method_not_allowed" }, 405, { Allow: "POST" });
      return separate(request, env, ctx);
    }
    if (path === "/api/pay/status" && method === "GET") return payStatus(env);
    if (path === "/api/pay/checkout" && method === "GET") return payCheckout(request, env, ctx);
    if (path === "/api/pay/return" && method === "GET") return payReturn(request, env, ctx);
    if (path === "/api/pay/webhook") {
      if (method !== "POST") return json({ error: "method_not_allowed" }, 405, { Allow: "POST" });
      return payWebhook(request, env, ctx);
    }
    if (path === "/api/pay/plan" && method === "GET") return payPlan(request, env);
    if (path === "/api/pay/restore") {
      if (method !== "POST") return json({ error: "method_not_allowed" }, 405, { Allow: "POST" });
      return payRestore(request, env, ctx);
    }
    if (path === "/api/pay/portal" && method === "GET") return payPortal(request, env);
    if (path === "/api/_site/contact") {
      if (method !== "POST") return json({ error: "method_not_allowed" }, 405, { Allow: "POST" });
      return siteContact(request, env, ctx);
    }
    if (path === "/api/_site/events") {
      if (method !== "POST") return json({ error: "method_not_allowed" }, 405, { Allow: "POST" });
      return siteEvents(request, env, ctx);
    }
    if (path === "/api" || path.startsWith("/api/")) {
      // A visitor opening a backend address gets a redirect to a human page,
      // never raw JSON from a stray GET.
      if (method === "GET" && (acceptsHtml(request))) return redirect("/", 302);
      return json({ error: "not_found" }, 404);
    }
    return null; // not an /api path: let the asset layer serve the site
  } catch (error) {
    console.error(`api-error:${path}:${error?.message ?? error}`);
    return json({ error: "internal_error" }, 500);
  }
}

function acceptsHtml(request) {
  return (request.headers.get("Accept") ?? "").includes("text/html");
}

// Test hooks for the offline checkout harness (scripts/offline-checkout-test.mjs):
// the plan mapping and the checkout builder with the provider injected, so the
// exact request is asserted with no network and no credentials.
export { checkoutTierOf, payCheckout, fulfillStripeEvent };
