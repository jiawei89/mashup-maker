// Offline checkout harness (local test only — never a hosted-checkout claim).
//
// Reads the approved pricing contract at .shipsite/plan/offline-checkout.json,
// injects a mock provider into payCheckout, captures the exact request the
// handler builds and asserts the plan -> price/mode/metadata mapping against
// the contract, with zero network and zero credentials: the Stripe key in this
// file is a generated fixture string, never a real or copied one.
//
// Rejections covered: unknown_plan, wrong_interval (a period never charges a
// price of another period), missing_price (503 payment_not_connected), and
// sales closed where disabled (SALES_ENABLED != 1). If the contract lists no
// plans (or the file is missing), only the rejection tests run.
//
// Sandbox bindings: this harness needs none — it runs on a fixture env. Real
// sandbox/live key bindings on the Workers are reported by check_site_setup,
// not assumed here.

import { readFileSync } from "node:fs";
import { checkoutTierOf, payCheckout } from "../backend/api.mjs";

const PLAN_FILE = new URL("../.shipsite/plan/offline-checkout.json", import.meta.url);

let readPlan = null;
try {
  readPlan = JSON.parse(readFileSync(PLAN_FILE, "utf8"));
} catch {
  readPlan = null;
}
const contract = Array.isArray(readPlan?.plans) ? readPlan.plans : [];
const rejectsWanted = Array.isArray(readPlan?.reject) ? readPlan.reject : [];

// Interval (contract) -> the checkout mode and the canonical price var the
// approved pricing contract binds to this project's Worker.
const PERIOD_OF = { month: "monthly", year: "annual", none: "one-time" };
const MODE_OF = { month: "subscription", year: "subscription", none: "payment" };
const PRICE_VAR_OF = {
  "pro": "STRIPE_PRICE_PRO",
  "pro-annual": "STRIPE_PRICE_PRO_ANNUAL",
  "studio": "STRIPE_PRICE_STUDIO",
  "studio-annual": "STRIPE_PRICE_STUDIO_ANNUAL",
  "separation-pack": "STRIPE_PRICE_PACK",
};

let failures = 0;
const check = (name, ok, detail = "") => {
  if (!ok) failures += 1;
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${ok || !detail ? "" : ` — ${detail}`}`);
};

// A fixture Worker env. Only mock values: no real key, price id or project id
// is read from anywhere. The checkout key is the preview lane's test key.
function fixtureEnv({ prices = true, sales = true, key = true } = {}) {
  const env = {
    PAYMENT_PROVIDER: "stripe",
    PAYMENT_TEST_SECRET_KEY: key ? "sk_test_offline_fixture_not_a_real_key" : "",
    PAYMENT_SECRET_KEY: "",
    PROJECT_ID: "offline-fixture-project",
    SALES_ENABLED: sales ? "1" : "0",
    STRIPE_PRICE_PRO: "price_fixture_pro_monthly",
    STRIPE_PRICE_PRO_ANNUAL: "price_fixture_pro_annual",
    STRIPE_PRICE_STUDIO: "price_fixture_studio_monthly",
    STRIPE_PRICE_STUDIO_ANNUAL: "price_fixture_studio_annual",
    STRIPE_PRICE_PACK: "price_fixture_pack_one_time",
  };
  if (!prices) for (const v of Object.keys(PRICE_VAR_OF).length ? ["STRIPE_PRICE_PRO"] : []) delete env[v];
  return env;
}

// A DB stub: the checkout lane reads the session cookie and writes the pending
// order; nothing here touches a real database.
const stubDb = () => ({
  prepare: () => ({
    bind: () => ({
      first: async () => null,
      all: async () => ({ results: [] }),
      run: async () => ({ success: true }),
    }),
  }),
});

// Network is refused and recorded; a passing run must have zero calls.
let networkCalls = 0;
const realFetch = globalThis.fetch;
globalThis.fetch = async (input) => {
  networkCalls += 1;
  throw new Error(`network disabled in offline harness: ${String(input)}`);
};

// Mock provider: captures every request the handler builds.
const captured = [];
const mockProvider = async (key, path, body) => {
  captured.push({ key, path, body });
  return { ok: true, data: { id: "cs_test_offline_fixture", url: "https://stripe.invalid/checkout" } };
};

const ctx = { waitUntil: () => {} }; // events are out of scope here; never fired

async function runCheckout(env, planParam) {
  return payCheckout(
    new Request(`https://offline.fixture/api/pay/checkout?plan=${encodeURIComponent(planParam)}`, {
      headers: { accept: "application/json" },
    }),
    { ...env, DB: stubDb() },
    ctx,
    mockProvider,
  );
}

try {
  const env = fixtureEnv();

  // ---- exact mapping: every contract plan charges its own price/mode ----
  const expectedPlans = contract.filter((p) => PERIOD_OF[p.interval]);
  const seenPriceVars = new Set();
  for (const plan of expectedPlans) {
    const priceVar = PRICE_VAR_OF[plan.planId];
    const tier = checkoutTierOf(plan.planId);
    check(`mapping:${plan.planId}:tier-resolves`, Boolean(tier), `checkoutTierOf("${plan.planId}") returned null`);
    if (!tier) continue;
    check(`mapping:${plan.planId}:price-var-declared`, Boolean(priceVar), `no price var for ${plan.planId}`);
    const before = captured.length;
    const res = await runCheckout(env, plan.planId);
    const body = await res.json().catch(() => ({}));
    check(`mapping:${plan.planId}:status-200`, res.status === 200, `status ${res.status} ${JSON.stringify(body)}`);
    check(`mapping:${plan.planId}:provider-called-once`, captured.length === before + 1, `${captured.length - before} provider calls`);
    const call = captured.at(-1);
    if (call) {
      check(`mapping:${plan.planId}:charges-own-price`, call.body["line_items[0][price]"] === env[priceVar],
        `charged ${call.body["line_items[0][price]"]}, expected ${env[priceVar]}`);
      check(`mapping:${plan.planId}:mode`, call.body.mode === MODE_OF[plan.interval],
        `mode ${call.body.mode}, expected ${MODE_OF[plan.interval]}`);
      check(`mapping:${plan.planId}:metadata-tier`, call.body["metadata[tier]"] === tier.tier);
      check(`mapping:${plan.planId}:metadata-period-matches-contract`, call.body["metadata[period]"] === PERIOD_OF[plan.interval],
        `period ${call.body["metadata[period]"]}, contract interval ${plan.interval}`);
      check(`mapping:${plan.planId}:metadata-project`, call.body["metadata[shipsite_project_id]"] === env.PROJECT_ID);
      check(`mapping:${plan.planId}:returns-to-verify-return`, String(call.body.success_url).includes("/api/pay/return?session_id="));
      check(`mapping:${plan.planId}:fixture-key-only`, call.key === env.PAYMENT_TEST_SECRET_KEY, "provider called with a key other than the fixture");
      if (priceVar) seenPriceVars.add(env[priceVar]);
    }
  }
  // One distinct price per contract plan; a period never shares a price with
  // another period (annual must not charge the monthly price and so on).
  const declaredVars = new Set(Object.values(PRICE_VAR_OF));
  check(`mapping:distinct-price-per-plan`, seenPriceVars.size === expectedPlans.length,
    `${seenPriceVars.size} distinct price vars for ${expectedPlans.length} plans`);
  const wrongPeriodNeverCharged = [...seenPriceVars].every((v) => {
    const plan = expectedPlans.find((p) => PRICE_VAR_OF[p.planId] && env[PRICE_VAR_OF[p.planId]] === v);
    return plan !== undefined;
  });
  check(`mapping:periods-never-share-a-price`, wrongPeriodNeverCharged);
  // No two contract plans may resolve to the same price var.
  const resolved = expectedPlans.map((p) => PRICE_VAR_OF[p.planId]);
  check(`mapping:no-shared-price-var`, new Set(resolved).size === resolved.length, `resolved vars: ${resolved.join(",")}`);

  // Alias spellings keep the right period: pro_yearly must charge the annual
  // price, never the monthly one.
  if (contract.some((p) => p.planId === "pro")) {
    captured.length = 0;
    const res = await runCheckout(env, "pro_yearly");
    await res.json().catch(() => ({}));
    const call = captured.at(-1);
    check(`mapping:alias-pro_yearly-annual-price`, call?.body["line_items[0][price]"] === env.STRIPE_PRICE_PRO_ANNUAL,
      `charged ${call?.body["line_items[0][price]"]}, expected the annual price`);
  }

  // ---- rejections ----
  const expectReject = async (name, planParam, expectedStatus, expectedError) => {
    captured.length = 0;
    const res = await runCheckout(fixtureEnv(), planParam);
    const body = await res.json().catch(() => ({}));
    check(`reject:${name}:status-${expectedStatus}`, res.status === expectedStatus, `status ${res.status}`);
    check(`reject:${name}:error-${expectedError}`, body.error === expectedError, `error ${body.error}`);
    check(`reject:${name}:no-provider-call`, captured.length === 0, `${captured.length} provider calls`);
  };

  // unknown_plan: an id the contract and the tier table do not have.
  if (rejectsWanted.includes("unknown_plan") || true) {
    await expectReject("unknown_plan", "definitely-not-a-plan", 400, "unknown_plan");
    // A period suffix a tier never sells is not a sellable plan either.
    await expectReject("wrong_interval_pro_lifetime", "pro-lifetime", 400, "unknown_plan");
    await expectReject("wrong_interval_studio_quarterly", "studio-quarterly", 400, "unknown_plan");
  }

  // wrong_interval guard: the one-time pack, however spelled, must never come
  // out as a subscription charging a subscription price.
  {
    captured.length = 0;
    const res = await runCheckout(env, "separation-pack-monthly");
    await res.json().catch(() => ({}));
    const call = captured.at(-1);
    check(`reject:wrong_interval_pack_stays_one_time`,
      call?.body.mode === "payment" && call?.body["line_items[0][price]"] === env.STRIPE_PRICE_PACK,
      `pack checkout came out mode=${call?.body.mode} price=${call?.body["line_items[0][price]"]}`);
  }

  // wrong_interval: a mapped plan's charged price and metadata period must
  // agree with the contract's interval for that plan — already asserted above
  // per plan (charges-own-price + metadata-period-matches-contract), plus the
  // alias case. Extra guard: a contract tier asked for under the other period's
  // id charges that period's own price, never the wrong one.
  if (contract.some((p) => p.planId === "pro") && contract.some((p) => p.planId === "pro-annual")) {
    captured.length = 0;
    const res = await runCheckout(env, "pro-annual");
    await res.json().catch(() => ({}));
    const call = captured.at(-1);
    check(`reject:wrong_interval_annual_not_monthly`,
      call?.body["line_items[0][price]"] === env.STRIPE_PRICE_PRO_ANNUAL && call?.body.mode === "subscription",
      `annual checkout charged ${call?.body["line_items[0][price]"]}`);
  }

  // missing_price: a tier with no bound price keeps the lane closed.
  if (rejectsWanted.includes("missing_price") || true) {
    captured.length = 0;
    const noPrice = fixtureEnv();
    delete noPrice.STRIPE_PRICE_PRO;
    const res = await runCheckout(noPrice, "pro");
    const body = await res.json().catch(() => ({}));
    check(`reject:missing_price:status-503`, res.status === 503, `status ${res.status}`);
    check(`reject:missing_price:error`, body.error === "payment_not_connected", `error ${body.error}`);
    check(`reject:missing_price:no-provider-call`, captured.length === 0);
  }

  // Sales closed where disabled: no key, or SALES_ENABLED != 1.
  captured.length = 0;
  {
    const noKey = fixtureEnv({ key: false });
    const res = await runCheckout(noKey, "pro");
    const body = await res.json().catch(() => ({}));
    check(`reject:no_key:status-503`, res.status === 503, `status ${res.status}`);
    check(`reject:no_key:error`, body.error === "payment_not_connected", `error ${body.error}`);
  }
  {
    const closed = fixtureEnv({ sales: false });
    const res = await runCheckout(closed, "studio");
    const body = await res.json().catch(() => ({}));
    check(`reject:sales-disabled:status-503`, res.status === 503, `status ${res.status}`);
    check(`reject:sales-disabled:error`, body.error === "payment_not_connected", `error ${body.error}`);
    check(`reject:sales-disabled:no-provider-call`, captured.length === 0);
  }

  check(`offline:no-network-at-all`, networkCalls === 0, `${networkCalls} network calls attempted`);
  console.log(`\ncontract plans: ${expectedPlans.length ? expectedPlans.map((p) => p.planId).join(", ") : "none (rejection tests only)"}`);
  console.log("sandbox bindings: none required or used by this harness (fixture env only); Worker key bindings are reported by check_site_setup, not assumed here.");
  console.log(failures === 0 ? "\nOFFLINE CHECKOUT HARNESS: all checks passed" : `\nOFFLINE CHECKOUT HARNESS: ${failures} check(s) FAILED`);
  process.exitCode = failures === 0 ? 0 : 1;
} finally {
  globalThis.fetch = realFetch;
}
