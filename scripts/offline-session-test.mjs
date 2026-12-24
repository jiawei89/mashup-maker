// Offline session + fulfillment harness (local test only, fixture data only).
//
// Exercises the site's own session and fulfillment handlers against a stub D1:
//  - GET /api/auth/me with a standard shipsite_sessions row (the shape
//    lib/shipsite-auth.mjs also serves when the broker pair is bound),
//  - /api/auth/logout for fetch (JSON, both cookies cleared) and for browser
//    navigation (303 to /), deleting the session row,
//  - fulfillStripeEvent (backend/api.mjs): the shared, already-verified Stripe
//    fulfillment — project check, grant, refund, expiry and event-id dedupe
//    across the webhook and relay lanes.
//
// Zero network, zero credentials: every value here is a generated fixture.

import { handleApi, fulfillStripeEvent } from "../backend/api.mjs";

let failures = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failures += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || !detail ? "" : ` — ${detail}`}`);
};

// A stub D1. `first` answers the session join and the order lookup from the
// fixtures; `run` records every statement and emulates the dedupe table's
// ON CONFLICT DO NOTHING (changes = 0 on a repeat event id).
function fakeDb({ sessionRow = null, orderRow = null } = {}) {
  const calls = [];
  const seenEvents = new Set();
  return {
    calls,
    seenEvents,
    prepare(sql) {
      const norm = () => sql.replace(/\s+/g, " ").trim();
      return {
        bind(...params) {
          const entry = { sql: norm(), params };
          calls.push(entry);
          return {
            first: async () => {
              if (entry.sql.includes("shipsite_sessions")) return sessionRow;
              if (entry.sql.includes("shipsite_orders")) return orderRow;
              return null;
            },
            all: async () => ({ results: [] }),
            run: async () => {
              if (entry.sql.includes("shipsite_stripe_events")) {
                const eventId = String(entry.params[0] ?? "");
                if (seenEvents.has(eventId)) return { success: true, meta: { changes: 0 } };
                seenEvents.add(eventId);
                return { success: true, meta: { changes: 1 } };
              }
              return { success: true, meta: { changes: 1 } };
            },
          };
        },
      };
    },
  };
}

const env = {
  PAYMENT_PROVIDER: "stripe",
  PAYMENT_TEST_SECRET_KEY: "sk_test_offline_fixture_not_a_real_key",
  PAYMENT_SECRET_KEY: "",
  SHIPSITE_PROJECT_ID: "prj_offline_fixture",
  PROJECT_ID: "prj_offline_fixture",
  SALES_ENABLED: "1",
  STRIPE_PRICE_PRO: "price_fixture_pro_monthly",
};

let networkCalls = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = async (input) => {
  networkCalls += 1;
  throw new Error(`network disabled in offline harness: ${String(input)}`);
};

const ctx = { waitUntil: () => {} };

const jsonReq = (path, init = {}) =>
  new Request(`https://offline.fixture${path}`, {
    ...init,
    headers: { accept: "application/json", "x-requested-with": "fetch", ...(init.headers ?? {}) },
  });

// A standard session row as shipsite_sessions holds it (token_hash is the
// SHA-256 hex of the shipsite_session cookie token).
// 64 chars: userForRequest rejects tokens shorter than 32.
const SESSION_TOKEN = "fixture-session-token-value-0123456789abcdef-0123456789abcdef";
const sessionRow = {
  id: "row_fixture_1",
  token_hash: "deadbeef".repeat(8),
  user_sub: "sub_fixture_1",
  user_email: "buyer@fixture.test",
  email: "buyer@fixture.test",
  name: "Fixture Buyer",
  picture: "https://fixture.test/p.png",
  sub: "sub_fixture_1",
  plan: "pro",
  expires_at: new Date(Date.now() + 5 * 86400_000).toISOString(),
};

try {
  // ---- /api/auth/me: signed in (subscription tier) ----
  {
    const db = fakeDb({ sessionRow });
    const res = await handleApi(jsonReq("/api/auth/me", { headers: { cookie: `shipsite_session=${SESSION_TOKEN}` } }), { ...env, DB: db }, ctx);
    const body = await res.json().catch(() => ({}));
    check("me:signed-in:status-200", res.status === 200, `status ${res.status} ${JSON.stringify(body)}`);
    check("me:signed-in:flag", body.signedIn === true, JSON.stringify(body));
    check("me:signed-in:user-email", body.user?.email === "buyer@fixture.test", JSON.stringify(body.user));
    check("me:signed-in:plan", body.plan === "pro", `plan ${JSON.stringify(body.plan)}`);
    check("me:signed-in:subscription-true", body.subscription === true, `subscription ${JSON.stringify(body.subscription)}`);
    check("me:signed-in:no-session-write", db.calls.every((c) => !c.sql.startsWith("INSERT INTO shipsite_sessions")), "me must not rewrite the row");
  }

  // ---- /api/auth/me: free tier ----
  {
    const db = fakeDb({ sessionRow: { ...sessionRow, plan: "free" } });
    const res = await handleApi(jsonReq("/api/auth/me", { headers: { cookie: `shipsite_session=${SESSION_TOKEN}` } }), { ...env, DB: db }, ctx);
    const body = await res.json().catch(() => ({}));
    check("me:free:plan-free", body.plan === "free", `plan ${JSON.stringify(body.plan)}`);
    check("me:free:subscription-false", body.subscription === false, `subscription ${JSON.stringify(body.subscription)}`);
  }

  // ---- /api/auth/me: signed out (401, not 200) ----
  {
    const db = fakeDb({});
    const res = await handleApi(jsonReq("/api/auth/me", { headers: { cookie: `shipsite_session=${SESSION_TOKEN}` } }), { ...env, DB: db }, ctx);
    const body = await res.json().catch(() => ({}));
    check("me:signed-out:status-401", res.status === 401, `status ${res.status} ${JSON.stringify(body)}`);
    check("me:signed-out:flag", body.signedIn === false, JSON.stringify(body));
  }

  // ---- /api/auth/me: expired session row counts as signed out ----
  {
    const db = fakeDb({ sessionRow: null }); // the join filters the expired row out
    const res = await handleApi(jsonReq("/api/auth/me", { headers: { cookie: `shipsite_session=${SESSION_TOKEN}` } }), { ...env, DB: db }, ctx);
    check("me:expired:status-401", res.status === 401, `status ${res.status}`);
  }

  // ---- /api/auth/logout: fetch caller gets JSON, both cookies cleared ----
  {
    const db = fakeDb({ sessionRow });
    const res = await handleApi(
      jsonReq("/api/auth/logout", { method: "POST", headers: { cookie: `shipsite_session=${SESSION_TOKEN}` } }),
      { ...env, DB: db }, ctx,
    );
    const body = await res.json().catch(() => ({}));
    check("logout:fetch:status-200", res.status === 200, `status ${res.status}`);
    check("logout:fetch:json-ok", body.ok === true, JSON.stringify(body));
    const cookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get("Set-Cookie") ?? ""];
    check("logout:fetch:two-cookies", cookies.length === 2, `cookies ${JSON.stringify(cookies)}`);
    check("logout:fetch:clears-session-cookie", cookies.some((c) => c.startsWith("shipsite_session=") && c.includes("Max-Age=0")), JSON.stringify(cookies));
    check("logout:fetch:clears-hint-cookie", cookies.some((c) => c.startsWith("shipsite_session_hint=") && c.includes("Max-Age=0")), JSON.stringify(cookies));
    check("logout:fetch:deletes-row", db.calls.some((c) => c.sql.startsWith("DELETE FROM shipsite_sessions")), "no DELETE seen");
  }

  // ---- /api/auth/logout: browser navigation gets 303 to / with cleared cookies ----
  {
    const db = fakeDb({ sessionRow });
    const res = await handleApi(
      new Request("https://offline.fixture/api/auth/logout", {
        method: "GET",
        headers: { accept: "text/html", cookie: `shipsite_session=${SESSION_TOKEN}` },
      }),
      { ...env, DB: db }, ctx,
    );
    check("logout:browser:status-303", res.status === 303, `status ${res.status}`);
    check("logout:browser:location-root", res.headers.get("Location") === "/", `Location ${res.headers.get("Location")}`);
    const cookies = res.headers.getSetCookie ? res.headers.getSetCookie() : [res.headers.get("Set-Cookie") ?? ""];
    check("logout:browser:two-cookies", cookies.length === 2, `cookies ${JSON.stringify(cookies)}`);
    check("logout:browser:deletes-row", db.calls.some((c) => c.sql.startsWith("DELETE FROM shipsite_sessions")), "no DELETE seen");
  }

  // ---- fulfillStripeEvent: grants a paid checkout session for this project ----
  const checkoutSession = (over = {}) => ({
    id: "cs_fixture_1",
    object: "checkout.session",
    mode: "subscription",
    payment_status: "paid",
    amount_total: 2300,
    currency: "usd",
    livemode: false,
    subscription: "sub_fixture_1",
    customer_details: { email: "buyer@fixture.test" },
    metadata: {
      shipsite_project_id: "prj_offline_fixture",
      shipsite_tier_id: "pro",
      order_id: "ord_fixture_1",
    },
    ...over,
  });

  {
    const db = fakeDb({});
    const out = await fulfillStripeEvent({ id: "evt_fixture_1", type: "checkout.session.completed", data: { object: checkoutSession() } }, { ...env, DB: db });
    check("fulfill:grant:received", out?.received === true, JSON.stringify(out));
    check("fulfill:grant:order-upsert", db.calls.some((c) => c.sql.includes("shipsite_orders") && (c.sql.startsWith("INSERT") || c.sql.startsWith("UPDATE"))), db.calls.map((c) => c.sql).join(" | "));
    check("fulfill:grant:event-recorded", db.calls.some((c) => c.sql.includes("purchase") || c.sql.includes("INSERT INTO shipsite_events")), db.calls.map((c) => c.sql).join(" | "));
  }

  // ---- fulfillStripeEvent: another project's checkout is never granted ----
  {
    const db = fakeDb({});
    const out = await fulfillStripeEvent(
      { id: "evt_fixture_2", type: "checkout.session.completed", data: { object: checkoutSession({ metadata: { shipsite_project_id: "prj_someone_else", shipsite_tier_id: "pro", order_id: "ord_fixture_2" } }) } },
      { ...env, DB: db },
    );
    check("fulfill:wrong-project:acknowledged", out?.received === true, JSON.stringify(out));
    check("fulfill:wrong-project:no-order-write", !db.calls.some((c) => c.sql.includes("shipsite_orders") && c.sql.startsWith("INSERT")), db.calls.map((c) => c.sql).join(" | "));
  }

  // ---- fulfillStripeEvent: the same event id is granted once across lanes ----
  {
    const db = fakeDb({});
    const event = { id: "evt_fixture_dup", type: "checkout.session.completed", data: { object: checkoutSession({ id: "cs_fixture_dup", metadata: { shipsite_project_id: "prj_offline_fixture", shipsite_tier_id: "pro", order_id: "ord_fixture_dup" } }) } };
    const first = await fulfillStripeEvent(event, { ...env, DB: db });
    const grantWrites = () => db.calls.filter((c) => c.sql.includes("shipsite_orders") && (c.sql.startsWith("INSERT") || c.sql.startsWith("UPDATE"))).length;
    const afterFirst = grantWrites();
    const second = await fulfillStripeEvent(event, { ...env, DB: db }); // retry, or the relay lane's copy
    check("dedupe:first-grants", first?.received === true, JSON.stringify(first));
    check("dedupe:second-is-duplicate", second?.received === true && second.duplicate === true, JSON.stringify(second));
    check("dedupe:no-second-grant", grantWrites() === afterFirst, `grant writes ${afterFirst} -> ${grantWrites()}`);
  }

  // ---- fulfillStripeEvent: refund marks the order, once ----
  {
    const db = fakeDb({ orderRow: { id: "ord_fixture_1", status: "paid" } });
    const out = await fulfillStripeEvent({ id: "evt_fixture_refund", type: "refund.created", data: { object: { id: "re_fixture_1", payment_intent: "pi_fixture_1" } } }, { ...env, DB: db });
    check("refund:acknowledged", out?.received === true, JSON.stringify(out));
    const upd = db.calls.find((c) => c.sql.includes("shipsite_orders") && c.sql.includes("'refunded'"));
    check("refund:order-marked", Boolean(upd), db.calls.map((c) => c.sql).join(" | "));
  }

  // ---- fulfillStripeEvent: an expired checkout never grants ----
  {
    const db = fakeDb({});
    const out = await fulfillStripeEvent({ id: "evt_fixture_exp", type: "checkout.session.expired", data: { object: checkoutSession({ payment_status: "unpaid" }) } }, { ...env, DB: db });
    check("expired:acknowledged", out?.received === true, JSON.stringify(out));
    check("expired:no-order-insert", !db.calls.some((c) => c.sql.includes("shipsite_orders") && c.sql.startsWith("INSERT")), db.calls.map((c) => c.sql).join(" | "));
  }

  check("offline-session:no-network-at-all", networkCalls === 0, `${networkCalls} network calls`);
} finally {
  globalThis.fetch = realFetch;
}

if (failures > 0) {
  console.log(`\nOFFLINE SESSION HARNESS: ${failures} check(s) FAILED`);
  process.exitCode = 1;
} else {
  console.log("\nOFFLINE SESSION HARNESS: all checks passed");
}
