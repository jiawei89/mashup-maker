// The words the site's own code writes, in every language the site serves.
//
// Page copy lives in content/*.json. Everything else a visitor reads comes
// from here: a tool's labels, buttons, placeholders, progress and result
// states, error messages and their fixes, aria-labels, the header's and the
// footer's own words. A component never writes a sentence inline.
//
// How a page uses it: the page (a server component) knows its language
// (the resolved locale's code, or siteConfig.language) and passes
// `uiStringsFor(language)` to its "use client" tool as a prop; the tool
// renders `t.someKey`. This module imports nothing, so a client component
// that does import it ships only these strings, never lib/site-config.json.
// A new language is then a data change: add its entry below and its pages
// under /{code}/, and no component changes.

/** Every string the site's code uses, in the primary language. */
const primary = {
  // chrome
  skipToContent: "Skip to content",
  menu: "Menu",
  navMain: "Main",
  navAccount: "Account",
  navContact: "Contact",
  closingCta: "Mix two songs now",
  closingLine: "That's the whole picture — the mixer is at the top of this page, ready when you are.",
  faqHeading: "Questions about mixing two songs",
  howToFaqHeading: "Questions about making a mashup",
  songsFaqHeading: "Questions about picking mashup songs",
  whatIsFaqHeading: "Questions about what a mashup is",
  waveAlt: "The two songs' waveforms overlaid on one beat grid",
  qualityStandard: "Standard (192 kbps)",
  qualityHigh: "High (320 kbps)",

  // the mixer: two lanes
  laneFirst: "First song — sings the melody",
  laneSecond: "Second song — plays the backing",
  chooseFile: "Choose file",
  noFileFirst: "No file chosen",
  noFileSecond: "No second song yet",
  fileFormats: "MP3, WAV, M4A or FLAC",

  // the guide's checked example pair (CC BY 3.0; the licence link follows in JSX)
  exampleBtn: "Load the example pair",
  exampleLoading: "Loading the example pair…",
  exampleCredit: "“Somewhere Sunny” + “Basic Implosion” — Kevin MacLeod (incompetech.com), licensed",
  swap: "Swap songs",
  volume: "Volume",
  volumeFirstLabel: "First song volume",
  volumeSecondLabel: "Second song volume",
  offsetFineLabel: "Fine offset",
  savesAs: "Saves as {name}",

  // the one primary action through its states
  addBoth: "Add both songs",
  addSecond: "Add the second song",
  alignPlay: "Align & Play",
  aligning: "Aligning…",

  // the wait
  stageRead: "Reading files",
  stageDetect: "Detecting BPM and key",
  stageAlign: "Aligning tempos",
  stageRender: "Rendering mix",
  progressLabel: "Mixing progress",

  // the result
  resultTitle: "Your mashup",
  chipBpm: "{bpm} BPM",
  keyMajor: "major",
  keyMinor: "minor",
  gapLine: "{gap} BPM apart — the second song sits {pct}% on the first song's beat grid.",
  gapCapped: "The {gap} BPM gap is wider than the ±30% stretch cap, so the second song sits {pct}% toward it.",
  listenLabel: "Listen to",
  listenMashup: "Mashup",
  listenFirst: "First song",
  listenSecond: "Second song",
  play: "Play",
  pause: "Pause",
  seekLabel: "Position in the mix",
  exportMp3: "Export MP3",
  exportWorking: "Encoding {pct}%",
  exportDone: "MP3 saved",
  moreOptions: "More options",
  exportQuality: "Export quality",
  privacyLine: "Both songs stay on your device — the mixing, the detection and the MP3 export all run in this tab.",
  errUnsupported: "That file is not audio this browser can read. Use an MP3, WAV, M4A or FLAC file.",
  errDecode: "This file could not be decoded. If it plays in your music app, try exporting it again as MP3 or WAV.",
  errEmpty: "That file has no audio in it.",
  errGeneric: "Something went wrong while mixing. Your files never left the browser — try again.",

  // the after-result offer card (the pricing contract's entry offer)
  upgradeTitle: "Want just the first song's vocal over the second's backing?",

  // the upgrade card's "hear the difference" sample (a synthetic example)
  sampleTitle: "Hear the difference",
  samplePro: "Pro — WAV export",
  sampleFree: "Free — MP3",
  samplePreparing: "Making the example…",
  sampleNote:
    "A synthetic example made in this tab — not your songs. It shows what a Pro WAV export keeps that the free MP3's compression smooths away (a simplified simulation).",
  sampleFailed: "This browser could not make the example.",

  // Pro's entitlements, the pricing contract's words
  // the result-moment offer: the pricing contract's entry offer (Pro intro, $1 first month)
  offerButton: "Get Pro — $1 first month",
  offerTerms: "Then $9/month. New customers only. Cancel anytime.",
  offer1: "Put one song's vocal over the other's backing — 10 cloud separations a month",
  offer2: "Lossless WAV exports, not just MP3",
  offer3: "Files up to 200 MB — four times the free limit",
  offerFree: "The mixer stays free — blend and export MP3s as often as you like.",
  asideCta: "Start mixing now",

  // the free file-size limit (50 MB) and the offer that meets it
  errTooLarge: "That file is {size} — past the free 50 MB limit.",
  limitTitle: "Free blends stop at 50 MB files",
  limitWorkaround: "Trim the file under 50 MB and blend it free.",
  limitFree: "Free",
  limitPaid: "Pro",

  // the signed-in plan badge and Pro's stem separation (the pricing contract's
  // paid channel: 10 cloud separations a month; the Creator Pack's 5 one-time)
  planBadgePro: "Pro · {n} credits left this month",
  planBadgePack: "Creator Pack · {n} credits left",
  sepTitle: "Separate stems — vocals and backing as WAV (1 credit per song)",
  sepFirst: "Separate the first song",
  sepSecond: "Separate the second song",
  sepWorking: "Separating “{name}” in the cloud — this can take a few minutes…",
  sepDone: "Stems from “{name}” are ready:",
  sepVocals: "Vocals (WAV)",
  sepBacking: "Backing (WAV)",
  sepCreditsLeft: "{n} credits left.",
  sepNotConnected: "Stem separation is not connected yet. Your mixes and MP3 exports keep working — try again soon.",
  sepFailed: "The separation did not finish. Your songs and mix are untouched — try again.",
  sepNeedPlan: "Stems run on a Pro plan. Your files and mix are untouched.",
  sepCreditsOut: "Your credits ran out — nothing was charged.",
  creditsOutTitle: "You have used all {n} credits this month",
  creditsOutReset: "Credits reset on the 1st of the month. The Creator Pack adds 5 more that never expire.",
  packButton: "Add the Creator Pack — $15",
  packTerms: "One-time purchase. 5 separations that never expire.",

  // contact form
  formEmail: "Your email",
  formMessage: "Your message",
  formSubmit: "Send message",
  formSending: "Sending…",
  formStored: "Thanks — your message is stored. A reply goes to {email}.",
  formFailed: "That did not go through. Try again in a moment.",
  billingLabel: "Billing period",
  billingMonthly: "Monthly",
  billingYearly: "Yearly",
  planRecommended: "Recommended",
  planFeatureCol: "Feature",
  planSaveYearly: "Saves {usd} a year against paying monthly",
  packNoRenew: "One-time purchase — nothing renews.",

  // account page (no content file; the page's own words)
  accountIntro:
    "Sign in to keep your mixes, your plan and your separation allowances in one place. Without an account the browser mixer on the home page still works — nothing is stored there.",
  accountUnconfigured: "Sign-in is being set up. When it opens, this page shows your plan and what you have used.",
  restoreLabel: "Bought a plan as a guest?",
  restoreHint: "Enter the email you paid with — this browser and any device you sign in with that address get your plan back.",
  restorePlaceholder: "you@example.com",
  restoreAction: "Restore purchase",
  restoreDone: "Purchase restored — your plan is active here.",
  restoreError: "No purchase found for that email. Check the address, or complete a checkout first.",
  restoreSending: "Checking…",
} satisfies Record<string, string>;

export type UiStringKey = keyof typeof primary;
export type UiStrings = Record<UiStringKey, string>;

/** Each secondary language, keyed by its locale code ("es", "pt"). Written
 * for that market, not translated word for word: its examples, units and
 * genres are the ones its visitors know. A key left out shows the primary
 * text, which QA reports on that locale's pages. */
const translations: Record<string, Partial<UiStrings>> = {};

/** The strings of one language, the primary text filling any key it lacks. */
export function uiStringsFor(language: string): UiStrings {
  const code = (language || "").trim().toLowerCase();
  const own = translations[code] ?? translations[code.split("-")[0]] ?? {};
  return { ...primary, ...own } as UiStrings;
}

/** Fill "{name}" slots: formatMessage(t.toolErrorTooLarge, { limit: "50 MB" }). */
export function formatMessage(template: string, values: Record<string, string | number>): string {
  return template.replace(/\{(\w+)\}/g, (slot, name: string) => (name in values ? String(values[name]) : slot));
}

/** A number as this language writes it (1,234.5 or 1.234,5). */
export function formatNumber(value: number, language: string, options?: Intl.NumberFormatOptions): string {
  return new Intl.NumberFormat(language || "en", options).format(value);
}

/** A price in its own currency, as this language writes it (R$ 29,90, 9,99 €). */
export function formatPrice(amount: number, currency: string, language: string): string {
  return new Intl.NumberFormat(language || "en", { style: "currency", currency }).format(amount);
}
