import type { Metadata, Viewport } from "next";
import Script from "next/script";

export const metadata: Metadata = {
  title: "WhatsOrder — Commission-free WhatsApp ordering for cafes and restaurants",
  description:
    "Take orders on WhatsApp with your own menu link, a live order board, customer loyalty and shift cash-up. No commission. Founding offer: AED 2 a day for your first year. Free for 14 days.",
  applicationName: "WhatsOrder",
};

export const viewport: Viewport = {
  themeColor: "#f6f1e9",
  width: "device-width",
  initialScale: 1,
};

const landingFontsHref =
  "https://fonts.googleapis.com/css2?family=Red+Hat+Display:wght@600&family=Red+Hat+Text:wght@400;500&family=Red+Hat+Mono:wght@400;500&family=IBM+Plex+Sans+Arabic:wght@400;500;600&family=Noto+Sans+Malayalam:wght@400;500;600&display=swap";

const landingStyles = String.raw`/* Hallmark · shape: Ledger Proof (draw: manual) · genre: modern-minimal · theme: Furrow (deal 3/3, seed commission-free-whatsapp-ordering-menu-7265·f1586053·2026-11-30·r0) · redesign: full · job: sign up
 * hero: Stage · nav: three-part bar, four real destinations · footer: mast · imagery: the product built, one library stand-in · signature: a WhatsApp chat turning into a kitchen ticket on the notebook grid
 * axes: light/grotesk-sans/warm · posture: committed · contrast: pass · fold: pass · v2.0.0 */
/* Hallmark · pre-emit critique: P4 H4 E4 S5 R4 V4 · weakest: P, the page argues direct orders over delivery apps; led the money section with the owner's own calculator instead of a slogan band */
/* Hallmark · waive 37 · Arabic and Malayalam faces load only for the AR and ML language switch, never together with the Red Hat set in running use */
/* Hallmark · waive 47b · one route between the chat and the ticket inside a single notebook panel, no device frame, the product's own order ticket */
/* Hallmark · waive 84 · the order board and shift slip hold real customer orders and cash; a capture would publish private data, so they are built with sample values */
/* Hallmark · dropped the tracked label "For cafes and small restaurants in the UAE" above the headline · 54 names it · kept as the line under the actions */
/* Hallmark · reworded "Same orders. You keep the margin — and the customer." to "Same orders. You keep the margin and the customer." · 19 names the dash */
/* Hallmark · reworded "15–30%, forever" to "15 to 30%, forever" · 19 names the dash */
/* Hallmark · reworded "browser — no download" to "browser. No download" · 19 names the dash */
/* Hallmark · reworded "Monthly orders you move to direct" to "Monthly sales you move to direct" · the label sat over an AED amount */
/* Hallmark · waive 44c · the hero visual runs from 157 to 817px at 1440 x 900; the text block is centred on it and the linter measures the text alone */
/* Hallmark · waive 79 · the notebook panel fills the hero to 84px above the fold; the gap it reports is under the text column beside the panel */
/* Hallmark · dropped #stage · the reveal script it served is gone; the hero no longer hides content at rest (62) */
/* Hallmark · dismissed kept figures 4 weeks, 1,240, 1,360 · they sit in the second and third switcher panels, present in the markup and shown on their tab */
/* Hallmark · note 58 · the pricing tiers and the FAQ keep every plan line and answer the owner wrote; trimming them is the owner's call, listed in the handoff */
/* Hallmark · dropped "Founding offer · first 50 restaurants" in the receipt head · 63 names the dot · the same offer now reads as the full sentence there */
:root {
  color-scheme: light;
  --space-3xs: 2px; --space-2xs: 4px; --space-xs: 8px; --space-sm: 12px; --space-md: 16px; --space-lg: 24px; --space-xl: 40px; --space-2xl: 64px; --space-3xl: 96px; --space-4xl: 144px;
  --text-xs: 0.8125rem; --text-sm: 0.875rem; --text-md: 1rem; --text-lg: 1.25rem; --text-xl: 1.5625rem; --text-2xl: 1.953rem; --text-3xl: 2.441rem;
  --text-display-s: clamp(2.25rem, 4vw + 0.5rem, 3.75rem); --text-display: clamp(2.75rem, 4.2vw + 0.5rem, 4.75rem);
  --text-section: clamp(2rem, 2.5vw + 1rem, 3.5rem); --text-title: clamp(1.25rem, 0.75vw + 0.875rem, 1.625rem); --text-lead: clamp(1.125rem, 0.35vw + 1rem, 1.375rem);
  --ease-out: cubic-bezier(0.16, 1, 0.3, 1); --dur-micro: 120ms; --dur-short: 220ms;
  --container: 1440px; --gutter: 64px; --gap-columns: 32px; --section-gap-s: 120px; --section-gap: 144px; --section-gap-l: 176px;
  --z-raised: 10; --z-sticky: 200; --z-sticky-nav: 300;
  --color-paper: oklch(96% 0.011 85); --color-paper-2: oklch(99.5% 0.005 85); --color-paper-3: oklch(92% 0.016 85);
  --color-ink: oklch(18% 0.006 60); --color-ink-2: oklch(28% 0.008 60); --color-muted: oklch(44% 0.012 60); --color-rule: oklch(88% 0.013 85);
  --color-on-ink: oklch(96% 0.011 85); --color-on-ink-muted: oklch(80% 0.012 85); --color-ink-rule: oklch(34% 0.008 60);
  --color-accent: oklch(70% 0.19 40); --color-accent-ink: oklch(18% 0.006 60); --color-accent-soft: oklch(91% 0.05 50); --color-focus: oklch(56% 0.19 40); --color-focus-on-ink: oklch(76% 0.17 45);
  --color-green: oklch(48% 0.11 150); --color-green-soft: oklch(92% 0.04 150);
  --color-loss: oklch(50% 0.17 30); --color-loss-on-ink: oklch(78% 0.12 30);
  --color-grid: oklch(90% 0.014 85); --color-grid-strong: oklch(85% 0.018 85); --color-sheet: oklch(99.3% 0.004 85);
  --font-display: "Red Hat Display", "Red Hat Text", ui-sans-serif, sans-serif; --font-body: "Red Hat Text", ui-sans-serif, system-ui, sans-serif;
  --font-outlier: "Red Hat Mono", ui-monospace, monospace;
  --font-ar: "IBM Plex Sans Arabic", ui-sans-serif, system-ui, sans-serif; --font-ml: "Noto Sans Malayalam", ui-sans-serif, system-ui, sans-serif;
  --radius-card: 10px; --radius-entry: 14px; --radius-pill: 6px; --rule-hair: 1px;
  --shadow-card: 0 1px 2px oklch(18% 0.006 60 / 0.08), 0 14px 28px -16px oklch(18% 0.006 60 / 0.28);
  --shadow-lift: 0 1px 1px oklch(18% 0.006 60 / 0.1), 0 2px 4px -1px oklch(18% 0.006 60 / 0.1), 0 24px 44px -20px oklch(18% 0.006 60 / 0.42);
  --tracking-display: -0.035em; --display-weight: 600;
  --nav-h: 72px;
}
*, *::before, *::after { box-sizing: border-box; }
html, body { overflow-x: clip; }
html { scroll-padding-top: calc(var(--nav-h) + var(--space-lg)); }
body { margin: 0; background: var(--color-paper); color: var(--color-ink); font-family: var(--font-body); font-size: var(--text-md); line-height: 1.55; -webkit-font-smoothing: antialiased; }
::selection { background: var(--color-accent-soft); color: var(--color-ink); }
:focus-visible { outline: 2px solid var(--color-focus); outline-offset: 2px; }
a { color: inherit; text-decoration-thickness: 1px; text-underline-offset: 0.16em; }
h1, h2, h3 { margin: 0; font-family: var(--font-display); font-weight: var(--display-weight); font-synthesis: none; letter-spacing: var(--tracking-display); line-height: 1.05; overflow-wrap: break-word; min-width: 0; text-wrap: balance; }
h1 { max-width: 14ch; font-size: var(--text-display); line-height: 1.0; }
h2 { max-width: 24ch; font-size: var(--text-section); }
h3 { max-width: 40ch; font-size: var(--text-title); line-height: 1.2; letter-spacing: -0.02em; }
p { margin: 0; text-wrap: pretty; }
ul, ol { margin: 0; padding: 0; list-style: none; }
img { max-width: 100%; height: auto; display: block; }
svg { display: block; }
button, input { font: inherit; }
.container { width: 100%; max-width: var(--container); margin-inline: auto; padding-inline: var(--gutter); }
.num { font-family: var(--font-outlier); font-variant-numeric: tabular-nums; }
.lead { font-size: var(--text-lead); line-height: 1.45; color: var(--color-muted); max-width: 46ch; }
.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }

/* ---------- keys (moulded, 6px) ---------- */
.btn { display: inline-flex; align-items: center; justify-content: center; gap: var(--space-xs); min-height: 48px; padding: 0 var(--space-lg); border: var(--rule-hair) solid var(--color-grid-strong); border-radius: var(--radius-pill); background: var(--color-paper-2); color: var(--color-ink); font-weight: 500; text-decoration: none; white-space: nowrap; cursor: pointer; box-shadow: inset 0 1px 0 var(--color-sheet), 0 1px 1px var(--color-rule); transition: background-color var(--dur-micro) var(--ease-out), border-color var(--dur-micro) var(--ease-out), transform var(--dur-micro) var(--ease-out); }
.btn:hover { border-color: var(--color-ink); }
.btn:active { transform: translateY(1px); }
.btn:focus-visible { outline: 2px solid var(--color-focus); outline-offset: 2px; }
.btn--primary { background: var(--color-accent); color: var(--color-accent-ink); border-color: color-mix(in oklab, var(--color-accent) 78%, var(--color-ink)); box-shadow: inset 0 1px 0 color-mix(in oklab, var(--color-sheet) 32%, transparent), inset 0 -1px 0 color-mix(in oklab, var(--color-ink) 10%, transparent); }
.btn--primary:hover { background: color-mix(in oklab, var(--color-accent) 90%, var(--color-ink)); border-color: var(--color-ink); }
.btn--ink { background: var(--color-ink); color: var(--color-on-ink); border-color: var(--color-ink); box-shadow: none; }
.btn--ink:hover { background: var(--color-ink-2); }
.btn .wa { width: 18px; height: 18px; color: var(--color-green); flex: 0 0 auto; }

/* ---------- nav ---------- */
.site-head { position: sticky; top: 0; z-index: var(--z-sticky-nav); background: color-mix(in oklab, var(--color-paper) 94%, transparent); backdrop-filter: blur(10px); border-bottom: var(--rule-hair) solid var(--color-ink); }
.nav { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: var(--space-lg); min-height: var(--nav-h); }
.brand { display: inline-flex; align-items: center; gap: var(--space-xs); font-family: var(--font-display); font-weight: 600; font-size: var(--text-lg); letter-spacing: -0.02em; text-decoration: none; white-space: nowrap; }
.brand img { width: 32px; height: 32px; }
.nav-links { display: flex; justify-content: center; gap: var(--space-lg); font-size: var(--text-sm); font-weight: 500; }
.nav-links a { text-decoration: none; color: var(--color-ink-2); white-space: nowrap; padding-block: var(--space-xs); border-bottom: 2px solid transparent; }
.nav-links a:hover { border-bottom-color: var(--color-accent); color: var(--color-ink); }
.nav-cta { display: flex; align-items: center; gap: var(--space-sm); }
.lang-switch { display: inline-flex; gap: var(--space-3xs); padding: var(--space-3xs); border: var(--rule-hair) solid var(--color-grid-strong); border-radius: var(--radius-pill); background: var(--color-paper-2); }
.lang-switch button { min-height: 36px; padding: 0 var(--space-sm); border: 0; border-radius: 4px; background: transparent; color: var(--color-muted); font-size: var(--text-sm); font-weight: 500; cursor: pointer; white-space: nowrap; }
.lang-switch button:hover { color: var(--color-ink); }
.lang-switch button.on { background: var(--color-ink); color: var(--color-on-ink); }
@media (max-width: 75rem) { .nav-links { gap: var(--space-md); } .nav-cta .btn:not(.btn--primary) { display: none; } }
@media (max-width: 64rem) { .nav-links { display: none; } .nav { grid-template-columns: 1fr auto; } }
@media (max-width: 40rem) { .nav-cta .btn--primary { display: none; } }

/* ---------- hero (Stage) ---------- */
.hero { min-height: calc(100svh - var(--nav-h)); display: grid; align-items: center; padding-block: var(--space-xl); }
.hero-grid { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: var(--space-2xl); align-items: center; }
.hero-copy { display: grid; gap: var(--space-lg); justify-items: start; }
.hero-copy .lead { max-width: 40ch; }
.hero-cta { display: flex; flex-wrap: wrap; gap: var(--space-sm); margin-top: var(--space-xs); }
.hero-terms { display: grid; gap: var(--space-2xs); font-size: var(--text-sm); color: var(--color-muted); }

/* the notebook panel: chat in, ticket out */
.board { margin: 0; position: relative; border-radius: var(--radius-card); border: var(--rule-hair) solid var(--color-grid-strong); background: linear-gradient(var(--color-grid) 1px, transparent 1px) 0 0 / 8px 8px, linear-gradient(90deg, var(--color-grid) 1px, transparent 1px) 0 0 / 8px 8px, var(--color-paper-2); padding: var(--space-xl); display: grid; grid-template-columns: minmax(0, 1fr) 56px minmax(0, 1fr); align-items: center; gap: var(--space-md); min-height: min(660px, calc(100svh - var(--nav-h) - 2 * var(--space-xl))); }
.board figcaption { position: absolute; inset-inline-start: var(--space-xl); bottom: var(--space-md); font-size: var(--text-sm); color: var(--color-muted); }
.chat { border-radius: var(--radius-entry); background: var(--color-paper-3); box-shadow: 0 0 0 1px var(--color-ink), var(--shadow-card); overflow: hidden; }
.chat-head { display: flex; align-items: center; gap: var(--space-xs); padding: var(--space-sm) var(--space-md); background: var(--color-ink); color: var(--color-on-ink); font-size: var(--text-sm); font-weight: 500; }
.chat-head .ava { width: 24px; height: 24px; border-radius: 50%; display: grid; place-items: center; background: var(--color-green); color: var(--color-on-ink); font-size: var(--text-xs); font-weight: 600; }
.chat-body { display: grid; gap: var(--space-xs); padding: var(--space-md); }
.bubble { max-width: 88%; padding: var(--space-xs) var(--space-sm); border-radius: var(--radius-card); font-size: var(--text-sm); line-height: 1.4; background: var(--color-sheet); box-shadow: 0 1px 0 var(--color-grid-strong); justify-self: start; border-start-start-radius: 2px; }
.bubble.out { justify-self: end; background: var(--color-green-soft); border-start-start-radius: var(--radius-card); border-start-end-radius: 2px; }
.bubble time { display: block; margin-top: var(--space-3xs); text-align: end; font-family: var(--font-outlier); font-size: var(--text-xs); color: var(--color-muted); }
.route { width: 56px; height: 56px; border-radius: 50%; background: var(--color-ink); color: var(--color-on-ink); display: grid; place-items: center; }
.route svg { width: 24px; height: 24px; }
[dir=rtl] .route svg { transform: scaleX(-1); }
.ticket { border-radius: var(--radius-entry); background: var(--color-paper-2); box-shadow: 0 0 0 1px var(--color-ink), var(--shadow-lift); overflow: hidden; }
.ticket-head { display: flex; justify-content: space-between; align-items: baseline; gap: var(--space-sm); padding: var(--space-sm) var(--space-md); background: var(--color-ink); color: var(--color-on-ink); font-size: var(--text-sm); font-weight: 500; }
.ticket-head .num { color: var(--color-on-ink-muted); }
.ticket-no { padding: var(--space-md) var(--space-md) var(--space-xs); font-family: var(--font-display); font-weight: 600; font-size: 2.75rem; line-height: 1; letter-spacing: -0.03em; font-variant-numeric: tabular-nums; }
.ticket-rows { padding: 0 var(--space-md); }
.ticket-rows > div { display: flex; justify-content: space-between; gap: var(--space-sm); padding: var(--space-xs) 0; border-top: var(--rule-hair) solid var(--color-rule); font-size: var(--text-sm); }
.ticket-rows .num { font-size: var(--text-sm); }
.ticket-rows .qty { color: var(--color-muted); }
.ticket-meta { display: grid; gap: var(--space-2xs); padding: var(--space-xs) var(--space-md); border-top: var(--rule-hair) solid var(--color-rule); font-size: var(--text-sm); color: var(--color-muted); }
.ticket-meta div { display: flex; gap: var(--space-xs); align-items: center; }
.ticket-meta svg { width: 14px; height: 14px; flex: 0 0 auto; color: var(--color-ink); }
.ticket-total { display: flex; justify-content: space-between; margin: 0 var(--space-md); padding: var(--space-sm) 0; border-top: 2px solid var(--color-ink); font-weight: 500; }
.ticket-foot { display: flex; justify-content: flex-end; padding: 0 var(--space-md) var(--space-md); }
.chip { display: inline-flex; align-items: center; gap: var(--space-2xs); min-height: 28px; padding: 0 var(--space-xs); border-radius: 4px; font-size: var(--text-sm); font-weight: 500; white-space: nowrap; }
.chip--ok { background: var(--color-green-soft); color: var(--color-green); }
.chip--ok svg { width: 14px; height: 14px; }

/* ---------- figures ---------- */
.figures-sec { border-top: var(--rule-hair) solid var(--color-ink); border-bottom: var(--rule-hair) solid var(--color-ink); background: var(--color-paper-2); }
.facts { margin: 0; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); }
.facts > div { padding: var(--space-xl) var(--space-lg) var(--space-xl) 0; }
.facts > div + div { padding-inline-start: var(--space-lg); border-inline-start: var(--rule-hair) solid var(--color-rule); }
.facts dt { font-family: var(--font-display); font-weight: 600; font-size: var(--text-display-s); line-height: 1; letter-spacing: -0.03em; }
.facts dd { margin: var(--space-xs) 0 0; color: var(--color-muted); max-width: 24ch; }

/* ---------- the place (proof) ---------- */
.place-sec { padding-block: var(--section-gap); }
.split { display: grid; grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); gap: var(--space-2xl); align-items: center; }
.photo { margin: 0; position: relative; aspect-ratio: 4 / 3; border-radius: var(--radius-card); overflow: hidden; background: var(--color-paper-3); }
.photo img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; filter: contrast(1.08) saturate(0.94); }
.place-copy { display: grid; gap: var(--space-lg); justify-items: start; }
.place-copy p { color: var(--color-muted); max-width: 44ch; font-size: var(--text-lead); line-height: 1.45; }
.live-row { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-md); }
.live { font-size: var(--text-sm); font-weight: 500; color: var(--color-green); }

/* ---------- money (ink band) ---------- */
.money { background: var(--color-ink); color: var(--color-on-ink); padding-block: var(--section-gap-s); }
.money :focus-visible { outline-color: var(--color-focus-on-ink); }
.money .lead { color: var(--color-on-ink-muted); }
.money-grid { display: grid; grid-template-columns: minmax(0, 6fr) minmax(0, 6fr); gap: var(--space-2xl); align-items: start; }
.money-head { display: grid; gap: var(--space-lg); }
.calc-control { margin-top: var(--space-xl); display: grid; gap: var(--space-sm); }
.calc-control label { font-size: var(--text-md); font-weight: 500; color: var(--color-on-ink-muted); }
.bignum { font-family: var(--font-display); font-weight: 600; font-size: var(--text-display-s); line-height: 1; letter-spacing: -0.03em; font-variant-numeric: tabular-nums; }
.bignum small { font-family: var(--font-body); font-size: var(--text-md); font-weight: 400; letter-spacing: 0; color: var(--color-on-ink-muted); }
input[type=range] { width: 100%; height: 44px; margin: 0; background: transparent; -webkit-appearance: none; appearance: none; cursor: pointer; }
input[type=range]::-webkit-slider-runnable-track { height: 6px; border-radius: 3px; background: var(--color-ink-rule); }
input[type=range]::-moz-range-track { height: 6px; border-radius: 3px; background: var(--color-ink-rule); }
input[type=range]::-webkit-slider-thumb { -webkit-appearance: none; width: 28px; height: 28px; margin-top: -11px; border-radius: var(--radius-pill); background: var(--color-accent); border: 2px solid var(--color-on-ink); }
input[type=range]::-moz-range-thumb { width: 24px; height: 24px; border-radius: var(--radius-pill); background: var(--color-accent); border: 2px solid var(--color-on-ink); }
input[type=range]:focus-visible { outline: 2px solid var(--color-focus-on-ink); outline-offset: 4px; }
.rng-scale { display: flex; justify-content: space-between; font-size: var(--text-sm); color: var(--color-on-ink-muted); }
.calc-notes { display: grid; gap: var(--space-2xs); margin-top: var(--space-md); font-size: var(--text-sm); color: var(--color-on-ink-muted); max-width: 52ch; }
.sheet { position: relative; background: var(--color-sheet); color: var(--color-ink); border-radius: 3px; padding: var(--space-xl); box-shadow: var(--shadow-lift); }
.brk { display: flex; justify-content: space-between; align-items: baseline; gap: var(--space-md); padding: var(--space-md) 0; border-bottom: var(--rule-hair) solid var(--color-rule); }
.brk:first-child { border-top: var(--rule-hair) solid var(--color-ink); }
.brk .k { color: var(--color-muted); max-width: 30ch; }
.brk .v { font-family: var(--font-outlier); font-variant-numeric: tabular-nums; font-size: var(--text-lg); white-space: nowrap; }
.brk.bad .v { color: var(--color-loss); }
.keep { margin-top: var(--space-lg); padding: var(--space-lg); border-radius: var(--radius-card); background: var(--color-accent); color: var(--color-accent-ink); display: grid; gap: var(--space-2xs); }
.keep .k { font-weight: 500; }
.keep .v { font-family: var(--font-display); font-weight: 600; font-size: var(--text-display-s); line-height: 1; letter-spacing: -0.03em; font-variant-numeric: tabular-nums; }
.keep .yr { font-family: var(--font-outlier); font-size: var(--text-sm); }

/* ---------- steps ---------- */
.how { padding-block: var(--section-gap-l) var(--section-gap); }
.sec-head { display: grid; grid-template-columns: minmax(0, 6fr) minmax(0, 5fr); gap: var(--space-2xl); align-items: end; margin-bottom: var(--space-2xl); }
.sec-head .lead { justify-self: end; }
.steps { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--gap-columns); counter-reset: step; }
.steps li { counter-increment: step; border-top: var(--rule-hair) solid var(--color-ink); padding-top: var(--space-lg); display: grid; gap: var(--space-sm); align-content: start; }
.steps li::before { content: counter(step); font-family: var(--font-display); font-weight: 600; font-size: 5.5rem; line-height: 0.9; letter-spacing: -0.04em; color: var(--color-ink); }
.steps p { color: var(--color-muted); max-width: 38ch; }

/* ---------- features (switcher) ---------- */
.feat-sec { background: var(--color-paper-3); padding-block: var(--section-gap-s); border-top: var(--rule-hair) solid var(--color-grid-strong); }
.seg { display: inline-flex; flex-wrap: wrap; gap: var(--space-3xs); padding: var(--space-2xs); margin-bottom: var(--space-xl); border-radius: var(--radius-pill); border: var(--rule-hair) solid var(--color-grid-strong); background: var(--color-paper-2); }
.seg button { min-height: 44px; padding: 0 var(--space-lg); border: 0; border-radius: 4px; background: transparent; color: var(--color-muted); font-weight: 500; cursor: pointer; white-space: nowrap; }
.seg button:hover { color: var(--color-ink); }
.seg button[aria-selected=true] { background: var(--color-accent); color: var(--color-accent-ink); }
.switch:not(.ready) .seg { display: none; }
.switch.ready .panel:not(.on) { display: none; }
.switch.ready .panel-title { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.panel { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: var(--space-2xl); align-items: start; }
.panel + .panel { margin-top: var(--space-2xl); }
.switch.ready .panel + .panel { margin-top: 0; }
.panel-list { display: grid; gap: var(--space-md); align-content: start; }
.ruled { border-top: var(--rule-hair) solid var(--color-ink); }
.ruled li { position: relative; padding: var(--space-sm) 0 var(--space-sm) var(--space-xl); border-bottom: var(--rule-hair) solid var(--color-rule); }
.ruled li::before { content: ""; position: absolute; inset-inline-start: var(--space-2xs); top: 1.15em; width: 12px; height: 7px; border-inline-start: 2px solid var(--color-green); border-bottom: 2px solid var(--color-green); transform: rotate(-45deg); }
[dir=rtl] .ruled li { padding: var(--space-sm) var(--space-xl) var(--space-sm) 0; }
[dir=rtl] .ruled li::before { transform: rotate(45deg); }
.ruled li.is-soon { color: var(--color-muted); }
.ruled li.is-soon::before { border-color: var(--color-muted); }
.panel-visual { display: grid; gap: var(--gap-columns); grid-template-columns: repeat(2, minmax(0, 1fr)); }
.panel-visual.one { grid-template-columns: minmax(0, 1fr); }
.shot { margin: 0; display: grid; gap: var(--space-md); align-content: start; }
.shot-ui { border-radius: var(--radius-card); border: var(--rule-hair) solid var(--color-grid-strong); background: linear-gradient(var(--color-grid) 1px, transparent 1px) 0 0 / 8px 8px, linear-gradient(90deg, var(--color-grid) 1px, transparent 1px) 0 0 / 8px 8px, var(--color-paper-2); padding: var(--space-lg); min-height: 300px; display: grid; align-content: center; gap: var(--space-sm); }
.shot figcaption { display: grid; gap: var(--space-2xs); }
.shot figcaption p { color: var(--color-muted); max-width: 44ch; }
.msg { border-radius: var(--radius-card); background: var(--color-sheet); box-shadow: 0 0 0 1px var(--color-grid-strong); padding: var(--space-sm) var(--space-md); font-size: var(--text-sm); line-height: 1.5; max-width: 92%; }
.msg.out { justify-self: end; background: var(--color-green-soft); box-shadow: none; }
.msg b { font-weight: 500; }
.msg .stars { color: var(--color-ink); letter-spacing: 0.1em; }
.msg-head { display: block; font-weight: 500; color: var(--color-green); margin-bottom: var(--space-2xs); }
.tally { justify-self: start; }
/* order board */
.cols { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--space-sm); }
.col-h { margin: 0 0 var(--space-xs); font-size: var(--text-sm); font-weight: 500; color: var(--color-muted); display: flex; justify-content: space-between; }
.mini { border-radius: var(--radius-card); background: var(--color-sheet); box-shadow: 0 0 0 1px var(--color-ink); padding: var(--space-sm); font-size: var(--text-sm); display: grid; gap: var(--space-3xs); }
.mini + .mini { margin-top: var(--space-xs); }
.mini b { font-weight: 500; display: flex; justify-content: space-between; }
.mini span { color: var(--color-muted); }
.mini.is-new { box-shadow: 0 0 0 2px var(--color-accent); }
/* cash slip */
.slip { border-radius: var(--radius-card); background: var(--color-sheet); box-shadow: 0 0 0 1px var(--color-ink), var(--shadow-card); padding: var(--space-md) var(--space-lg); font-size: var(--text-sm); }
.slip > div { display: flex; justify-content: space-between; gap: var(--space-md); padding: var(--space-xs) 0; border-bottom: var(--rule-hair) solid var(--color-rule); }
.slip .lab { color: var(--color-muted); }
.slip .out .num { color: var(--color-loss); }
.slip .result { border-bottom: 0; border-top: 2px solid var(--color-ink); margin-top: var(--space-xs); padding-top: var(--space-sm); align-items: center; }
.slip .result .lab { color: var(--color-ink); font-weight: 500; }

/* ---------- compare (ruled table on the sheet) ---------- */
.compare-sec { padding-block: var(--section-gap); }
.compare { width: 100%; border-collapse: collapse; background: var(--color-sheet); border-radius: var(--radius-card); box-shadow: 0 0 0 1px var(--color-ink); overflow: hidden; }
.compare th, .compare td { padding: var(--space-md) var(--space-lg); text-align: start; border-bottom: var(--rule-hair) solid var(--color-rule); vertical-align: middle; }
.compare thead th { font-size: var(--text-sm); font-weight: 500; color: var(--color-muted); background: var(--color-paper-3); border-bottom: var(--rule-hair) solid var(--color-ink); }
.compare thead th.wo { background: var(--color-ink); color: var(--color-on-ink); }
.compare tbody th { font-weight: 500; width: 40%; }
.compare td { color: var(--color-muted); width: 30%; }
.compare td.wo { color: var(--color-ink); font-weight: 500; background: var(--color-green-soft); }
.compare tr:last-child > * { border-bottom: 0; }
.compare .col-lbl { display: none; }
.compare td span { display: inline-flex; align-items: center; gap: var(--space-xs); }
.compare svg { width: 16px; height: 16px; flex: 0 0 auto; }
.compare td.mkt svg { color: var(--color-loss); }
.compare td.wo svg { color: var(--color-green); }

/* ---------- pricing ---------- */
.pricing { background: var(--color-paper-2); border-top: var(--rule-hair) solid var(--color-ink); padding-block: var(--section-gap-s) var(--section-gap); }
.offer { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: var(--space-2xl); align-items: start; margin-bottom: var(--space-2xl); }
.receipt { position: relative; background: var(--color-sheet); border-radius: 3px; padding: var(--space-xl); box-shadow: 0 0 0 1px var(--color-grid-strong), var(--shadow-lift); }
.rc-head { display: grid; gap: var(--space-2xs); padding-bottom: var(--space-md); }
.rc-head b { font-family: var(--font-display); font-weight: 600; font-size: var(--text-xl); letter-spacing: -0.02em; }
.rc-head span { font-size: var(--text-sm); color: var(--color-muted); }
.rc-row { display: flex; justify-content: space-between; gap: var(--space-md); padding: var(--space-xs) 0; border-bottom: var(--rule-hair) solid var(--color-rule); }
.rc-row:first-of-type { border-top: var(--rule-hair) solid var(--color-ink); }
.rc-row span:last-child { font-family: var(--font-outlier); font-variant-numeric: tabular-nums; }
.rc-total { display: flex; justify-content: space-between; align-items: baseline; margin-top: var(--space-sm); padding-top: var(--space-sm); border-top: 2px solid var(--color-ink); font-weight: 500; }
.rc-total span:last-child { font-family: var(--font-display); font-weight: 600; font-size: var(--text-display-s); line-height: 1; letter-spacing: -0.03em; }
.price-side { display: grid; gap: var(--space-lg); }
.incl { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: var(--gap-columns); border-top: var(--rule-hair) solid var(--color-ink); }
.incl li { position: relative; padding: var(--space-sm) 0 var(--space-sm) var(--space-xl); border-bottom: var(--rule-hair) solid var(--color-rule); }
.incl li::before { content: ""; position: absolute; inset-inline-start: var(--space-2xs); top: 1.15em; width: 12px; height: 7px; border-inline-start: 2px solid var(--color-green); border-bottom: 2px solid var(--color-green); transform: rotate(-45deg); }
[dir=rtl] .incl li { padding: var(--space-sm) var(--space-xl) var(--space-sm) 0; }
[dir=rtl] .incl li::before { transform: rotate(45deg); }
.price-cta { display: flex; flex-wrap: wrap; gap: var(--space-sm); }
.tiers { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--gap-columns); align-items: stretch; }
.tier { position: relative; display: flex; flex-direction: column; gap: var(--space-sm); padding: var(--space-xl); border-radius: var(--radius-card); background: var(--color-paper); box-shadow: 0 0 0 1px var(--color-grid-strong); }
.tier.featured { background: var(--color-sheet); box-shadow: 0 0 0 2px var(--color-ink), var(--shadow-card); }
.tier-badge { position: absolute; top: calc(var(--space-sm) * -1); inset-inline-start: var(--space-xl); padding: var(--space-3xs) var(--space-xs); border-radius: 4px; background: var(--color-ink); color: var(--color-on-ink); font-size: var(--text-sm); font-weight: 500; }
.tier-for { color: var(--color-muted); }
.tier-price { margin-top: var(--space-xs); font-family: var(--font-display); font-weight: 600; font-size: var(--text-3xl); line-height: 1; letter-spacing: -0.03em; }
.tier-price small, .tier-from { font-family: var(--font-body); font-size: var(--text-md); font-weight: 400; letter-spacing: 0; color: var(--color-muted); }
.tier-sub { font-size: var(--text-sm); color: var(--color-muted); }
.tier-sub.offer-line { color: var(--color-ink); font-weight: 500; }
.tier .ruled { margin-block: var(--space-sm) var(--space-lg); }
.tier .btn { margin-top: auto; }
.tiers-note { margin-top: var(--space-lg); font-size: var(--text-sm); color: var(--color-muted); }

/* ---------- faq (rows) ---------- */
.faq-sec { padding-block: var(--section-gap-l); }
.faq-wrap { display: grid; grid-template-columns: minmax(0, 4fr) minmax(0, 8fr); gap: var(--space-2xl); align-items: start; }
.faq-head { position: sticky; top: calc(var(--nav-h) + var(--space-xl)); display: grid; gap: var(--space-lg); }
.faq-list { border-top: var(--rule-hair) solid var(--color-ink); }
details { border-bottom: var(--rule-hair) solid var(--color-rule); }
summary { list-style: none; cursor: pointer; display: flex; justify-content: space-between; align-items: center; gap: var(--space-md); min-height: 64px; padding: var(--space-md) 0; font-family: var(--font-display); font-weight: 600; font-size: var(--text-lg); letter-spacing: -0.015em; }
summary::-webkit-details-marker { display: none; }
summary:hover { color: var(--color-ink-2); }
.chev { flex: 0 0 auto; width: 32px; height: 32px; border-radius: var(--radius-pill); border: var(--rule-hair) solid var(--color-grid-strong); display: grid; place-items: center; }
.chev svg { width: 14px; height: 14px; transition: transform var(--dur-short) var(--ease-out); }
details[open] .chev { background: var(--color-accent); border-color: var(--color-accent); }
details[open] .chev svg { transform: rotate(45deg); }
details p { padding-bottom: var(--space-lg); color: var(--color-muted); max-width: 62ch; }

/* ---------- close (tangerine field) ---------- */
.close { background: var(--color-accent); color: var(--color-accent-ink); padding-block: var(--section-gap-s); border-top: var(--rule-hair) solid var(--color-ink); }
.close :focus-visible { outline-color: var(--color-ink); }
.close-grid { display: grid; grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); gap: var(--space-2xl); align-items: end; }
.close h2 { font-size: var(--text-display); max-width: 14ch; line-height: 1.0; }
.close-side { display: grid; gap: var(--space-lg); justify-items: start; }
.close-side p { font-size: var(--text-lead); line-height: 1.45; max-width: 36ch; }
.close .btn:not(.btn--ink) { border-color: var(--color-ink); }
.cta-row { display: flex; flex-wrap: wrap; gap: var(--space-sm); }
.cta-mail a { font-weight: 500; }

/* ---------- footer (mast) ---------- */
.site-foot { background: var(--color-ink); color: var(--color-on-ink-muted); padding-block: var(--space-3xl) var(--space-xl); }
.site-foot :focus-visible { outline-color: var(--color-focus-on-ink); }
.foot-mast { display: flex; align-items: center; gap: var(--space-md); color: var(--color-on-ink); font-family: var(--font-display); font-weight: 600; font-size: clamp(2.5rem, 6vw, 5.5rem); line-height: 1; letter-spacing: -0.04em; }
.foot-mast img { width: clamp(40px, 5vw, 72px); height: auto; }
.foot-grid { margin-top: var(--space-xl); padding-top: var(--space-lg); border-top: var(--rule-hair) solid var(--color-ink-rule); display: flex; flex-wrap: wrap; justify-content: space-between; gap: var(--space-lg); }
.foot-tag { max-width: 44ch; }
.foot-links { display: flex; flex-wrap: wrap; gap: var(--space-xs) var(--space-lg); }
.foot-links a { color: var(--color-on-ink); text-decoration: none; white-space: nowrap; }
.foot-links a:hover { text-decoration: underline; }
.foot-bottom { margin-top: var(--space-xl); display: flex; flex-wrap: wrap; justify-content: space-between; gap: var(--space-sm) var(--space-lg); font-size: var(--text-sm); }
.foot-bottom a { color: var(--color-on-ink); }

/* ---------- sticky mobile bar ---------- */
.mobile-cta { display: none; }
@media (max-width: 54rem) {
  .mobile-cta { position: fixed; inset-inline: 0; bottom: 0; z-index: var(--z-sticky); display: flex; gap: var(--space-xs); padding: var(--space-sm) var(--space-md) calc(var(--space-sm) + env(safe-area-inset-bottom)); background: color-mix(in oklab, var(--color-paper) 96%, transparent); border-top: var(--rule-hair) solid var(--color-ink); transform: translateY(110%); transition: transform var(--dur-short) var(--ease-out); }
  .mobile-cta.show { transform: none; }
  .mobile-cta .btn { flex: 1; }
  .site-foot { padding-bottom: calc(var(--space-xl) + 80px); }
}

/* ---------- languages ---------- */
body.lang-ar { --font-body: var(--font-ar); --font-display: var(--font-ar); --font-outlier: var(--font-ar); }
body.lang-ml { --font-body: var(--font-ml); --font-display: var(--font-ml); }
body.lang-ar, body.lang-ml { --tracking-display: 0; }
body.lang-ar h1, body.lang-ar h2 { line-height: 1.25; }
body.lang-ml h1 { font-size: clamp(2.25rem, 3.4vw + 0.5rem, 3.75rem); line-height: 1.3; }
body.lang-ml h2 { font-size: clamp(1.75rem, 2vw + 1rem, 2.75rem); line-height: 1.3; }
body.lang-ml h3, body.lang-ml summary { line-height: 1.4; }
[dir=rtl] [data-no-i18n] { direction: ltr; }

/* ---------- responsive ---------- */
@media (max-width: 60rem) {
  :root { --gutter: 24px; --section-gap-s: 80px; --section-gap: 96px; --section-gap-l: 120px; }
  .hero { min-height: 0; padding-block: var(--space-xl) var(--space-2xl); }
  .hero-grid, .split, .money-grid, .sec-head, .panel, .offer, .faq-wrap, .close-grid { grid-template-columns: minmax(0, 1fr); gap: var(--space-xl); }
  .sec-head .lead { justify-self: start; }
  .facts { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .facts > div:nth-child(3) { padding-inline-start: 0; border-inline-start: 0; }
  .facts > div:nth-child(n+3) { border-top: var(--rule-hair) solid var(--color-rule); }
  .steps, .tiers { grid-template-columns: minmax(0, 1fr); gap: var(--space-xl); }
  .faq-head { position: static; }
}
@media (max-width: 40rem) {
  :root { --gutter: 16px; --section-gap-s: 56px; --section-gap: 72px; --section-gap-l: 96px; --gap-columns: 16px; }
  .board { grid-template-columns: minmax(0, 1fr); padding: var(--space-md) var(--space-md) var(--space-2xl); min-height: 0; }
  .board figcaption { inset-inline-start: var(--space-md); }
  .route { justify-self: center; transform: rotate(90deg); }
  [dir=rtl] .route { transform: rotate(90deg); }
  .hero-cta .btn { flex: 1 1 100%; }
  .panel-visual, .incl, .cols { grid-template-columns: minmax(0, 1fr); }
  .seg { display: grid; grid-template-columns: minmax(0, 1fr); width: 100%; }
  .compare thead { display: none; }
  .compare, .compare tbody, .compare tr, .compare th, .compare td { display: block; width: 100%; }
  .compare tbody th, .compare td { width: 100%; }
  .compare tbody th { background: var(--color-paper-3); border-bottom: 0; }
  .compare td { border-bottom: 0; padding-block: var(--space-xs); }
  .compare tr { border-bottom: var(--rule-hair) solid var(--color-rule); }
  .compare .col-lbl { display: block; font-size: var(--text-sm); color: var(--color-muted); font-weight: 400; }
  .facts dt { font-size: var(--text-3xl); }
  .receipt, .sheet, .tier { padding: var(--space-lg); }
}
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { transition-duration: 0.01ms !important; scroll-behavior: auto !important; } }
`;

const landingMarkup = String.raw`<header class="site-head">
  <div class="container nav">
    <a class="brand" href="#top" aria-label="WhatsOrder home">
      <img src="/icons/whatsorder-mark.png" alt="" width="32" height="32">
      WhatsOrder
    </a>
    <nav class="nav-links" aria-label="Primary">
      <a href="#how">How it works</a>
      <a href="#features">Features</a>
      <a href="#pricing">Pricing</a>
      <a href="#faq">FAQ</a>
    </nav>
    <div class="nav-cta">
      <div class="lang-switch" role="group" aria-label="Language">
        <button type="button" data-lang="en" class="on">EN</button>
        <button type="button" data-lang="ar" lang="ar">عربي</button>
        <button type="button" data-lang="ml" lang="ml">മലയാളം</button>
      </div>
      <a class="btn" href="/r/chaixpress">Live demo</a>
      <a class="btn btn--primary" href="/try?src=home">Start free trial</a>
    </div>
  </div>
</header>

<main id="top">

<section class="hero">
  <div class="container hero-grid">
    <div class="hero-copy">
      <h1><span>Take orders on WhatsApp.</span> <span>Keep every dirham.</span></h1>
      <p class="lead">WhatsOrder gives your cafe its own menu link, turns each chat into a clean order ticket, and remembers every customer. No commission, ever.</p>
      <div class="hero-cta">
        <a class="btn btn--primary" href="/try?src=home">Start 14-day free trial</a>
        <a class="btn" href="/r/chaixpress">Order from the live demo</a>
      </div>
      <div class="hero-terms">
        <p>Build your menu from a photo in about 2 minutes. No card needed.</p>
        <p>For cafes and small restaurants in the UAE</p>
      </div>
    </div>

    <figure class="board">
      <div class="chat" data-no-i18n>
        <div class="chat-head"><span class="ava" aria-hidden="true">A</span><span>Customer on WhatsApp</span></div>
        <div class="chat-body">
          <p class="bubble">2 karak chai &amp; one zinger burger pls</p>
          <p class="bubble out">Anything else?</p>
          <p class="bubble">ya add a lime juice. deliver to rawdha 3 near the masjid</p>
          <p class="bubble">cash on delivery<time>8:41 PM</time></p>
        </div>
      </div>
      <div class="route" aria-hidden="true">
        <svg viewBox="0 0 24 24" fill="none"><path d="M4 12h15m0 0-6-6m6 6-6 6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </div>
      <div class="ticket" data-no-i18n>
        <div class="ticket-head"><span>New order</span><span class="num">8:41 PM</span></div>
        <div class="ticket-no">#1043</div>
        <div class="ticket-rows">
          <div><span>Karak Tea <span class="qty">×2</span></span><span class="num">AED&nbsp;4</span></div>
          <div><span>Zinger Burger <span class="qty">×1</span></span><span class="num">AED&nbsp;15</span></div>
          <div><span>Fresh Lime Juice <span class="qty">×1</span></span><span class="num">AED&nbsp;8</span></div>
        </div>
        <div class="ticket-meta">
          <div><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 21s7-6.4 7-11a7 7 0 1 0-14 0c0 4.6 7 11 7 11Z" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="10" r="2.4" stroke="currentColor" stroke-width="2"/></svg>Rawdha 3, near the masjid</div>
          <div><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="6" width="18" height="12" rx="2" stroke="currentColor" stroke-width="2"/><path d="M3 10h18" stroke="currentColor" stroke-width="2"/></svg>Cash on delivery</div>
        </div>
        <div class="ticket-total"><span>Total</span><span class="num">AED&nbsp;27</span></div>
        <div class="ticket-foot"><span class="chip chip--ok"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m5 13 4 4L19 7" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>Ready to make</span></div>
      </div>
      <figcaption>The same order, before and after WhatsOrder.</figcaption>
    </figure>
  </div>
</section>

<section class="figures-sec" aria-label="WhatsOrder in numbers">
  <div class="container">
    <dl class="facts">
      <div><dt>0%</dt><dd>commission on every order</dd></div>
      <div><dt>AED 2</dt><dd>a day in your first year (founding offer)</dd></div>
      <div><dt>14 days</dt><dd>free to try with your real menu</dd></div>
      <div><dt>2 min</dt><dd>to build a menu from a photo</dd></div>
    </dl>
  </div>
</section>

<section class="place-sec">
  <div class="container split">
    <figure class="photo" data-slot="chai-xpress" data-alt="Chai Xpress, Ajman">
      <img src="/landing/stand-in-chapati.jpg" alt="Hands rolling chapati dough on a floured board" width="1280" height="963" loading="lazy">
    </figure>
    <div class="place-copy">
      <h2>Running every day at Chai Xpress, Ajman.</h2>
      <p>WhatsOrder is built inside a working cafe, not a lab. Open the real menu, add a karak to your cart and see exactly what your customers would see.</p>
      <div class="live-row">
        <a class="btn btn--primary" href="/r/chaixpress">Order from the live menu</a>
        <span class="live" role="status">Live now</span>
      </div>
    </div>
  </div>
</section>

<section class="money" id="math">
  <div class="container money-grid">
    <div class="money-head">
      <h2>Delivery apps take a cut of every order. Direct orders don't.</h2>
      <p class="lead">Move some of your regulars to your own WhatsApp link and that commission stays with you. Drag the slider to match your numbers.</p>
      <div class="calc-control">
        <label for="vol">Monthly sales you move to direct</label>
        <div class="bignum" id="volOut">AED 20,000 <small>/ month</small></div>
        <input type="range" id="vol" min="5000" max="100000" step="5000" value="20000" aria-describedby="volOut">
        <div class="rng-scale" data-no-i18n><span>AED 5k</span><span>AED 50k</span><span>AED 100k</span></div>
        <div class="calc-notes">
          <p>Assumes about 27% delivery-app commission. Real rates vary by platform and plan.</p>
          <p>After the founding year, Starter is AED 149 a month.</p>
        </div>
      </div>
    </div>
    <div class="sheet" aria-live="polite">
      <div class="brk bad">
        <span class="k">Delivery-app commission on those orders (27%)</span>
        <span class="v" id="commOut">−AED 5,400</span>
      </div>
      <div class="brk">
        <span class="k">WhatsOrder Starter, founding offer (AED 2 a day)</span>
        <span class="v" id="flatOut">AED 60</span>
      </div>
      <div class="keep">
        <div class="k">You keep, every month</div>
        <div class="v" id="keepOut">AED 5,340</div>
        <div class="yr" id="yrOut">≈ AED 64,080 a year back in your pocket</div>
      </div>
    </div>
  </div>
</section>

<section class="how" id="how">
  <div class="container">
    <div class="sec-head">
      <h2>Three steps from paper menu to first order.</h2>
      <p class="lead">Your customers keep ordering on WhatsApp, exactly as they do now. You get the order in a form your kitchen can use.</p>
    </div>
    <ol class="steps">
      <li>
        <h3>Snap your menu</h3>
        <p>Photograph your paper menu. AI turns it into categories, items and prices. You check it, fix anything, and add photos.</p>
      </li>
      <li>
        <h3>Share your link</h3>
        <p>You get one link and a QR code for your WhatsApp status, Instagram bio, tables and flyers. Customers order in their browser with nothing to install.</p>
      </li>
      <li>
        <h3>Orders arrive ready to make</h3>
        <p>Each order lands as a clean WhatsApp message and on your order board, with items, address and payment method. Print a kitchen ticket if you want one.</p>
      </li>
    </ol>
  </div>
</section>

<section class="feat-sec" id="features">
  <div class="container">
    <div class="sec-head">
      <h2>Everything a small cafe runs on, in one app.</h2>
      <p class="lead">Ordering is the front door. Behind it is what you need to bring customers back and close the day without a notebook.</p>
    </div>

    <div class="switch" id="featSwitch">
      <div class="seg" role="tablist" aria-label="Features">
        <button type="button" role="tab" id="tab-orders" aria-controls="panel-orders" aria-selected="true">Take orders</button>
        <button type="button" role="tab" id="tab-back" aria-controls="panel-back" aria-selected="false" tabindex="-1">Bring customers back</button>
        <button type="button" role="tab" id="tab-close" aria-controls="panel-close" aria-selected="false" tabindex="-1">Close the day</button>
      </div>

      <div class="panel on" id="panel-orders" role="tabpanel" aria-labelledby="tab-orders">
        <div class="panel-list">
          <h3 class="panel-title">Take orders</h3>
          <ul class="ruled">
            <li>Menu link and QR code</li>
            <li>Delivery, pickup, car pickup and dine-in</li>
            <li>Sizes, add-ons and offers</li>
            <li>Menu in English and Arabic</li>
            <li>Live order board with sound alerts</li>
            <li>Kitchen ticket printing</li>
            <li>Counter orders entered by staff</li>
          </ul>
        </div>
        <div class="panel-visual one">
          <div class="shot-ui" aria-hidden="true" data-no-i18n>
            <div class="cols">
              <div class="col">
                <p class="col-h"><span>New</span><span class="num">1</span></p>
                <div class="mini is-new"><b><span>#1044</span><span class="num">8:44 PM</span></b><span>Karak Tea ×3</span><span>Car pickup</span></div>
              </div>
              <div class="col">
                <p class="col-h"><span>Making</span><span class="num">1</span></p>
                <div class="mini"><b><span>#1043</span><span class="num">8:41 PM</span></b><span>Karak Tea ×2, Zinger Burger, Fresh Lime Juice</span><span>Delivery</span></div>
              </div>
              <div class="col">
                <p class="col-h"><span>Ready</span><span class="num">2</span></p>
                <div class="mini"><b><span>#1041</span><span class="num">8:32 PM</span></b><span>Karak Tea ×1</span><span>Dine-in</span></div>
                <div class="mini"><b><span>#1042</span><span class="num">8:35 PM</span></b><span>Samosa ×2</span><span>Pickup</span></div>
              </div>
            </div>
          </div>
        </div>
      </div>

      <div class="panel" id="panel-back" role="tabpanel" aria-labelledby="tab-back">
        <div class="panel-list">
          <h3 class="panel-title">Bring customers back</h3>
          <ul class="ruled">
            <li>Customer list built from every order</li>
            <li>New, repeat, VIP and inactive groups</li>
            <li>Stamp-card loyalty</li>
            <li>Feedback request after each order</li>
            <li>AI daily recap with one move for today</li>
            <li>Marketing posters made from your menu (Growth)</li>
            <li class="is-soon">WhatsApp campaigns, coming soon</li>
          </ul>
        </div>
        <div class="panel-visual">
          <figure class="shot">
            <div class="shot-ui" aria-hidden="true" data-no-i18n>
              <div class="msg"><span class="msg-head">Daily recap, Tuesday</span>Solid Tuesday: <b>41 orders, AED 1,490</b>, your best in 4 weeks. <b>Karak Tea is rising</b> (+30% on last week). Make it today's hero: pair it with samosa from 4 to 6 PM to lift your quiet hour.</div>
            </div>
            <figcaption>
              <h3>A morning recap that tells you what to do</h3>
              <p>AI reads yesterday's sales against your usual weekday and sends one clear move for today.</p>
            </figcaption>
          </figure>
          <figure class="shot">
            <div class="shot-ui" aria-hidden="true" data-no-i18n>
              <div class="msg">How was order <b>#1043</b>? <span class="stars">★★★★★</span></div>
              <div class="msg out">5/5, karak was perfect</div>
              <span class="chip chip--ok tally">This week: 4.7 stars from 12 reviews</span>
            </div>
            <figcaption>
              <h3>Feedback tied to the exact order</h3>
              <p>Every completed order asks one question, so you can spot a bad night by item and fix it.</p>
            </figcaption>
          </figure>
        </div>
      </div>

      <div class="panel" id="panel-close" role="tabpanel" aria-labelledby="tab-close">
        <div class="panel-list">
          <h3 class="panel-title">Close the day</h3>
          <ul class="ruled">
            <li>Shift open and cash-up</li>
            <li>Supplier pay-outs logged against the shift</li>
            <li>Sales reports with CSV export</li>
            <li>Delivery-app sales recorded alongside</li>
            <li>Customer credit accounts</li>
            <li>Delivery riders assigned to orders</li>
            <li>Installs on your phone like an app</li>
          </ul>
        </div>
        <div class="panel-visual one">
          <figure class="shot">
            <div class="shot-ui" aria-hidden="true" data-no-i18n>
              <div class="slip">
                <div><span class="lab">Opening float</span><span class="num">AED 300</span></div>
                <div><span class="lab">Cash sales</span><span class="num">AED 1,240</span></div>
                <div class="out"><span class="lab">Paid out, milk supplier</span><span class="num">−AED 180</span></div>
                <div><span class="lab">Counted</span><span class="num">AED 1,360</span></div>
                <div class="result"><span class="lab">Variance</span><span class="chip chip--ok"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m5 13 4 4L19 7" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>Balanced, AED 0</span></div>
              </div>
            </div>
            <figcaption>
              <h3>A cash drawer that ties out</h3>
              <p>Open a shift, log pay-outs as they happen, count at close. The app shows any difference straight away.</p>
            </figcaption>
          </figure>
        </div>
      </div>
    </div>
  </div>
</section>

<section class="compare-sec" id="compare">
  <div class="container">
    <div class="sec-head">
      <h2>Same orders. You keep the margin and the customer.</h2>
      <p class="lead">You can keep your delivery apps for new customers. WhatsOrder is for the regulars who already know you.</p>
    </div>
    <table class="compare">
      <thead>
        <tr><td></td><th scope="col">Marketplace app</th><th scope="col" class="wo">WhatsOrder</th></tr>
      </thead>
      <tbody>
        <tr><th scope="row">Commission on every order</th><td class="mkt"><small class="col-lbl">Marketplace app</small><span><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>15 to 30%, forever</span></td><td class="wo"><small class="col-lbl">WhatsOrder</small><span><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m5 13 4 4L19 7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>Zero, ever</span></td></tr>
        <tr><th scope="row">Who owns the customer</th><td class="mkt"><small class="col-lbl">Marketplace app</small><span><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>The platform</span></td><td class="wo"><small class="col-lbl">WhatsOrder</small><span><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m5 13 4 4L19 7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>You do</span></td></tr>
        <tr><th scope="row">Customer history &amp; insights</th><td class="mkt"><small class="col-lbl">Marketplace app</small><span><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>Hidden from you</span></td><td class="wo"><small class="col-lbl">WhatsOrder</small><span><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m5 13 4 4L19 7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>Built in</span></td></tr>
        <tr><th scope="row">Feedback tied to each order</th><td class="mkt"><small class="col-lbl">Marketplace app</small><span><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>No</span></td><td class="wo"><small class="col-lbl">WhatsOrder</small><span><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m5 13 4 4L19 7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>Yes</span></td></tr>
        <tr><th scope="row">Shifts, cash &amp; vendor payouts</th><td class="mkt"><small class="col-lbl">Marketplace app</small><span><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>Not included</span></td><td class="wo"><small class="col-lbl">WhatsOrder</small><span><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m5 13 4 4L19 7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>Built in</span></td></tr>
        <tr><th scope="row">What it costs you</th><td class="mkt"><small class="col-lbl">Marketplace app</small><span><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>A cut of all sales</span></td><td class="wo"><small class="col-lbl">WhatsOrder</small><span><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m5 13 4 4L19 7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>From AED 60 flat / month</span></td></tr>
      </tbody>
    </table>
  </div>
</section>

<section class="pricing" id="pricing">
  <div class="container">
    <div class="sec-head">
      <h2>Simple flat plans. Free for the first 14 days.</h2>
      <p class="lead">One flat monthly price, never a percentage of your sales. Founding restaurants pay about the cost of a karak a day for their first year.</p>
    </div>
    <div class="offer">
      <div class="receipt" aria-label="Starter plan price summary">
        <div class="rc-head">
          <b>WhatsOrder Starter</b>
          <span>Founding offer: AED 2 a day for your first year. First 50 restaurants.</span>
        </div>
        <div class="rc-row"><span>Per day, first year</span><span data-no-i18n>AED 2</span></div>
        <div class="rc-row"><span>Per month, first year</span><span data-no-i18n>AED 60</span></div>
        <div class="rc-row"><span>Per month, from year two</span><span data-no-i18n>AED 149</span></div>
        <div class="rc-row"><span>Commission on orders</span><span data-no-i18n>AED 0</span></div>
        <div class="rc-row"><span>Setup help</span><span>Free</span></div>
        <div class="rc-row"><span>First 14 days</span><span>Free</span></div>
        <div class="rc-total"><span>Due today</span><span data-no-i18n>AED 0</span></div>
      </div>
      <div class="price-side">
        <h3>Starter includes</h3>
        <ul class="incl">
          <li>Menu link and QR code</li>
          <li>WhatsApp ordering and live order board</li>
          <li>Customer list, groups and stamp-card loyalty</li>
          <li>Feedback after every order</li>
          <li>AI daily recap and sales reports</li>
          <li>Shift cash-up and supplier pay-outs</li>
          <li>AI menu builder</li>
          <li>Setup help on WhatsApp</li>
        </ul>
        <div class="price-cta">
          <a class="btn btn--primary" href="/try?src=home">Start 14-day free trial</a>
          <a class="btn" href="https://wa.me/971551150068?text=Hi%20WhatsOrder%2C%20I%20would%20like%20to%20start%20a%20free%20trial%20for%20my%20restaurant." target="_blank" rel="noopener"><svg class="wa" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15l-1.3 4.8 4.9-1.3A10 10 0 1 0 12 2Zm5.4 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .1-1.6-.1-.4-.1-.9-.3-1.5-.6-2.6-1.1-4.3-3.8-4.4-4-.1-.2-1-1.3-1-2.6 0-1.2.6-1.8.9-2 .2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 1.9c.1.2.1.3 0 .5l-.4.5-.3.3c-.1.2-.3.3-.1.6.2.3.8 1.3 1.7 2 1.1.9 2 1.2 2.3 1.4.2.1.4.1.6-.1l.7-.9c.2-.3.4-.2.6-.1l1.8.9c.3.1.4.2.5.3 0 .2 0 .8-.3 1.4Z"/></svg>Ask a question on WhatsApp</a>
        </div>
      </div>
    </div>
    <div class="tiers">
      <article class="tier">
        <h3>Starter</h3>
        <p class="tier-for">For a single cafe starting direct orders</p>
        <p class="tier-price"><span data-no-i18n>AED 149</span> <small>/ month</small></p>
        <p class="tier-sub">or AED 1,490 a year</p>
        <p class="tier-sub offer-line">Founding offer: AED 60 a month in your first year</p>
        <ul class="ruled">
          <li>Everything listed above</li>
          <li>3 staff accounts</li>
          <li>10 AI images a month</li>
        </ul>
        <a class="btn" href="/try?src=home">Start 14-day free trial</a>
      </article>
      <article class="tier featured">
        <span class="tier-badge">Most popular</span>
        <h3>Growth</h3>
        <p class="tier-for">For restaurants moving orders off delivery apps</p>
        <p class="tier-price"><span data-no-i18n>AED 299</span> <small>/ month</small></p>
        <p class="tier-sub">or AED 2,990 a year (2 months free)</p>
        <ul class="ruled">
          <li>Everything in Starter</li>
          <li>Marketing posters with AI artwork</li>
          <li>Share posters with your customers on WhatsApp</li>
          <li>WhatsApp chat inbox with AI replies</li>
          <li>Finance, recipe costing and bill scanning</li>
          <li>Scheduled orders</li>
          <li>10 staff accounts</li>
          <li>100 AI images a month</li>
        </ul>
        <a class="btn btn--primary" href="/try?src=home">Start 14-day free trial</a>
      </article>
      <article class="tier">
        <h3>Personalised</h3>
        <p class="tier-for">For groups, cloud kitchens and several branches</p>
        <p class="tier-price"><span class="tier-from">From</span> <span data-no-i18n>AED 599</span> <small>/ month</small></p>
        <p class="tier-sub">Priced for the branches you run</p>
        <ul class="ruled">
          <li>Everything in Growth</li>
          <li>Custom pricing for more branches</li>
          <li>Up to 50 staff accounts</li>
          <li>300 or more AI images a month</li>
          <li>Setup done for you</li>
          <li>Priority support on WhatsApp</li>
        </ul>
        <a class="btn" href="https://wa.me/971551150068?text=Hi%20WhatsOrder%2C%20I%20would%20like%20to%20talk%20about%20the%20Personalised%20plan." target="_blank" rel="noopener"><svg class="wa" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15l-1.3 4.8 4.9-1.3A10 10 0 1 0 12 2Zm5.4 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .1-1.6-.1-.4-.1-.9-.3-1.5-.6-2.6-1.1-4.3-3.8-4.4-4-.1-.2-1-1.3-1-2.6 0-1.2.6-1.8.9-2 .2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 1.9c.1.2.1.3 0 .5l-.4.5-.3.3c-.1.2-.3.3-.1.6.2.3.8 1.3 1.7 2 1.1.9 2 1.2 2.3 1.4.2.1.4.1.6-.1l.7-.9c.2-.3.4-.2.6-.1l1.8.9c.3.1.4.2.5.3 0 .2 0 .8-.3 1.4Z"/></svg>Talk to us on WhatsApp</a>
      </article>
    </div>
    <p class="tiers-note">Your 14-day free trial includes every Growth feature. No card needed.</p>
  </div>
</section>

<section class="faq-sec" id="faq">
  <div class="container faq-wrap">
    <div class="faq-head">
      <h2>The questions owners ask first.</h2>
      <p class="lead">Still unsure about something? Message us on WhatsApp and a person will answer.</p>
    </div>
    <div class="faq-list">
      <details open>
        <summary>How does the 14-day free trial work? <span class="chev"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></span></summary>
        <p>Build your menu, share your link and take real orders for 14 days at no cost, with every Growth feature switched on. If you carry on, pick a plan. Founding restaurants on Starter pay AED 2 a day, about AED 60 a month, for their first year, then AED 149 a month. If not, you stop. There is no commission either way.</p>
      </details>
      <details>
        <summary>What do I need to get started? <span class="chev"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></span></summary>
        <p>A phone or tablet and your WhatsApp number. There are no terminals to buy. A printer is optional, for kitchen tickets and receipts.</p>
      </details>
      <details>
        <summary>How long does setup take? <span class="chev"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></span></summary>
        <p>The menu builder reads a photo of your menu in about two minutes. After that you check prices, add photos and share your link. Setup help is free if you want us to do it with you.</p>
      </details>
      <details>
        <summary>How do customers pay? <span class="chev"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></span></summary>
        <p>Cash or card when the order is delivered or collected, straight to you. WhatsOrder never holds your money.</p>
      </details>
      <details>
        <summary>Who delivers the orders? <span class="chev"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></span></summary>
        <p>Your own riders or staff. You set the delivery fee, minimum order and delivery area, and you can assign a rider to each order.</p>
      </details>
      <details>
        <summary>Can I keep my delivery apps? <span class="chev"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></span></summary>
        <p>Yes. WhatsOrder handles your direct orders and works alongside them. You can also record delivery-app sales at shift close, so the day's totals sit in one place.</p>
      </details>
      <details>
        <summary>Do customers need to install an app? <span class="chev"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></span></summary>
        <p>No. They open a menu link or scan a QR code in their browser. No download, no account, no friction.</p>
      </details>
      <details>
        <summary>Does WhatsOrder replace WhatsApp? <span class="chev"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></span></summary>
        <p>No. It works alongside WhatsApp and simply makes the orders that arrive there clean and structured. Your customers keep messaging you exactly where they already do.</p>
      </details>
      <details>
        <summary>Who owns the customer data? <span class="chev"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></span></summary>
        <p>You do. Every order adds to your own customer list, and you can export your reports as a CSV file whenever you like.</p>
      </details>
      <details>
        <summary>Which languages does it support? <span class="chev"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></span></summary>
        <p>Customers can read your menu in English or Arabic. This site is also available in Malayalam.</p>
      </details>
      <details>
        <summary>Is there any commission? <span class="chev"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></span></summary>
        <p>None. WhatsOrder is a flat monthly fee. We never take a percentage of your sales.</p>
      </details>
      <details>
        <summary>How do I get help? <span class="chev"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></span></summary>
        <p>Message us on WhatsApp. WhatsOrder is built in Ajman by people who run a cafe themselves.</p>
      </details>
    </div>
  </div>
</section>

<section class="close" id="contact">
  <div class="container close-grid">
    <h2>Put your menu on WhatsApp today.</h2>
    <div class="close-side">
      <p>Start your 14-day free trial, or message us and we'll set it up with you.</p>
      <div class="cta-row">
        <a class="btn btn--ink" href="/try?src=home">Start 14-day free trial</a>
        <a class="btn" href="https://wa.me/971551150068?text=Hi%20WhatsOrder%2C%20I%20would%20like%20to%20start%20a%20free%20trial%20for%20my%20restaurant." target="_blank" rel="noopener"><svg class="wa" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15l-1.3 4.8 4.9-1.3A10 10 0 1 0 12 2Zm5.4 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .1-1.6-.1-.4-.1-.9-.3-1.5-.6-2.6-1.1-4.3-3.8-4.4-4-.1-.2-1-1.3-1-2.6 0-1.2.6-1.8.9-2 .2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 1.9c.1.2.1.3 0 .5l-.4.5-.3.3c-.1.2-.3.3-.1.6.2.3.8 1.3 1.7 2 1.1.9 2 1.2 2.3 1.4.2.1.4.1.6-.1l.7-.9c.2-.3.4-.2.6-.1l1.8.9c.3.1.4.2.5.3 0 .2 0 .8-.3 1.4Z"/></svg>Message us on WhatsApp</a>
      </div>
      <p class="cta-mail">Prefer email? <a href="mailto:whatsorder.ae@gmail.com?subject=WhatsOrder%20free%20trial" data-no-i18n>whatsorder.ae@gmail.com</a></p>
    </div>
  </div>
</section>

</main>

<footer class="site-foot">
  <div class="container">
    <div class="foot-mast"><img src="/icons/whatsorder-mark.png" alt="" width="72" height="72">WhatsOrder</div>
    <div class="foot-grid">
      <p class="foot-tag">Commission-free WhatsApp ordering for cafes and small restaurants. Built in Ajman.</p>
      <nav class="foot-links" aria-label="Footer">
        <a href="/r/chaixpress">Live demo</a>
        <a href="#pricing">Pricing</a>
        <a href="#faq">FAQ</a>
        <a href="/jobs">Restaurant jobs</a>
        <a href="/jobs/post">Post a job</a>
        <a href="/privacy">Privacy</a>
      </nav>
    </div>
    <div class="foot-bottom" data-no-i18n>
      <span>© <span id="yr"></span> WhatsOrder</span>
      <span>@whatsorder.ae</span>
      <span>whatsorder.ae@gmail.com</span>
      <span>Stand-in photo: <a href="https://commons.wikimedia.org/wiki/File:Kneading_Chapati_Dough_04.jpg" target="_blank" rel="noopener">Ssemmanda will</a>, CC BY-SA 4.0</span>
    </div>
  </div>
</footer>

<div class="mobile-cta" id="mobileCta">
  <a class="btn" href="https://wa.me/971551150068?text=Hi%20WhatsOrder%2C%20I%20would%20like%20to%20start%20a%20free%20trial%20for%20my%20restaurant." target="_blank" rel="noopener" aria-label="Message WhatsOrder on WhatsApp"><svg class="wa" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15l-1.3 4.8 4.9-1.3A10 10 0 1 0 12 2Zm5.4 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .1-1.6-.1-.4-.1-.9-.3-1.5-.6-2.6-1.1-4.3-3.8-4.4-4-.1-.2-1-1.3-1-2.6 0-1.2.6-1.8.9-2 .2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 1.9c.1.2.1.3 0 .5l-.4.5-.3.3c-.1.2-.3.3-.1.6.2.3.8 1.3 1.7 2 1.1.9 2 1.2 2.3 1.4.2.1.4.1.6-.1l.7-.9c.2-.3.4-.2.6-.1l1.8.9c.3.1.4.2.5.3 0 .2 0 .8-.3 1.4Z"/></svg>WhatsApp</a>
  <a class="btn btn--primary" href="/try?src=home">Start free trial</a>
</div>
`;

const landingScript = String.raw`// year
  document.getElementById('yr').textContent = new Date().getFullYear();

  // commission calculator
  (function(){
    var vol = document.getElementById('vol');
    if(!vol) return;
    var fmt = new Intl.NumberFormat('en-AE');
    var RATE = 0.27, FLAT = 60;
    function render(){
      var m = +vol.value;
      var comm = Math.round(m * RATE);
      var keep = comm - FLAT;
      var t = window.__woCalcI18n || { month: '/ month', yr: '≈ AED {v} a year back in your pocket' };
      document.getElementById('volOut').innerHTML = 'AED ' + fmt.format(m) + ' <small>' + t.month + '</small>';
      document.getElementById('commOut').textContent = '−AED ' + fmt.format(comm);
      document.getElementById('flatOut').textContent = 'AED ' + FLAT;
      document.getElementById('keepOut').textContent = 'AED ' + fmt.format(keep);
      document.getElementById('yrOut').textContent = t.yr.replace('{v}', fmt.format(keep * 12));
    }
    vol.addEventListener('input', render);
    window.__woCalcRender = render;
    render();
  })();

  // ===== i18n (EN / AR / ML) =====
  (function(){
    var AR = {
      "For cafes and small restaurants in the UAE": "للمقاهي والمطاعم الصغيرة في الإمارات",
      "From": "ابتداءً من",
      "WhatsOrder gives your cafe its own menu link, turns each chat into a clean order ticket, and remembers every customer. No commission, ever.": "واتس أوردر يمنح مقهاك رابط قائمة خاصاً به، ويحوّل كل محادثة إلى تذكرة طلب واضحة، ويتذكّر كل عميل. من دون أي عمولة، أبداً.",
      "Founding offer: AED 2 a day for your first year. First 50 restaurants.": "عرض المؤسسين: درهمان في اليوم خلال سنتك الأولى. لأول 50 مطعماً.",
      "a day in your first year (founding offer)": "في اليوم خلال سنتك الأولى (عرض المؤسسين)",
      "WhatsOrder Starter, founding offer (AED 2 a day)": "باقة ستارتر من واتس أوردر، عرض المؤسسين (درهمان في اليوم)",
      "After the founding year, Starter is AED 149 a month.": "بعد سنة المؤسسين، باقة ستارتر بسعر 149 درهماً شهرياً.",
      "Marketing posters made from your menu (Growth)": "ملصقات تسويقية من قائمتك (باقة النمو)",
      "From AED 60 flat / month": "من 60 درهماً ثابتة شهرياً",
      "Simple flat plans. Free for the first 14 days.": "باقات بسيطة بسعر ثابت. مجاناً أول 14 يوماً.",
      "One flat monthly price, never a percentage of your sales. Founding restaurants pay about the cost of a karak a day for their first year.": "سعر شهري ثابت واحد، ولا نسبة من مبيعاتك أبداً. المطاعم المؤسِّسة تدفع ما يعادل كوب كرك في اليوم خلال سنتها الأولى.",
      "Founding offer · first 50 restaurants": "عرض المؤسسين · لأول 50 مطعماً",
      "Per day, first year": "في اليوم، السنة الأولى",
      "Per month, first year": "في الشهر، السنة الأولى",
      "Per month, from year two": "في الشهر، من السنة الثانية",
      "Starter includes": "تشمل باقة ستارتر",
      "Starter": "ستارتر",
      "For a single cafe starting direct orders": "لمقهى واحد يبدأ بالطلبات المباشرة",
      "/ month": "/ شهرياً",
      "or AED 1,490 a year": "أو 1,490 درهماً سنوياً",
      "Founding offer: AED 60 a month in your first year": "عرض المؤسسين: 60 درهماً شهرياً في سنتك الأولى",
      "Everything listed above": "كل ما سبق ذكره",
      "3 staff accounts": "3 حسابات للموظفين",
      "10 AI images a month": "10 صور بالذكاء الاصطناعي شهرياً",
      "Most popular": "الأكثر طلباً",
      "Growth": "النمو",
      "For restaurants moving orders off delivery apps": "للمطاعم التي تنقل طلباتها بعيداً عن تطبيقات التوصيل",
      "or AED 2,990 a year (2 months free)": "أو 2,990 درهماً سنوياً (شهران مجاناً)",
      "Everything in Starter": "كل ما في باقة ستارتر",
      "Marketing posters with AI artwork": "ملصقات تسويقية برسومات الذكاء الاصطناعي",
      "Share posters with your customers on WhatsApp": "شارك الملصقات مع عملائك على واتساب",
      "WhatsApp chat inbox with AI replies": "صندوق محادثات واتساب مع ردود بالذكاء الاصطناعي",
      "Finance, recipe costing and bill scanning": "المالية وتكلفة الوصفات ومسح الفواتير",
      "Scheduled orders": "الطلبات المجدولة",
      "10 staff accounts": "10 حسابات للموظفين",
      "100 AI images a month": "100 صورة بالذكاء الاصطناعي شهرياً",
      "Personalised": "مخصص",
      "For groups, cloud kitchens and several branches": "للمجموعات والمطابخ السحابية والفروع المتعددة",
      "Priced for the branches you run": "بسعر يناسب عدد فروعك",
      "Everything in Growth": "كل ما في باقة النمو",
      "Custom pricing for more branches": "تسعير خاص للفروع الإضافية",
      "Up to 50 staff accounts": "حتى 50 حساباً للموظفين",
      "300 or more AI images a month": "300 صورة أو أكثر بالذكاء الاصطناعي شهرياً",
      "Setup done for you": "نتولّى الإعداد عنك",
      "Priority support on WhatsApp": "دعم ذو أولوية على واتساب",
      "Talk to us on WhatsApp": "تحدّث معنا على واتساب",
      "Your 14-day free trial includes every Growth feature. No card needed.": "تجربتك المجانية لمدة 14 يوماً تشمل كل مزايا باقة النمو. لا حاجة إلى بطاقة.",
      "Build your menu, share your link and take real orders for 14 days at no cost, with every Growth feature switched on. If you carry on, pick a plan. Founding restaurants on Starter pay AED 2 a day, about AED 60 a month, for their first year, then AED 149 a month. If not, you stop. There is no commission either way.": "أنشئ قائمتك، شارك رابطك واستقبل طلبات حقيقية لمدة 14 يوماً من دون أي تكلفة، مع تفعيل كل مزايا باقة النمو. إن أردت الاستمرار، اختر باقة. المطاعم المؤسِّسة على باقة ستارتر تدفع درهمين في اليوم، أي نحو 60 درهماً شهرياً، خلال سنتها الأولى، ثم 149 درهماً شهرياً. وإن لم ترد، تتوقف. لا عمولة في الحالتين.",
      "How it works": "كيف يعمل",
      "Features": "المزايا",
      "Pricing": "الأسعار",
      "FAQ": "الأسئلة الشائعة",
      "Live demo": "عرض مباشر",
      "Start free trial": "ابدأ التجربة المجانية",
      "For cafés and small restaurants in the UAE": "للمقاهي والمطاعم الصغيرة في الإمارات",
      "Take orders on WhatsApp.": "استقبل الطلبات على واتساب.",
      "Keep every dirham.": "واحتفظ بكل درهم.",
      "Start 14-day free trial": "ابدأ تجربة مجانية لمدة 14 يوماً",
      "Order from the live demo": "اطلب من العرض المباشر",
      "Build your menu from a photo in about 2 minutes. No card needed.": "أنشئ قائمتك من صورة في نحو دقيقتين. لا حاجة إلى بطاقة.",
      "The same order, before and after WhatsOrder.": "الطلب نفسه، قبل واتس أوردر وبعده.",
      "commission on every order": "عمولة على كل طلب",
      "14 days": "14 يوماً",
      "free to try with your real menu": "تجربة مجانية بقائمتك الحقيقية",
      "2 min": "دقيقتان",
      "to build a menu from a photo": "لإنشاء قائمة من صورة",
      "Delivery apps take a cut of every order. Direct orders don't.": "تطبيقات التوصيل تقتطع من كل طلب. الطلبات المباشرة لا.",
      "Move some of your regulars to your own WhatsApp link and that commission stays with you. Drag the slider to match your numbers.": "انقل بعض زبائنك الدائمين إلى رابط واتساب الخاص بك وستبقى تلك العمولة معك. حرّك المؤشر ليطابق أرقامك.",
      "Monthly sales you move to direct": "المبيعات الشهرية التي تنقلها إلى الطلب المباشر",
      "Assumes about 27% delivery-app commission. Real rates vary by platform and plan.": "بافتراض عمولة تطبيقات توصيل بنحو 27%. النسب الفعلية تختلف حسب المنصة والباقة.",
      "Delivery-app commission on those orders (27%)": "عمولة تطبيق التوصيل على تلك الطلبات (27%)",
      "You keep, every month": "يبقى لك كل شهر",
      "Three steps from paper menu to first order.": "ثلاث خطوات من القائمة الورقية إلى أول طلب.",
      "Your customers keep ordering on WhatsApp, exactly as they do now. You get the order in a form your kitchen can use.": "يواصل عملاؤك الطلب عبر واتساب تماماً كما يفعلون الآن. ويصلك الطلب بصيغة يستطيع مطبخك العمل بها.",
      "Snap your menu": "صوّر قائمتك",
      "Photograph your paper menu. AI turns it into categories, items and prices. You check it, fix anything, and add photos.": "صوّر قائمتك الورقية. الذكاء الاصطناعي يحوّلها إلى أقسام وأصناف وأسعار. راجعها وصحّح ما يلزم وأضف الصور.",
      "Share your link": "شارك رابطك",
      "You get one link and a QR code for your WhatsApp status, Instagram bio, tables and flyers. Customers order in their browser with nothing to install.": "تحصل على رابط واحد ورمز QR لحالة واتساب وصفحة إنستغرام والطاولات والمنشورات. العملاء يطلبون من المتصفح من دون تثبيت أي شيء.",
      "Orders arrive ready to make": "الطلبات تصل جاهزة للتحضير",
      "Each order lands as a clean WhatsApp message and on your order board, with items, address and payment method. Print a kitchen ticket if you want one.": "كل طلب يصل كرسالة واتساب واضحة وعلى لوحة الطلبات، مع الأصناف والعنوان وطريقة الدفع. اطبع تذكرة للمطبخ إن أردت.",
      "Running every day at Chai Xpress, Ajman.": "يعمل كل يوم في تشاي إكسبرس، عجمان.",
      "WhatsOrder is built inside a working cafe, not a lab. Open the real menu, add a karak to your cart and see exactly what your customers would see.": "واتس أوردر بُني داخل مقهى يعمل فعلاً، لا في مختبر. افتح القائمة الحقيقية، أضف كوب كرك إلى سلتك وشاهد ما سيراه عملاؤك تماماً.",
      "Order from the live menu": "اطلب من القائمة المباشرة",
      "Live now": "يعمل الآن",
      "Everything a small cafe runs on, in one app.": "كل ما يحتاجه مقهى صغير ليعمل، في تطبيق واحد.",
      "Ordering is the front door. Behind it is what you need to bring customers back and close the day without a notebook.": "الطلبات هي الباب الأمامي. وخلفه ما تحتاجه لإعادة العملاء وإقفال اليوم من دون دفتر.",
      "Take orders": "استقبل الطلبات",
      "Menu link and QR code": "رابط القائمة ورمز QR",
      "Delivery, pickup, car pickup and dine-in": "توصيل واستلام واستلام من السيارة وطلب داخل المحل",
      "Sizes, add-ons and offers": "أحجام وإضافات وعروض",
      "Menu in English and Arabic": "قائمة بالإنجليزية والعربية",
      "Live order board with sound alerts": "لوحة طلبات مباشرة مع تنبيهات صوتية",
      "Kitchen ticket printing": "طباعة تذاكر المطبخ",
      "Counter orders entered by staff": "طلبات الكاونتر يدخلها الموظفون",
      "Bring customers back": "أعِد العملاء",
      "Customer list built from every order": "قائمة عملاء تُبنى من كل طلب",
      "New, repeat, VIP and inactive groups": "مجموعات: جديد ومتكرر وVIP وغير نشط",
      "Stamp-card loyalty": "ولاء ببطاقة الأختام",
      "Feedback request after each order": "طلب تقييم بعد كل طلب",
      "AI daily recap with one move for today": "ملخص يومي بالذكاء الاصطناعي مع خطوة واحدة لليوم",
      "WhatsApp campaigns, coming soon": "حملات واتساب، قريباً",
      "Close the day": "أقفل اليوم",
      "Shift open and cash-up": "فتح الوردية وجرد النقد",
      "Supplier pay-outs logged against the shift": "مدفوعات الموردين تُسجّل على الوردية",
      "Sales reports with CSV export": "تقارير مبيعات مع تصدير CSV",
      "Delivery-app sales recorded alongside": "مبيعات تطبيقات التوصيل تُسجّل إلى جانبها",
      "Customer credit accounts": "حسابات آجلة للعملاء",
      "Delivery riders assigned to orders": "تعيين سائقي التوصيل للطلبات",
      "Installs on your phone like an app": "يُثبَّت على هاتفك كأي تطبيق",
      "A morning recap that tells you what to do": "ملخص صباحي يخبرك بما تفعله",
      "AI reads yesterday's sales against your usual weekday and sends one clear move for today.": "يقرأ الذكاء الاصطناعي مبيعات الأمس مقارنةً بيومك المعتاد من الأسبوع ويرسل خطوة واحدة واضحة لليوم.",
      "Feedback tied to the exact order": "تقييم مرتبط بالطلب نفسه",
      "Every completed order asks one question, so you can spot a bad night by item and fix it.": "كل طلب مكتمل يطرح سؤالاً واحداً، فتعرف أي صنف أفسد الليلة وتعالجه.",
      "A cash drawer that ties out": "درج نقد مطابق دائماً",
      "Open a shift, log pay-outs as they happen, count at close. The app shows any difference straight away.": "افتح الوردية، سجّل المدفوعات عند حدوثها، وعُدّ النقد عند الإقفال. التطبيق يُظهر أي فرق فوراً.",
      "Same orders. You keep the margin and the customer.": "نفس الطلبات. أنت تحتفظ بالهامش وبالعميل.",
      "You can keep your delivery apps for new customers. WhatsOrder is for the regulars who already know you.": "يمكنك إبقاء تطبيقات التوصيل للعملاء الجدد. واتس أوردر لزبائنك الدائمين الذين يعرفونك.",
      "Marketplace app": "تطبيق المنصة",
      "Commission on every order": "عمولة على كل طلب",
      "15 to 30%, forever": "‏15 إلى 30%، للأبد",
      "Zero, ever": "صفر، دائماً",
      "Who owns the customer": "من يملك العميل",
      "The platform": "المنصة",
      "You do": "أنت",
      "Customer history & insights": "تاريخ العملاء والرؤى",
      "Hidden from you": "محجوب عنك",
      "Built in": "مدمج",
      "Feedback tied to each order": "تقييم مرتبط بكل طلب",
      "No": "لا",
      "Yes": "نعم",
      "Shifts, cash & vendor payouts": "الورديات والنقدية ودفعات الموردين",
      "Not included": "غير متوفرة",
      "What it costs you": "ماذا يكلفك",
      "A cut of all sales": "نسبة من كل مبيعاتك",
      "WhatsOrder Starter": "واتس أوردر ستارتر",
      "Commission on orders": "العمولة على الطلبات",
      "Setup help": "المساعدة في الإعداد",
      "Free": "مجاناً",
      "First 14 days": "أول 14 يوماً",
      "Due today": "المستحق اليوم",
      "WhatsApp ordering and live order board": "طلبات واتساب ولوحة طلبات مباشرة",
      "Customer list, groups and stamp-card loyalty": "قائمة العملاء والمجموعات وولاء بطاقة الأختام",
      "Feedback after every order": "تقييم بعد كل طلب",
      "AI daily recap and sales reports": "ملخص يومي بالذكاء الاصطناعي وتقارير مبيعات",
      "Shift cash-up and supplier pay-outs": "جرد نقد الوردية ومدفوعات الموردين",
      "AI menu builder": "منشئ القائمة بالذكاء الاصطناعي",
      "Setup help on WhatsApp": "مساعدة في الإعداد عبر واتساب",
      "Ask a question on WhatsApp": "اطرح سؤالاً على واتساب",
      "The questions owners ask first.": "الأسئلة التي يطرحها المُلّاك أولاً.",
      "Still unsure about something? Message us on WhatsApp and a person will answer.": "ما زال لديك استفسار؟ راسلنا على واتساب وسيجيبك شخص حقيقي.",
      "How does the 14-day free trial work?": "كيف تعمل التجربة المجانية لمدة 14 يوماً؟",
      "What do I need to get started?": "ماذا أحتاج لأبدأ؟",
      "A phone or tablet and your WhatsApp number. There are no terminals to buy. A printer is optional, for kitchen tickets and receipts.": "هاتف أو جهاز لوحي ورقم واتساب الخاص بك. لا أجهزة تشتريها. الطابعة اختيارية، لتذاكر المطبخ والإيصالات.",
      "How long does setup take?": "كم يستغرق الإعداد؟",
      "The menu builder reads a photo of your menu in about two minutes. After that you check prices, add photos and share your link. Setup help is free if you want us to do it with you.": "منشئ القائمة يقرأ صورة قائمتك في نحو دقيقتين. بعدها تراجع الأسعار وتضيف الصور وتشارك رابطك. المساعدة في الإعداد مجانية إن أردت أن ننجزه معك.",
      "How do customers pay?": "كيف يدفع العملاء؟",
      "Cash or card when the order is delivered or collected, straight to you. WhatsOrder never holds your money.": "نقداً أو بالبطاقة عند توصيل الطلب أو استلامه، مباشرةً إليك. واتس أوردر لا يحتفظ بأموالك أبداً.",
      "Who delivers the orders?": "من يوصّل الطلبات؟",
      "Your own riders or staff. You set the delivery fee, minimum order and delivery area, and you can assign a rider to each order.": "سائقوك أو موظفوك. أنت تحدد رسوم التوصيل والحد الأدنى للطلب ومنطقة التوصيل، ويمكنك تعيين سائق لكل طلب.",
      "Can I keep my delivery apps?": "هل أستطيع إبقاء تطبيقات التوصيل؟",
      "Yes. WhatsOrder handles your direct orders and works alongside them. You can also record delivery-app sales at shift close, so the day's totals sit in one place.": "نعم. واتس أوردر يدير طلباتك المباشرة ويعمل إلى جانبها. ويمكنك أيضاً تسجيل مبيعات تطبيقات التوصيل عند إقفال الوردية، لتكون إجماليات اليوم في مكان واحد.",
      "Do customers need to install an app?": "هل يحتاج العملاء إلى تثبيت تطبيق؟",
      "No. They open a menu link or scan a QR code in their browser. No download, no account, no friction.": "لا. يفتحون رابط القائمة أو يمسحون رمز QR في المتصفح. بلا تنزيل ولا حساب ولا عناء.",
      "Does WhatsOrder replace WhatsApp?": "هل يستبدل واتس أوردر واتساب؟",
      "No. It works alongside WhatsApp and simply makes the orders that arrive there clean and structured. Your customers keep messaging you exactly where they already do.": "لا. إنه يعمل إلى جانب واتساب ويجعل الطلبات التي تصل إليه نظيفة ومنظمة فحسب. يبقى عملاؤك يراسلونك حيث اعتادوا تماماً.",
      "Who owns the customer data?": "من يملك بيانات العملاء؟",
      "You do. Every order adds to your own customer list, and you can export your reports as a CSV file whenever you like.": "أنت. كل طلب يُضاف إلى قائمة عملائك الخاصة، ويمكنك تصدير تقاريرك كملف CSV متى شئت.",
      "Which languages does it support?": "ما اللغات التي يدعمها؟",
      "Customers can read your menu in English or Arabic. This site is also available in Malayalam.": "يمكن للعملاء قراءة قائمتك بالإنجليزية أو العربية. وهذا الموقع متاح أيضاً بالمالايالامية.",
      "Is there any commission?": "هل هناك أي عمولة؟",
      "None. WhatsOrder is a flat monthly fee. We never take a percentage of your sales.": "لا شيء. واتس أوردر رسم شهري ثابت، ولا نأخذ أبداً نسبة من مبيعاتك.",
      "How do I get help?": "كيف أحصل على المساعدة؟",
      "Message us on WhatsApp. WhatsOrder is built in Ajman by people who run a cafe themselves.": "راسلنا على واتساب. واتس أوردر صُنع في عجمان على يد أشخاص يديرون مقهى بأنفسهم.",
      "Put your menu on WhatsApp today.": "ضع قائمتك على واتساب اليوم.",
      "Start your 14-day free trial, or message us and we'll set it up with you.": "ابدأ تجربتك المجانية لمدة 14 يوماً، أو راسلنا وسنجهّزها معك.",
      "Message us on WhatsApp": "راسلنا على واتساب",
      "Prefer email?": "تفضّل البريد الإلكتروني؟",
      "Commission-free WhatsApp ordering for cafes and small restaurants. Built in Ajman.": "طلبات واتساب بلا عمولة للمقاهي والمطاعم الصغيرة. صُنع في عجمان.",
      "Restaurant jobs": "وظائف المطاعم",
      "Post a job": "انشر وظيفة",
      "Privacy": "الخصوصية",
      "WhatsApp": "واتساب"
    };
    var ML = {
      "From": "മുതൽ",
      "WhatsOrder gives your cafe its own menu link, turns each chat into a clean order ticket, and remembers every customer. No commission, ever.": "WhatsOrder നിങ്ങളുടെ കഫേക്ക് സ്വന്തം മെനു ലിങ്ക് നൽകുന്നു, ഓരോ ചാറ്റും വ്യക്തമായ ഓർഡർ ടിക്കറ്റാക്കുന്നു, ഓരോ ഉപഭോക്താവിനെയും ഓർക്കുന്നു. ഒരിക്കലും കമ്മീഷൻ ഇല്ല.",
      "Founding offer: AED 2 a day for your first year. First 50 restaurants.": "ഫൗണ്ടിംഗ് ഓഫർ: ആദ്യ വർഷം ദിവസം AED 2. ആദ്യ 50 റെസ്റ്ററന്റുകൾക്ക് മാത്രം.",
      "a day in your first year (founding offer)": "ആദ്യ വർഷം ദിവസം (ഫൗണ്ടിംഗ് ഓഫർ)",
      "WhatsOrder Starter, founding offer (AED 2 a day)": "WhatsOrder സ്റ്റാർട്ടർ, ഫൗണ്ടിംഗ് ഓഫർ (ദിവസം AED 2)",
      "After the founding year, Starter is AED 149 a month.": "ഫൗണ്ടിംഗ് വർഷത്തിന് ശേഷം സ്റ്റാർട്ടർ മാസം AED 149.",
      "Marketing posters made from your menu (Growth)": "നിങ്ങളുടെ മെനുവിൽ നിന്ന് മാർക്കറ്റിംഗ് പോസ്റ്ററുകൾ (ഗ്രോത്ത്)",
      "From AED 60 flat / month": "മാസം AED 60 ഫ്ലാറ്റ് മുതൽ",
      "Simple flat plans. Free for the first 14 days.": "ലളിതമായ ഫ്ലാറ്റ് പ്ലാനുകൾ. ആദ്യ 14 ദിവസം സൗജന്യം.",
      "One flat monthly price, never a percentage of your sales. Founding restaurants pay about the cost of a karak a day for their first year.": "ഒരു ഫ്ലാറ്റ് മാസ വില, വിൽപ്പനയുടെ ശതമാനം ഒരിക്കലുമില്ല. ഫൗണ്ടിംഗ് റെസ്റ്ററന്റുകൾ ആദ്യ വർഷം ദിവസം ഒരു കരക് ചായയുടെ വില മാത്രം നൽകുന്നു.",
      "Founding offer · first 50 restaurants": "ഫൗണ്ടിംഗ് ഓഫർ · ആദ്യ 50 റെസ്റ്ററന്റുകൾ",
      "Per day, first year": "ദിവസം, ആദ്യ വർഷം",
      "Per month, first year": "മാസം, ആദ്യ വർഷം",
      "Per month, from year two": "മാസം, രണ്ടാം വർഷം മുതൽ",
      "Starter includes": "സ്റ്റാർട്ടറിൽ ഉൾപ്പെടുന്നത്",
      "Starter": "സ്റ്റാർട്ടർ",
      "For a single cafe starting direct orders": "നേരിട്ടുള്ള ഓർഡറുകൾ തുടങ്ങുന്ന ഒരു കഫേക്ക്",
      "/ month": "/ മാസം",
      "or AED 1,490 a year": "അല്ലെങ്കിൽ വർഷം AED 1,490",
      "Founding offer: AED 60 a month in your first year": "ഫൗണ്ടിംഗ് ഓഫർ: ആദ്യ വർഷം മാസം AED 60",
      "Everything listed above": "മുകളിൽ പറഞ്ഞതെല്ലാം",
      "3 staff accounts": "3 സ്റ്റാഫ് അക്കൗണ്ടുകൾ",
      "10 AI images a month": "മാസം 10 AI ചിത്രങ്ങൾ",
      "Most popular": "ഏറ്റവും ജനപ്രിയം",
      "Growth": "ഗ്രോത്ത്",
      "For restaurants moving orders off delivery apps": "ഡെലിവറി ആപ്പുകളിൽ നിന്ന് ഓർഡറുകൾ മാറ്റുന്ന റെസ്റ്ററന്റുകൾക്ക്",
      "or AED 2,990 a year (2 months free)": "അല്ലെങ്കിൽ വർഷം AED 2,990 (2 മാസം സൗജന്യം)",
      "Everything in Starter": "സ്റ്റാർട്ടറിലുള്ളതെല്ലാം",
      "Marketing posters with AI artwork": "AI ആർട്ട്‌വർക്കോടെ മാർക്കറ്റിംഗ് പോസ്റ്ററുകൾ",
      "Share posters with your customers on WhatsApp": "പോസ്റ്ററുകൾ ഉപഭോക്താക്കളുമായി WhatsApp-ൽ പങ്കിടാം",
      "WhatsApp chat inbox with AI replies": "AI മറുപടികളോടെ WhatsApp ചാറ്റ് ഇൻബോക്സ്",
      "Finance, recipe costing and bill scanning": "ഫിനാൻസ്, റെസിപ്പി കോസ്റ്റിംഗ്, ബിൽ സ്കാനിംഗ്",
      "Scheduled orders": "ഷെഡ്യൂൾ ചെയ്ത ഓർഡറുകൾ",
      "10 staff accounts": "10 സ്റ്റാഫ് അക്കൗണ്ടുകൾ",
      "100 AI images a month": "മാസം 100 AI ചിത്രങ്ങൾ",
      "Personalised": "പേഴ്സണലൈസ്ഡ്",
      "For groups, cloud kitchens and several branches": "ഗ്രൂപ്പുകൾക്കും ക്ലൗഡ് കിച്ചണുകൾക്കും ഒന്നിലധികം ബ്രാഞ്ചുകൾക്കും",
      "Priced for the branches you run": "നിങ്ങളുടെ ബ്രാഞ്ചുകൾക്കനുസരിച്ചുള്ള വില",
      "Everything in Growth": "ഗ്രോത്തിലുള്ളതെല്ലാം",
      "Custom pricing for more branches": "കൂടുതൽ ബ്രാഞ്ചുകൾക്ക് പ്രത്യേക വില",
      "Up to 50 staff accounts": "50 വരെ സ്റ്റാഫ് അക്കൗണ്ടുകൾ",
      "300 or more AI images a month": "മാസം 300-ഓ അതിലധികമോ AI ചിത്രങ്ങൾ",
      "Setup done for you": "സെറ്റപ്പ് ഞങ്ങൾ ചെയ്തുതരും",
      "Priority support on WhatsApp": "WhatsApp-ൽ മുൻഗണനാ പിന്തുണ",
      "Talk to us on WhatsApp": "WhatsApp-ൽ ഞങ്ങളോട് സംസാരിക്കൂ",
      "Your 14-day free trial includes every Growth feature. No card needed.": "നിങ്ങളുടെ 14 ദിവസത്തെ സൗജന്യ ട്രയലിൽ എല്ലാ ഗ്രോത്ത് ഫീച്ചറുകളും ഉൾപ്പെടുന്നു. കാർഡ് വേണ്ട.",
      "Build your menu, share your link and take real orders for 14 days at no cost, with every Growth feature switched on. If you carry on, pick a plan. Founding restaurants on Starter pay AED 2 a day, about AED 60 a month, for their first year, then AED 149 a month. If not, you stop. There is no commission either way.": "മെനു തയ്യാറാക്കി ലിങ്ക് പങ്കിട്ട് 14 ദിവസം ചെലവില്ലാതെ യഥാർത്ഥ ഓർഡറുകൾ എടുക്കൂ, എല്ലാ ഗ്രോത്ത് ഫീച്ചറുകളും ഓണാക്കി. തുടരണമെങ്കിൽ ഒരു പ്ലാൻ തിരഞ്ഞെടുക്കൂ. സ്റ്റാർട്ടറിലെ ഫൗണ്ടിംഗ് റെസ്റ്ററന്റുകൾ ആദ്യ വർഷം ദിവസം AED 2, മാസം ഏകദേശം AED 60, പിന്നീട് മാസം AED 149. വേണ്ടെങ്കിൽ നിർത്താം. രണ്ടായാലും കമ്മീഷൻ ഇല്ല.",
      "How it works": "എങ്ങനെ പ്രവർത്തിക്കുന്നു",
      "Features": "ഫീച്ചറുകൾ",
      "Pricing": "വില",
      "FAQ": "ചോദ്യങ്ങൾ",
      "Live demo": "ലൈവ് ഡെമോ",
      "Start free trial": "സൗജന്യ ട്രയൽ തുടങ്ങൂ",
      "For cafes and small restaurants in the UAE": "യുഎഇയിലെ കഫേകൾക്കും ചെറുകിട റെസ്റ്ററന്റുകൾക്കും",
      "Take orders on WhatsApp.": "വാട്ട്സ്ആപ്പിൽ ഓർഡർ എടുക്കൂ.",
      "Keep every dirham.": "ഓരോ ദിർഹവും നിങ്ങൾക്കു തന്നെ.",
      "Start 14-day free trial": "14 ദിവസത്തെ സൗജന്യ ട്രയൽ തുടങ്ങൂ",
      "Order from the live demo": "ലൈവ് ഡെമോയിൽ ഓർഡർ ചെയ്തു നോക്കൂ",
      "Build your menu from a photo in about 2 minutes. No card needed.": "ഒരു ഫോട്ടോയിൽ നിന്ന് ഏകദേശം 2 മിനിറ്റിൽ മെനു തയ്യാറാക്കാം. കാർഡ് വേണ്ട.",
      "The same order, before and after WhatsOrder.": "ഒരേ ഓർഡർ, WhatsOrder-നു മുമ്പും ശേഷവും.",
      "commission on every order": "ഓരോ ഓർഡറിലും കമ്മീഷൻ",
      "14 days": "14 ദിവസം",
      "free to try with your real menu": "നിങ്ങളുടെ യഥാർത്ഥ മെനുവുമായി സൗജന്യമായി പരീക്ഷിക്കാം",
      "2 min": "2 മിനിറ്റ്",
      "to build a menu from a photo": "ഫോട്ടോയിൽ നിന്ന് മെനു തയ്യാറാക്കാൻ",
      "Delivery apps take a cut of every order. Direct orders don't.": "ഡെലിവറി ആപ്പുകൾ ഓരോ ഓർഡറിൽ നിന്നും ഒരു പങ്ക് എടുക്കുന്നു. നേരിട്ടുള്ള ഓർഡറുകളിൽ അതില്ല.",
      "Move some of your regulars to your own WhatsApp link and that commission stays with you. Drag the slider to match your numbers.": "സ്ഥിരം കസ്റ്റമർമാരിൽ ചിലരെ നിങ്ങളുടെ സ്വന്തം വാട്ട്സ്ആപ്പ് ലിങ്കിലേക്ക് മാറ്റൂ; ആ കമ്മീഷൻ നിങ്ങളുടെ കൈയിൽ തന്നെ നിൽക്കും. നിങ്ങളുടെ കണക്കിനനുസരിച്ച് സ്ലൈഡർ നീക്കൂ.",
      "Monthly sales you move to direct": "നേരിട്ടുള്ള ഓർഡറിലേക്ക് മാറ്റുന്ന മാസ വിൽപ്പന",
      "Assumes about 27% delivery-app commission. Real rates vary by platform and plan.": "ഏകദേശം 27% ഡെലിവറി ആപ്പ് കമ്മീഷൻ കണക്കാക്കിയിരിക്കുന്നു. യഥാർത്ഥ നിരക്ക് പ്ലാറ്റ്ഫോമും പ്ലാനും അനുസരിച്ച് മാറും.",
      "Delivery-app commission on those orders (27%)": "ആ ഓർഡറുകളിലെ ഡെലിവറി ആപ്പ് കമ്മീഷൻ (27%)",
      "You keep, every month": "ഓരോ മാസവും നിങ്ങൾക്കു കിട്ടുന്നത്",
      "Three steps from paper menu to first order.": "പേപ്പർ മെനുവിൽ നിന്ന് ആദ്യ ഓർഡറിലേക്ക് മൂന്ന് ഘട്ടങ്ങൾ.",
      "Your customers keep ordering on WhatsApp, exactly as they do now. You get the order in a form your kitchen can use.": "കസ്റ്റമർമാർ ഇപ്പോഴത്തെപ്പോലെ തന്നെ വാട്ട്സ്ആപ്പിൽ ഓർഡർ ചെയ്യും. അടുക്കളയ്ക്ക് ഉപയോഗിക്കാവുന്ന രൂപത്തിൽ ഓർഡർ നിങ്ങൾക്കു കിട്ടും.",
      "Snap your menu": "മെനുവിന്റെ ഫോട്ടോ എടുക്കൂ",
      "Photograph your paper menu. AI turns it into categories, items and prices. You check it, fix anything, and add photos.": "പേപ്പർ മെനുവിന്റെ ഫോട്ടോ എടുക്കൂ. AI അതിനെ വിഭാഗങ്ങളും ഇനങ്ങളും വിലകളുമാക്കും. നിങ്ങൾ പരിശോധിച്ച് തിരുത്തി ഫോട്ടോകൾ ചേർക്കൂ.",
      "Share your link": "ലിങ്ക് പങ്കിടൂ",
      "You get one link and a QR code for your WhatsApp status, Instagram bio, tables and flyers. Customers order in their browser with nothing to install.": "വാട്ട്സ്ആപ്പ് സ്റ്റാറ്റസിനും ഇൻസ്റ്റാഗ്രാം ബയോയ്ക്കും ടേബിളുകൾക്കും ഫ്ലയറുകൾക്കുമായി ഒരു ലിങ്കും QR കോഡും കിട്ടും. കസ്റ്റമർമാർ ഒന്നും ഇൻസ്റ്റാൾ ചെയ്യാതെ ബ്രൗസറിൽ ഓർഡർ ചെയ്യും.",
      "Orders arrive ready to make": "ഓർഡറുകൾ തയ്യാറാക്കാൻ പാകത്തിൽ എത്തുന്നു",
      "Each order lands as a clean WhatsApp message and on your order board, with items, address and payment method. Print a kitchen ticket if you want one.": "ഓരോ ഓർഡറും ഇനങ്ങളും വിലാസവും പേയ്മെന്റ് രീതിയും സഹിതം വ്യക്തമായ വാട്ട്സ്ആപ്പ് സന്ദേശമായും ഓർഡർ ബോർഡിലും എത്തും. വേണമെങ്കിൽ കിച്ചൻ ടിക്കറ്റ് പ്രിന്റ് ചെയ്യാം.",
      "Running every day at Chai Xpress, Ajman.": "അജ്മാനിലെ ചായ് എക്സ്പ്രസിൽ എല്ലാ ദിവസവും പ്രവർത്തിക്കുന്നു.",
      "WhatsOrder is built inside a working cafe, not a lab. Open the real menu, add a karak to your cart and see exactly what your customers would see.": "WhatsOrder നിർമിച്ചത് ലാബിലല്ല, പ്രവർത്തിക്കുന്ന ഒരു കഫേയ്ക്കുള്ളിലാണ്. യഥാർത്ഥ മെനു തുറന്ന് ഒരു കരക് കാർട്ടിലിട്ട് നിങ്ങളുടെ കസ്റ്റമർമാർ കാണുന്നത് അതേപടി കാണൂ.",
      "Order from the live menu": "ലൈവ് മെനുവിൽ ഓർഡർ ചെയ്യൂ",
      "Live now": "ഇപ്പോൾ ലൈവ്",
      "Everything a small cafe runs on, in one app.": "ഒരു ചെറിയ കഫേ നടത്താൻ വേണ്ടതെല്ലാം, ഒറ്റ ആപ്പിൽ.",
      "Ordering is the front door. Behind it is what you need to bring customers back and close the day without a notebook.": "ഓർഡറിംഗ് മുൻവാതിൽ മാത്രം. കസ്റ്റമർമാരെ തിരികെ കൊണ്ടുവരാനും നോട്ടുബുക്കില്ലാതെ ദിവസം ക്ലോസ് ചെയ്യാനും വേണ്ടത് അതിനു പിന്നിലുണ്ട്.",
      "Take orders": "ഓർഡർ എടുക്കാൻ",
      "Menu link and QR code": "മെനു ലിങ്കും QR കോഡും",
      "Delivery, pickup, car pickup and dine-in": "ഡെലിവറി, പിക്കപ്പ്, കാർ പിക്കപ്പ്, ഡൈൻ-ഇൻ",
      "Sizes, add-ons and offers": "സൈസുകൾ, ആഡ്-ഓണുകൾ, ഓഫറുകൾ",
      "Menu in English and Arabic": "ഇംഗ്ലീഷിലും അറബിയിലും മെനു",
      "Live order board with sound alerts": "ശബ്ദ അലേർട്ടുള്ള ലൈവ് ഓർഡർ ബോർഡ്",
      "Kitchen ticket printing": "കിച്ചൻ ടിക്കറ്റ് പ്രിന്റിംഗ്",
      "Counter orders entered by staff": "സ്റ്റാഫ് ചേർക്കുന്ന കൗണ്ടർ ഓർഡറുകൾ",
      "Bring customers back": "കസ്റ്റമർമാരെ തിരികെ കൊണ്ടുവരാൻ",
      "Customer list built from every order": "ഓരോ ഓർഡറിൽ നിന്നും രൂപപ്പെടുന്ന കസ്റ്റമർ ലിസ്റ്റ്",
      "New, repeat, VIP and inactive groups": "പുതിയവർ, സ്ഥിരക്കാർ, VIP, നിഷ്ക്രിയർ എന്നീ ഗ്രൂപ്പുകൾ",
      "Stamp-card loyalty": "സ്റ്റാമ്പ് കാർഡ് ലോയൽറ്റി",
      "Feedback request after each order": "ഓരോ ഓർഡറിനു ശേഷവും ഫീഡ്ബാക്ക് അഭ്യർത്ഥന",
      "AI daily recap with one move for today": "ഇന്നത്തേക്ക് ഒരു നീക്കം നിർദേശിക്കുന്ന AI പ്രതിദിന റീക്യാപ്പ്",
      "WhatsApp campaigns, coming soon": "വാട്ട്സ്ആപ്പ് ക്യാമ്പെയ്നുകൾ, ഉടൻ വരുന്നു",
      "Close the day": "ദിവസം ക്ലോസ് ചെയ്യാൻ",
      "Shift open and cash-up": "ഷിഫ്റ്റ് ഓപ്പണും ക്യാഷ്-അപ്പും",
      "Supplier pay-outs logged against the shift": "ഷിഫ്റ്റിൽ രേഖപ്പെടുത്തുന്ന സപ്ലയർ പേ-ഔട്ടുകൾ",
      "Sales reports with CSV export": "CSV എക്സ്പോർട്ടുള്ള സെയിൽസ് റിപ്പോർട്ടുകൾ",
      "Delivery-app sales recorded alongside": "ഡെലിവറി ആപ്പ് വിൽപ്പനയും ഒപ്പം രേഖപ്പെടുത്താം",
      "Customer credit accounts": "കസ്റ്റമർ ക്രെഡിറ്റ് അക്കൗണ്ടുകൾ",
      "Delivery riders assigned to orders": "ഓർഡറുകൾക്ക് ഡെലിവറി റൈഡർമാരെ നിയോഗിക്കാം",
      "Installs on your phone like an app": "ഒരു ആപ്പ് പോലെ ഫോണിൽ ഇൻസ്റ്റാൾ ചെയ്യാം",
      "A morning recap that tells you what to do": "എന്തു ചെയ്യണമെന്നു പറയുന്ന രാവിലത്തെ റീക്യാപ്പ്",
      "AI reads yesterday's sales against your usual weekday and sends one clear move for today.": "AI ഇന്നലത്തെ വിൽപ്പന നിങ്ങളുടെ സാധാരണ ദിവസവുമായി താരതമ്യം ചെയ്ത് ഇന്നത്തേക്കുള്ള ഒരു വ്യക്തമായ നീക്കം അയയ്ക്കും.",
      "Feedback tied to the exact order": "അതേ ഓർഡറുമായി ബന്ധിപ്പിച്ച ഫീഡ്ബാക്ക്",
      "Every completed order asks one question, so you can spot a bad night by item and fix it.": "പൂർത്തിയായ ഓരോ ഓർഡറും ഒരു ചോദ്യം ചോദിക്കും; മോശം രാത്രിക്കു കാരണമായ ഇനം കണ്ടെത്തി പരിഹരിക്കാം.",
      "A cash drawer that ties out": "കണക്കൊക്കുന്ന ക്യാഷ് ഡ്രോയർ",
      "Open a shift, log pay-outs as they happen, count at close. The app shows any difference straight away.": "ഷിഫ്റ്റ് തുറക്കൂ, പേ-ഔട്ടുകൾ അപ്പപ്പോൾ രേഖപ്പെടുത്തൂ, ക്ലോസിംഗിൽ എണ്ണൂ. വ്യത്യാസമുണ്ടെങ്കിൽ ആപ്പ് ഉടൻ കാണിക്കും.",
      "Same orders. You keep the margin and the customer.": "അതേ ഓർഡറുകൾ. മാർജിനും കസ്റ്റമറും നിങ്ങൾക്കു സ്വന്തം.",
      "You can keep your delivery apps for new customers. WhatsOrder is for the regulars who already know you.": "പുതിയ കസ്റ്റമർമാർക്കായി ഡെലിവറി ആപ്പുകൾ തുടരാം. WhatsOrder നിങ്ങളെ അറിയുന്ന സ്ഥിരക്കാർക്കുള്ളതാണ്.",
      "Marketplace app": "മാർക്കറ്റ്പ്ലേസ് ആപ്പ്",
      "Commission on every order": "ഓരോ ഓർഡറിലും കമ്മീഷൻ",
      "15 to 30%, forever": "15 മുതൽ 30% വരെ, എന്നും",
      "Zero, ever": "പൂജ്യം, എപ്പോഴും",
      "Who owns the customer": "കസ്റ്റമർ ആരുടേത്",
      "The platform": "പ്ലാറ്റ്ഫോമിന്റേത്",
      "You do": "നിങ്ങളുടേത്",
      "Customer history & insights": "കസ്റ്റമർ ചരിത്രവും ഉൾക്കാഴ്ചകളും",
      "Hidden from you": "നിങ്ങളിൽ നിന്നു മറച്ചത്",
      "Built in": "ബിൽറ്റ്-ഇൻ",
      "Feedback tied to each order": "ഓരോ ഓർഡറുമായും ബന്ധിച്ച ഫീഡ്ബാക്ക്",
      "No": "ഇല്ല",
      "Yes": "ഉണ്ട്",
      "Shifts, cash & vendor payouts": "ഷിഫ്റ്റ്, ക്യാഷ്, വെണ്ടർ പേയ്മെന്റുകൾ",
      "Not included": "ഉൾപ്പെടുന്നില്ല",
      "What it costs you": "നിങ്ങൾക്കുള്ള ചെലവ്",
      "A cut of all sales": "എല്ലാ വിൽപ്പനയുടെയും വിഹിതം",
      "WhatsOrder Starter": "WhatsOrder സ്റ്റാർട്ടർ",
      "Commission on orders": "ഓർഡറുകളിലെ കമ്മീഷൻ",
      "Setup help": "സെറ്റപ്പ് സഹായം",
      "Free": "സൗജന്യം",
      "First 14 days": "ആദ്യ 14 ദിവസം",
      "Due today": "ഇന്ന് അടയ്ക്കേണ്ടത്",
      "WhatsApp ordering and live order board": "വാട്ട്സ്ആപ്പ് ഓർഡറിംഗും ലൈവ് ഓർഡർ ബോർഡും",
      "Customer list, groups and stamp-card loyalty": "കസ്റ്റമർ ലിസ്റ്റ്, ഗ്രൂപ്പുകൾ, സ്റ്റാമ്പ് കാർഡ് ലോയൽറ്റി",
      "Feedback after every order": "ഓരോ ഓർഡറിനു ശേഷവും ഫീഡ്ബാക്ക്",
      "AI daily recap and sales reports": "AI പ്രതിദിന റീക്യാപ്പും സെയിൽസ് റിപ്പോർട്ടുകളും",
      "Shift cash-up and supplier pay-outs": "ഷിഫ്റ്റ് ക്യാഷ്-അപ്പും സപ്ലയർ പേ-ഔട്ടുകളും",
      "AI menu builder": "AI മെനു ബിൽഡർ",
      "Setup help on WhatsApp": "വാട്ട്സ്ആപ്പിലൂടെ സെറ്റപ്പ് സഹായം",
      "Ask a question on WhatsApp": "വാട്ട്സ്ആപ്പിൽ ഒരു ചോദ്യം ചോദിക്കൂ",
      "The questions owners ask first.": "ഉടമകൾ ആദ്യം ചോദിക്കുന്ന ചോദ്യങ്ങൾ.",
      "Still unsure about something? Message us on WhatsApp and a person will answer.": "ഇനിയും സംശയമുണ്ടോ? വാട്ട്സ്ആപ്പിൽ മെസേജ് ചെയ്യൂ; ഒരാൾ നേരിട്ട് മറുപടി തരും.",
      "How does the 14-day free trial work?": "14 ദിവസത്തെ സൗജന്യ ട്രയൽ എങ്ങനെയാണ്?",
      "What do I need to get started?": "തുടങ്ങാൻ എന്തൊക്കെ വേണം?",
      "A phone or tablet and your WhatsApp number. There are no terminals to buy. A printer is optional, for kitchen tickets and receipts.": "ഒരു ഫോണോ ടാബ്ലെറ്റോ, നിങ്ങളുടെ വാട്ട്സ്ആപ്പ് നമ്പറും. വാങ്ങേണ്ട ടെർമിനലുകളില്ല. കിച്ചൻ ടിക്കറ്റിനും രസീതിനും പ്രിന്റർ വേണമെങ്കിൽ മാത്രം.",
      "How long does setup take?": "സെറ്റപ്പിന് എത്ര സമയമെടുക്കും?",
      "The menu builder reads a photo of your menu in about two minutes. After that you check prices, add photos and share your link. Setup help is free if you want us to do it with you.": "മെനു ബിൽഡർ നിങ്ങളുടെ മെനുവിന്റെ ഫോട്ടോ ഏകദേശം രണ്ടു മിനിറ്റിൽ വായിക്കും. അതിനു ശേഷം വില പരിശോധിച്ച് ഫോട്ടോകൾ ചേർത്ത് ലിങ്ക് പങ്കിടാം. ഞങ്ങൾ കൂടെ ചെയ്തുതരണമെങ്കിൽ സെറ്റപ്പ് സഹായം സൗജന്യമാണ്.",
      "How do customers pay?": "കസ്റ്റമർമാർ എങ്ങനെ പണം നൽകും?",
      "Cash or card when the order is delivered or collected, straight to you. WhatsOrder never holds your money.": "ഓർഡർ ഡെലിവർ ചെയ്യുമ്പോഴോ വാങ്ങുമ്പോഴോ ക്യാഷായോ കാർഡായോ നേരിട്ട് നിങ്ങൾക്ക്. WhatsOrder നിങ്ങളുടെ പണം ഒരിക്കലും കൈവശം വയ്ക്കില്ല.",
      "Who delivers the orders?": "ഓർഡറുകൾ ആരാണ് ഡെലിവർ ചെയ്യുന്നത്?",
      "Your own riders or staff. You set the delivery fee, minimum order and delivery area, and you can assign a rider to each order.": "നിങ്ങളുടെ സ്വന്തം റൈഡർമാരോ സ്റ്റാഫോ. ഡെലിവറി ഫീസും മിനിമം ഓർഡറും ഡെലിവറി ഏരിയയും നിങ്ങൾ തീരുമാനിക്കും; ഓരോ ഓർഡറിനും റൈഡറെ നിയോഗിക്കാം.",
      "Can I keep my delivery apps?": "ഡെലിവറി ആപ്പുകൾ തുടരാമോ?",
      "Yes. WhatsOrder handles your direct orders and works alongside them. You can also record delivery-app sales at shift close, so the day's totals sit in one place.": "തുടരാം. WhatsOrder നിങ്ങളുടെ നേരിട്ടുള്ള ഓർഡറുകൾ കൈകാര്യം ചെയ്ത് അവയ്ക്കൊപ്പം പ്രവർത്തിക്കും. ഷിഫ്റ്റ് ക്ലോസിൽ ഡെലിവറി ആപ്പ് വിൽപ്പനയും രേഖപ്പെടുത്താം; ദിവസത്തെ മൊത്തം കണക്ക് ഒരിടത്ത് കിട്ടും.",
      "Do customers need to install an app?": "കസ്റ്റമർമാർ ആപ്പ് ഇൻസ്റ്റാൾ ചെയ്യണോ?",
      "No. They open a menu link or scan a QR code in their browser. No download, no account, no friction.": "വേണ്ട. ബ്രൗസറിൽ മെനു ലിങ്ക് തുറക്കുകയോ QR സ്കാൻ ചെയ്യുകയോ ചെയ്യുന്നു. ഡൗൺലോഡില്ല, അക്കൗണ്ടില്ല, തടസ്സമില്ല.",
      "Does WhatsOrder replace WhatsApp?": "WhatsOrder വാട്ട്സ്ആപ്പിനു പകരമാണോ?",
      "No. It works alongside WhatsApp and simply makes the orders that arrive there clean and structured. Your customers keep messaging you exactly where they already do.": "അല്ല. വാട്ട്സ്ആപ്പിനൊപ്പം പ്രവർത്തിച്ച്, അവിടെ എത്തുന്ന ഓർഡറുകൾ വൃത്തിയും ചിട്ടയുമുള്ളതാക്കുന്നു. കസ്റ്റമർമാർ പതിവുപോലെ അവിടെത്തന്നെ മെസേജ് ചെയ്യുന്നു.",
      "Who owns the customer data?": "കസ്റ്റമർ ഡാറ്റ ആരുടേതാണ്?",
      "You do. Every order adds to your own customer list, and you can export your reports as a CSV file whenever you like.": "നിങ്ങളുടേത്. ഓരോ ഓർഡറും നിങ്ങളുടെ സ്വന്തം കസ്റ്റമർ ലിസ്റ്റിൽ ചേരും; റിപ്പോർട്ടുകൾ എപ്പോൾ വേണമെങ്കിലും CSV ഫയലായി എക്സ്പോർട്ട് ചെയ്യാം.",
      "Which languages does it support?": "ഏതൊക്കെ ഭാഷകൾ പിന്തുണയ്ക്കുന്നു?",
      "Customers can read your menu in English or Arabic. This site is also available in Malayalam.": "കസ്റ്റമർമാർക്ക് മെനു ഇംഗ്ലീഷിലോ അറബിയിലോ വായിക്കാം. ഈ സൈറ്റ് മലയാളത്തിലും ലഭ്യമാണ്.",
      "Is there any commission?": "കമ്മീഷൻ ഉണ്ടോ?",
      "None. WhatsOrder is a flat monthly fee. We never take a percentage of your sales.": "ഇല്ല. WhatsOrder ഫ്ലാറ്റ് മാസവരിയാണ്. വിൽപ്പനയുടെ ശതമാനം ഞങ്ങൾ ഒരിക്കലും എടുക്കില്ല.",
      "How do I get help?": "സഹായം എങ്ങനെ കിട്ടും?",
      "Message us on WhatsApp. WhatsOrder is built in Ajman by people who run a cafe themselves.": "വാട്ട്സ്ആപ്പിൽ മെസേജ് ചെയ്യൂ. സ്വന്തമായി കഫേ നടത്തുന്നവർ അജ്മാനിൽ നിർമിച്ചതാണ് WhatsOrder.",
      "Put your menu on WhatsApp today.": "നിങ്ങളുടെ മെനു ഇന്നു തന്നെ വാട്ട്സ്ആപ്പിലാക്കൂ.",
      "Start your 14-day free trial, or message us and we'll set it up with you.": "14 ദിവസത്തെ സൗജന്യ ട്രയൽ തുടങ്ങൂ, അല്ലെങ്കിൽ മെസേജ് ചെയ്യൂ; ഞങ്ങൾ കൂടെ സെറ്റ് ചെയ്തുതരാം.",
      "Message us on WhatsApp": "വാട്ട്സ്ആപ്പിൽ മെസേജ് ചെയ്യൂ",
      "Prefer email?": "ഇമെയിൽ ആണോ ഇഷ്ടം?",
      "Commission-free WhatsApp ordering for cafes and small restaurants. Built in Ajman.": "കഫേകൾക്കും ചെറുകിട റെസ്റ്ററന്റുകൾക്കും കമ്മീഷനില്ലാത്ത വാട്ട്സ്ആപ്പ് ഓർഡറിംഗ്. അജ്മാനിൽ നിർമിച്ചത്.",
      "Restaurant jobs": "റെസ്റ്ററന്റ് ജോലികൾ",
      "Post a job": "ജോലി പോസ്റ്റ് ചെയ്യൂ",
      "Privacy": "സ്വകാര്യത",
      "WhatsApp": "വാട്ട്സ്ആപ്പ്"
    };
    var CALC = {
      en: { month: '/ month', yr: '≈ AED {v} a year back in your pocket' },
      ar: { month: '/ شهرياً', yr: '≈ AED {v} تعود إلى جيبك كل سنة' },
      ml: { month: '/ മാസം', yr: 'വർഷം ≈ AED {v} നിങ്ങളുടെ പോക്കറ്റിൽ തിരികെ' }
    };
    var DICTS = { en: {}, ar: AR, ml: ML };
    function applyLang(lang){
      if(!DICTS[lang]) lang = 'en';
      var dict = DICTS[lang];
      var walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT, null);
      var n;
      while((n = walker.nextNode())){
        var p = n.parentElement;
        if(!p || p.closest('script,style,[data-no-i18n],.lang-switch')) continue;
        if(n.__o === undefined) n.__o = n.nodeValue;
        var key = n.__o.trim();
        if(!key) continue;
        var tr = dict[key];
        n.nodeValue = tr ? n.__o.replace(key, tr) : n.__o;
      }
      document.documentElement.lang = lang;
      document.documentElement.dir = lang === 'ar' ? 'rtl' : 'ltr';
      document.body.classList.toggle('lang-ar', lang === 'ar');
      document.body.classList.toggle('lang-ml', lang === 'ml');
      document.querySelectorAll('.lang-switch button').forEach(function(b){
        b.classList.toggle('on', b.getAttribute('data-lang') === lang);
      });
      window.__woCalcI18n = CALC[lang];
      if(window.__woCalcRender) window.__woCalcRender();
      try{ localStorage.setItem('wo-lang', lang); }catch(e){}
    }
    document.querySelectorAll('.lang-switch button').forEach(function(b){
      b.addEventListener('click', function(){ applyLang(b.getAttribute('data-lang')); });
    });
    var saved = 'en';
    try{ saved = localStorage.getItem('wo-lang') || 'en'; }catch(e){}
    if(saved !== 'en') applyLang(saved);
  })();

  // feature switcher: tabs once script runs; every panel stays readable without it
  (function(){
    var sw = document.getElementById('featSwitch');
    if(!sw) return;
    var tabs = Array.prototype.slice.call(sw.querySelectorAll('[role=tab]'));
    function select(tab, focus){
      tabs.forEach(function(t){
        var on = t === tab;
        t.setAttribute('aria-selected', on ? 'true' : 'false');
        t.tabIndex = on ? 0 : -1;
        var panel = document.getElementById(t.getAttribute('aria-controls'));
        if(panel) panel.classList.toggle('on', on);
      });
      if(focus) tab.focus();
    }
    tabs.forEach(function(t, i){
      t.addEventListener('click', function(){ select(t, false); });
      t.addEventListener('keydown', function(e){
        var rtl = document.documentElement.dir === 'rtl';
        var step = null;
        if(e.key === 'ArrowRight') step = rtl ? -1 : 1;
        else if(e.key === 'ArrowLeft') step = rtl ? 1 : -1;
        else if(e.key === 'Home') step = -i;
        else if(e.key === 'End') step = tabs.length - 1 - i;
        if(step === null) return;
        e.preventDefault();
        select(tabs[(i + step + tabs.length) % tabs.length], true);
      });
    });
    sw.classList.add('ready');
  })();

  // sticky mobile bar: show once the hero buttons are off screen
  (function(){
    var bar = document.getElementById('mobileCta');
    var hero = document.querySelector('.hero-cta');
    if(!bar) return;
    if(!hero || !('IntersectionObserver' in window)){ bar.classList.add('show'); return; }
    new IntersectionObserver(function(entries){
      bar.classList.toggle('show', !entries[0].isIntersecting);
    }).observe(hero);
  })();`;

export default function LandingPage() {
  return (
    <>
      {/* A real <link> instead of a CSS @import, so fonts download in parallel with the page CSS. */}
      <link rel="preconnect" href="https://fonts.googleapis.com" />
      <link rel="preconnect" href="https://fonts.gstatic.com" crossOrigin="" />
      <link rel="stylesheet" href={landingFontsHref} precedence="default" />
      <style dangerouslySetInnerHTML={{ __html: landingStyles }} />
      <div dangerouslySetInnerHTML={{ __html: landingMarkup }} />
      <Script id="whatsorder-landing-interactions" strategy="afterInteractive">
        {landingScript}
      </Script>
    </>
  );
}
