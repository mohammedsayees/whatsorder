import type { Metadata, Viewport } from "next";
import Script from "next/script";

export const metadata: Metadata = {
  title: "WhatsOrder — Restaurant billing, staff and WhatsApp orders",
  description:
    "Manage orders, staff, expenses and shift cash-up. Get daily reports on WhatsApp. No commission. Founding offer: AED 99 a month for your first year. Free for 14 days.",
  applicationName: "WhatsOrder",
};

export const viewport: Viewport = {
  themeColor: "#fcfdfc",
  width: "device-width",
  initialScale: 1,
};

const landingFontsHref =
  "https://fonts.googleapis.com/css2?family=Geist:wght@400;500;600&family=Geist+Mono:wght@400;500&family=IBM+Plex+Sans+Arabic:wght@400;500;600&family=Noto+Sans+Malayalam:wght@400;500;600&display=swap";

const landingStyles = String.raw`/* Hallmark · shape: Proof Sheets (custom direction, owner.com as the user's structural and tonal reference) · genre: modern-minimal · theme: custom (by request) · redesign: full · job: sign up
 * hero: Corridor over a wide panel · nav: three-part bar, four real destinations · footer: mast · imagery: real product screens from Chai Xpress, the product built where a capture would show private data · signature: a WhatsApp chat turning into a kitchen ticket on the brand-green panel
 * axes: light/grotesk-sans/green · posture: committed · contrast: pass · fold: pass · v2.0.0 */
/* Hallmark · pre-emit critique: P4 H5 E4 S4 R4 V3 · weakest: V, the user asked for owner.com's feel; kept it WhatsOrder's own with the logo's greens, the chat-to-ticket signature and the commission calculator */
/* Hallmark · waive 37 · Arabic and Malayalam faces load only for the AR and ML language switch, never in running use beside Geist */
/* Hallmark · waive 47b · one route between the chat and the ticket inside a single panel, no device frame, the product's own order ticket */
/* Hallmark · waive 84 · the order board and shift slip hold real customer orders and cash; a capture would publish private data, so they are built with sample values */
/* Hallmark · dropped #stage · the reveal script it served is gone; the hero no longer hides content at rest (62) */
/* Hallmark · dropped the tracked label "For cafes and small restaurants in the UAE" above the headline · 54 names it · kept as the line under the actions */
/* Hallmark · reworded "Same orders. You keep the margin — and the customer." to "Same orders. You keep the margin and the customer." · 19 names the dash */
/* Hallmark · reworded "15–30%, forever" to "15 to 30%, forever" · 19 names the dash */
/* Hallmark · reworded "browser — no download" to "browser. No download" · 19 names the dash */
/* Hallmark · reworded "Monthly orders you move to direct" to "Monthly sales you move to direct" · the label sat over an AED amount */
/* Hallmark · dropped "Founding offer · first 50 restaurants" in the receipt head · 63 names the dot · the same offer reads as the full sentence there */
/* Hallmark · waive 79 · the hero's brand panel starts at 732px inside the first screen; the linter measures the centred text block above it */
/* Hallmark · waive 59 · the figures strip reads as the hero's foot, 64px under the brand panel; every other gap is 112px or more */
/* Hallmark · dismissed 72 · the reported overflow is the answer inside a closed FAQ item, hidden until opened */
/* Hallmark · waive 80 · the five drifting strokes on the green panels are an aria-hidden line texture under the content, not a drawing of an object */
/* Hallmark · waive 3 · the three explanation rows under the upsell diagram carry small icon tiles beside the head, as on the reference site the owner chose */
/* Hallmark · waive 42 · nav and footer list grouped real destinations (outcomes, company, support), the reference site's chrome by the owner's request */
/* Hallmark · motion: one hero loop (the order arriving, 9s, visible pause control, stops off screen), one ambient drift of the panel lines (24s), one sequence per feature tab on open; every element is visible at rest and with scripting off */
/* Hallmark · note 46a · the proof cards state what the product does in its own voice; no quote, name or figure is attributed to a customer */
:root {
  color-scheme: light;
  --space-3xs: 2px; --space-2xs: 4px; --space-xs: 8px; --space-sm: 12px; --space-md: 16px; --space-lg: 24px; --space-xl: 40px; --space-2xl: 64px; --space-3xl: 96px; --space-4xl: 144px;
  --text-xs: 0.8125rem; --text-sm: 0.875rem; --text-md: 1rem; --text-lg: 1.25rem; --text-xl: 1.5625rem; --text-2xl: 1.953rem; --text-3xl: 2.441rem;
  --text-display: clamp(2.75rem, 5vw + 0.5rem, 5.25rem); --text-display-s: clamp(2.25rem, 4vw + 0.5rem, 4rem);
  --text-section: clamp(2rem, 2.6vw + 1rem, 3.5rem); --text-title: clamp(1.25rem, 0.75vw + 0.875rem, 1.625rem); --text-lead: clamp(1.125rem, 0.4vw + 1rem, 1.375rem);
  --ease-out: cubic-bezier(0.16, 1, 0.3, 1); --dur-micro: 120ms; --dur-short: 220ms;
  --container: 1312px; --gutter: 64px; --gap-columns: 24px; --section-gap-s: 112px; --section-gap: 144px;
  --z-sticky: 200; --z-sticky-nav: 300;
  /* palette from the WhatsOrder mark: the bubble green and the cloche pine */
  --color-paper: oklch(99.4% 0.002 150); --color-sand: oklch(96.6% 0.008 75); --color-sand-2: oklch(93.5% 0.012 75); --color-line: oklch(80% 0.014 75);
  --color-ink: oklch(22% 0.012 160); --color-ink-2: oklch(34% 0.012 160); --color-muted: oklch(47% 0.012 160); --color-rule: oklch(91% 0.006 150);
  --color-pine: oklch(28% 0.05 160); --color-pine-2: oklch(34% 0.07 155); --color-brand: oklch(67% 0.16 148); --color-brand-lite: oklch(84% 0.12 148); --color-brand-deep: oklch(47% 0.13 148);
  --color-mint: oklch(95% 0.035 150); --color-mint-2: oklch(90% 0.06 150); --color-ok: oklch(46% 0.12 150);
  --color-on-pine: oklch(98.5% 0.004 150); --color-on-pine-muted: oklch(93% 0.025 150);
  --color-loss: oklch(52% 0.17 28); --color-focus: oklch(52% 0.15 150); --color-focus-on-dark: oklch(90% 0.12 140);
  --font-display: "Geist", ui-sans-serif, system-ui, sans-serif; --font-body: "Geist", ui-sans-serif, system-ui, sans-serif; --font-outlier: "Geist Mono", ui-monospace, monospace;
  --font-ar: "IBM Plex Sans Arabic", ui-sans-serif, system-ui, sans-serif; --font-ml: "Noto Sans Malayalam", ui-sans-serif, system-ui, sans-serif;
  --radius-sheet: 32px; --radius-card: 24px; --radius-sm: 14px; --radius-pill: 999px;
  --shadow-card: 0 1px 2px oklch(22% 0.012 160 / 0.06), 0 18px 40px -24px oklch(22% 0.012 160 / 0.3);
  --shadow-float: 0 2px 6px oklch(22% 0.012 160 / 0.08), 0 30px 60px -30px oklch(22% 0.012 160 / 0.45);
  --grad-brand: radial-gradient(80% 120% at 100% 0%, var(--color-brand-deep) 0%, var(--color-pine-2) 50%, var(--color-pine) 90%);
  --tracking-display: -0.045em; --nav-h: 72px;
}
*, *::before, *::after { box-sizing: border-box; }
html, body { overflow-x: clip; }
html { scroll-padding-top: calc(var(--nav-h) + var(--space-lg)); }
body { margin: 0; background: var(--color-paper); color: var(--color-ink); font-family: var(--font-body); font-size: var(--text-md); line-height: 1.55; -webkit-font-smoothing: antialiased; }
::selection { background: var(--color-mint-2); color: var(--color-ink); }
:focus-visible { outline: 2px solid var(--color-focus); outline-offset: 3px; }
a { color: inherit; text-decoration-thickness: 1px; text-underline-offset: 0.16em; }
h1, h2, h3 { margin: 0; font-family: var(--font-display); font-weight: 600; font-synthesis: none; letter-spacing: var(--tracking-display); line-height: 1.04; overflow-wrap: break-word; min-width: 0; text-wrap: balance; }
h1 { font-size: var(--text-display); line-height: 1.0; }
h2 { max-width: 22ch; font-size: var(--text-section); }
h3 { max-width: 40ch; font-size: var(--text-title); line-height: 1.2; letter-spacing: -0.025em; }
p { margin: 0; text-wrap: pretty; }
ul, ol { margin: 0; padding: 0; list-style: none; }
img { max-width: 100%; height: auto; display: block; }
svg { display: block; }
button, input { font: inherit; }
.container { width: 100%; max-width: calc(var(--container) + 2 * var(--gutter)); margin-inline: auto; padding-inline: var(--gutter); }
.num { font-family: var(--font-outlier); font-variant-numeric: tabular-nums; }
.visually-hidden { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.lead { font-size: var(--text-lead); line-height: 1.45; color: var(--color-muted); max-width: 46ch; }

/* ---------- pill buttons ---------- */
.btn { display: inline-flex; align-items: center; justify-content: center; gap: var(--space-xs); min-height: 48px; padding: 0 var(--space-lg); border: 1px solid transparent; border-radius: var(--radius-pill); background: var(--color-sand); color: var(--color-ink); font-weight: 500; text-decoration: none; white-space: nowrap; cursor: pointer; transition: background-color var(--dur-micro) var(--ease-out), transform var(--dur-micro) var(--ease-out); }
.btn:hover { background: var(--color-sand-2); }
.btn:active { transform: translateY(1px); }
.btn--primary { background: var(--color-pine); color: var(--color-on-pine); }
.btn--primary:hover { background: var(--color-pine-2); }
.btn--light { background: var(--color-paper); color: var(--color-ink); }
.btn--light:hover { background: var(--color-mint); }
.btn--ghost-dark { background: oklch(100% 0 0 / 0.14); color: var(--color-on-pine); }
.btn--ghost-dark:hover { background: oklch(100% 0 0 / 0.22); }
.btn .wa { width: 18px; height: 18px; color: var(--color-ok); flex: 0 0 auto; }
.btn--ghost-dark .wa { color: var(--color-brand-lite); }
.btn--lg { min-height: 52px; padding: 0 var(--space-xl); font-size: 1.0625rem; }

/* ---------- nav ---------- */
.site-head { position: sticky; top: 0; z-index: var(--z-sticky-nav); background: color-mix(in oklab, var(--color-paper) 92%, transparent); backdrop-filter: blur(12px); }
.nav { display: grid; grid-template-columns: auto 1fr auto; align-items: center; gap: var(--space-lg); min-height: var(--nav-h); }
.brand { display: inline-flex; align-items: center; gap: var(--space-xs); font-family: var(--font-display); font-weight: 600; font-size: var(--text-lg); letter-spacing: -0.03em; text-decoration: none; white-space: nowrap; }
.brand img { width: 34px; height: 34px; }
.nav-links { display: flex; justify-content: center; gap: var(--space-xl); font-size: 0.9375rem; font-weight: 500; }
.nav-links a { text-decoration: none; color: var(--color-ink-2); white-space: nowrap; }
.nav-links a:hover { color: var(--color-ink); text-decoration: underline; }
.nav-cta { display: flex; align-items: center; gap: var(--space-xs); }
.nav-cta .btn { min-height: 44px; padding: 0 var(--space-md); }
.lang-switch { display: inline-flex; gap: var(--space-3xs); padding: var(--space-3xs); border-radius: var(--radius-pill); background: var(--color-sand); }
.lang-switch button { min-height: 38px; padding: 0 var(--space-sm); border: 0; border-radius: var(--radius-pill); background: transparent; color: var(--color-muted); font-size: var(--text-sm); font-weight: 500; cursor: pointer; white-space: nowrap; }
.lang-switch button:hover { color: var(--color-ink); }
.lang-switch button.on { background: var(--color-paper); color: var(--color-ink); box-shadow: 0 1px 3px oklch(22% 0.012 160 / 0.12); }
@media (max-width: 78rem) { .nav-links { gap: var(--space-lg); } .nav-cta .btn:not(.btn--primary) { display: none; } }
@media (max-width: 82rem) { .lang-ml .nav-links { gap: var(--space-sm); font-size: 0.875rem; } .nav-cta .btn { white-space: nowrap; } }
@media (max-width: 75rem) { .nav-links { display: none; } .nav { grid-template-columns: 1fr auto; } }
.cta-short, .menu-lang { display: none; }
@media (max-width: 22.5rem) { body.lang-ml .nav-cta a.nav-start { padding-inline: var(--space-xs); } body.lang-ml .brand { font-size: 0.9375rem; } }
@media (max-width: 40rem) { .nav-cta .lang-switch { display: none; } .nav-start { padding: 0 var(--space-sm); white-space: nowrap; } body.lang-ml .nav-cta .nav-start, body.lang-ar .nav-cta .nav-start { white-space: nowrap; line-height: 1; padding-block: 0; } body.lang-ml .nav-cta a.nav-start { font-size: var(--text-xs); } .nav-start .cta-long { display: none; } .nav-start .cta-short { display: inline; } .menu-lang { display: flex; align-items: center; justify-content: space-between; gap: var(--space-sm); padding-block: var(--space-sm) var(--space-md); border-bottom: 1px solid var(--color-rule); } .menu-lang .lang-switch button { min-height: 44px; } .menu-lang-label { font-weight: 600; } .nav { gap: var(--space-sm); } .brand { font-size: var(--text-md); gap: var(--space-2xs); } .brand img { width: 28px; height: 28px; } .lang-switch button { padding: 0 var(--space-xs); } }

/* ---------- hero (centred head over a wide brand panel) ---------- */
.hero { padding-block: var(--space-2xl) 0; text-align: center; }
.hero-copy { display: grid; grid-template-columns: minmax(0, 1fr); justify-items: center; gap: var(--space-lg); }
.hero-copy > * { max-width: 100%; }
.hero h1 { max-width: 16ch; }
.hero h1 span { display: block; }
.hero .lead { max-width: 52ch; }
.hero-chip { display: inline-flex; align-items: center; gap: var(--space-xs); min-height: 36px; padding: 0 var(--space-md); border-radius: var(--radius-pill); background: var(--color-mint); color: var(--color-pine); font-size: var(--text-sm); font-weight: 500; text-decoration: none; }
.hero-chip:hover { background: var(--color-mint-2); }
.hero-chip svg { width: 16px; height: 16px; color: var(--color-ok); }
.hero-cta { display: flex; flex-wrap: wrap; justify-content: center; gap: var(--space-sm); }
.hero-terms { display: grid; gap: var(--space-3xs); font-size: var(--text-sm); color: var(--color-muted); }

.stagepanel { margin: var(--space-2xl) 0 0; position: relative; border-radius: var(--radius-sheet); background: var(--grad-brand); overflow: hidden; padding: var(--space-3xl) var(--space-2xl) var(--space-2xl); display: grid; grid-template-columns: minmax(0, 340px) 64px minmax(0, 360px); justify-content: center; align-items: center; gap: var(--space-lg); text-align: start; }
.stagepanel figcaption { z-index: 1; position: absolute; inset-inline: 0; bottom: var(--space-md); text-align: center; font-size: var(--text-sm); color: var(--color-on-pine-muted); }
.chat, .ticket { position: relative; border-radius: var(--radius-card); background: var(--color-paper); box-shadow: var(--shadow-float); overflow: hidden; }
.chat-head { display: flex; align-items: center; gap: var(--space-xs); padding: var(--space-sm) var(--space-md); background: var(--color-pine); color: var(--color-on-pine); font-size: var(--text-sm); font-weight: 500; }
.chat-head .ava { width: 26px; height: 26px; border-radius: 50%; display: grid; place-items: center; background: var(--color-brand); color: var(--color-pine); font-size: var(--text-xs); font-weight: 600; }
.chat-body { display: grid; gap: var(--space-xs); padding: var(--space-md); background: var(--color-sand); }
.bubble { max-width: 88%; padding: var(--space-xs) var(--space-sm); border-radius: var(--radius-sm); font-size: var(--text-sm); line-height: 1.4; background: var(--color-paper); justify-self: start; border-start-start-radius: 4px; box-shadow: 0 1px 1px oklch(22% 0.012 160 / 0.06); }
.bubble.out { justify-self: end; background: var(--color-mint-2); border-start-start-radius: var(--radius-sm); border-start-end-radius: 4px; }
.bubble time { display: block; margin-top: var(--space-3xs); text-align: end; font-size: var(--text-xs); color: var(--color-muted); }
.route { position: relative; z-index: 1; width: 56px; height: 56px; border-radius: 50%; background: var(--color-paper); color: var(--color-pine); display: grid; place-items: center; box-shadow: var(--shadow-card); justify-self: center; }
.route svg { width: 24px; height: 24px; }
[dir=rtl] .route svg { transform: scaleX(-1); }
.ticket-head { display: flex; justify-content: space-between; align-items: center; gap: var(--space-sm); padding: var(--space-md) var(--space-lg) 0; font-size: var(--text-sm); color: var(--color-muted); }
.ticket-no { padding: var(--space-2xs) var(--space-lg) var(--space-sm); font-family: var(--font-display); font-weight: 600; font-size: 2.75rem; line-height: 1; letter-spacing: -0.04em; }
.ticket-rows { padding: 0 var(--space-lg); }
.ticket-rows > div { display: flex; justify-content: space-between; gap: var(--space-sm); padding: var(--space-xs) 0; border-top: 1px solid var(--color-rule); font-size: var(--text-sm); }
.ticket-rows .qty { color: var(--color-muted); }
.ticket-meta { display: grid; gap: var(--space-2xs); margin: 0 var(--space-lg); padding: var(--space-xs) 0; border-top: 1px solid var(--color-rule); font-size: var(--text-sm); color: var(--color-muted); }
.ticket-meta div { display: flex; gap: var(--space-xs); align-items: center; }
.ticket-meta svg { width: 14px; height: 14px; flex: 0 0 auto; color: var(--color-ink); }
.ticket-total { display: flex; justify-content: space-between; margin: 0 var(--space-lg); padding: var(--space-sm) 0; border-top: 2px solid var(--color-ink); font-weight: 600; }
.ticket-foot { padding: 0 var(--space-lg) var(--space-lg); }
.chip { display: inline-flex; align-items: center; gap: var(--space-2xs); min-height: 28px; padding: 0 var(--space-sm); border-radius: var(--radius-pill); font-size: var(--text-sm); font-weight: 500; white-space: nowrap; }
.chip--ok { background: var(--color-mint); color: var(--color-ok); }
.chip--ok svg { width: 14px; height: 14px; }

/* ---------- figures ---------- */
.figures-sec { padding-block: var(--space-2xl) 0; }
.facts { margin: 0; display: grid; grid-template-columns: repeat(4, minmax(0, 1fr)); gap: var(--gap-columns); }
.facts > div { padding: var(--space-lg) var(--space-lg) var(--space-xl); border-radius: var(--radius-card); background: var(--color-sand); }
.facts dt { font-family: var(--font-display); font-weight: 600; font-size: var(--text-display-s); line-height: 1; letter-spacing: -0.045em; }
.facts dd { margin: var(--space-sm) 0 0; color: var(--color-muted); max-width: 24ch; }

/* ---------- proof ---------- */
.proof-sec { padding-block: var(--section-gap-s) 0; }
.split { display: grid; grid-template-columns: minmax(0, 6fr) minmax(0, 6fr); gap: 0; border-radius: var(--radius-sheet); background: var(--color-sand); overflow: hidden; }
.photo { margin: 0; position: relative; min-height: 460px; }
.photo img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.place-copy { display: grid; gap: var(--space-lg); justify-items: start; align-content: center; padding: var(--space-2xl); }
.place-copy p { color: var(--color-muted); max-width: 44ch; font-size: var(--text-lead); line-height: 1.45; }
.live-row { display: flex; flex-wrap: wrap; align-items: center; gap: var(--space-md); }
.live { display: inline-flex; align-items: center; gap: var(--space-xs); font-size: var(--text-sm); font-weight: 500; color: var(--color-ok); }
.samples { margin-top: var(--gap-columns); display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--gap-columns); }
.sample { margin: 0; position: relative; min-height: 380px; aspect-ratio: auto; border-radius: var(--radius-card); overflow: hidden; display: grid; align-content: end; background: var(--color-pine); color: var(--color-on-pine); }
.sample img { position: absolute; inset: 0; width: 100%; height: 100%; object-fit: cover; }
.sample::after { content: ""; position: absolute; inset: 0; background: linear-gradient(180deg, transparent 30%, oklch(18% 0.02 160 / 0.86) 100%); }
.sample.ui { background: var(--color-sand); }
.sample.ui img { object-position: top left; }
.sample.ui::after { background: linear-gradient(180deg, transparent 20%, oklch(22% 0.04 160 / 0.9) 70%); }
.sample > div { position: relative; z-index: 1; padding: var(--space-lg); display: grid; gap: var(--space-xs); }
.sample .benefit { margin: 0; font-family: var(--font-display); font-weight: 600; font-size: var(--text-xl); line-height: 1.3; letter-spacing: -0.03em; }
.sample figcaption { font-size: var(--text-sm); }

/* outcome cards (owner-style showcase) */
.card-title { font-family: var(--font-display); font-weight: 600; font-size: clamp(1.6rem, 1.6vw + 1rem, 2.5rem); line-height: 1.1; letter-spacing: -0.035em; max-width: 18ch; margin-bottom: var(--space-sm); }
#panel-orders { background: linear-gradient(160deg, var(--color-mint) 0%, var(--color-paper) 70%); }
#panel-upsize { background: var(--grad-brand); color: var(--color-on-pine); }
#panel-upsize .ticks li::before { background-color: oklch(100% 0 0 / 0.16); background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23b9efc8' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 12.5 4 4 8-9'/%3E%3C/svg%3E"); }
#panel-upsize :focus-visible { outline-color: var(--color-focus-on-dark); }
#panel-back { background: var(--color-paper); }
#panel-close { background: linear-gradient(160deg, var(--color-sand-2) 0%, var(--color-paper) 75%); }
.text-link { justify-self: start; font-weight: 600; text-underline-offset: 0.2em; }
.switch-nav { display: flex; justify-content: center; gap: var(--space-sm); margin-top: var(--space-lg); }
.switch:not(.ready) .switch-nav { display: none; }
.sw-btn { width: 52px; height: 52px; border-radius: 50%; border: 0; background: var(--color-sand-2); color: var(--color-ink); display: grid; place-items: center; cursor: pointer; }
.sw-btn:hover { background: var(--color-mint-2); }
.sw-btn svg { width: 22px; height: 22px; }
[dir=rtl] .sw-btn svg { transform: scaleX(-1); }
.upsize-ui { background: var(--color-sand); max-width: 460px; justify-self: center; width: 100%; }
.mini-item { display: grid; grid-template-columns: 1fr auto auto; align-items: center; gap: var(--space-sm); padding: var(--space-md); border-radius: var(--radius-sm); background: var(--color-paper); color: var(--color-ink); box-shadow: var(--shadow-card); }
.mi-name { font-weight: 600; }
.mini-item .num { color: var(--color-muted); font-size: var(--text-sm); }
.mi-head { color: var(--color-ink); font-weight: 600; margin-top: var(--space-xs); }
.mi-add { width: 36px; height: 36px; border-radius: 50%; display: grid; place-items: center; background: var(--color-pine); color: var(--color-on-pine); font-size: 1.25rem; line-height: 1; }
.mini-item.pick { box-shadow: 0 0 0 2px var(--color-brand), var(--shadow-card); }

/* checkout upsell diagram */
#upsell .sec-head h2 { max-width: 18ch; }
.pairing { margin: 0 auto var(--space-2xl); max-width: 720px; padding: var(--space-2xl) var(--space-xl); border-radius: var(--radius-sheet); background: var(--color-sand); display: grid; justify-items: center; }
.pair-src { display: grid; grid-template-columns: 1fr auto auto; align-items: center; gap: var(--space-md); width: min(100%, 420px); padding: var(--space-md) var(--space-lg); border-radius: var(--radius-card); background: var(--color-paper); box-shadow: var(--shadow-float); }
.pair-src .num { color: var(--color-muted); }
.pair-lines { width: 66.6%; height: 72px; overflow: visible; }
.pair-lines path { fill: none; stroke: var(--color-line); stroke-width: 2; stroke-dasharray: 5 6; vector-effect: non-scaling-stroke; }
.pair-lines path.win { stroke: var(--color-ok); stroke-dasharray: none; stroke-width: 2.5; }
.pair-row { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--space-md); width: 100%; }
.pair-opt { display: grid; justify-items: center; gap: var(--space-xs); padding: var(--space-md) var(--space-sm); border-radius: var(--radius-card); background: var(--color-paper); text-align: center; opacity: 0.55; }
.pair-opt.win { opacity: 1; box-shadow: 0 0 0 2px var(--color-brand), var(--shadow-card); }
.pair-tag { display: inline-flex; align-items: center; gap: var(--space-2xs); padding: var(--space-3xs) var(--space-sm); border-radius: var(--radius-pill); background: var(--color-mint); color: var(--color-ok); font-size: var(--text-sm); font-weight: 600; }
.pair-tag svg { width: 14px; height: 14px; }
.pair-x { width: 24px; height: 24px; border-radius: 50%; display: grid; place-items: center; background: oklch(93% 0.04 28); color: var(--color-loss); font-weight: 600; }
.why { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--space-xl); max-width: 1100px; margin: 0 auto; }
.why li { display: grid; grid-template-columns: 52px 1fr; gap: var(--space-md); align-items: start; }
.why-ic { width: 52px; height: 52px; border-radius: var(--radius-sm); background: var(--color-sand); display: grid; place-items: center; }
.why-ic svg { width: 24px; height: 24px; }
.why h3 { margin-bottom: var(--space-xs); }
.why p { color: var(--color-muted); }

/* daily coach */
#coach { scroll-margin-top: var(--nav-h); }
.coach-grid { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 6fr); gap: var(--space-3xl); align-items: center; }
.coach-phone { margin: 0; justify-self: center; width: min(100%, 400px); border-radius: 32px; background: var(--color-paper); box-shadow: var(--shadow-float); overflow: hidden; }
.coach-head { display: flex; align-items: center; gap: var(--space-sm); padding: var(--space-md) var(--space-lg); background: var(--color-pine); color: var(--color-on-pine); }
.coach-head .ava { width: 38px; height: 38px; border-radius: 50%; background: var(--color-paper); display: grid; place-items: center; }
.coach-head b { display: block; font-size: var(--text-md); }
.coach-head small { display: block; font-size: var(--text-xs); color: var(--color-on-pine-muted); }
.coach-chat { padding: var(--space-lg) var(--space-md); background: var(--color-sand); }
.coach-msg { border-radius: var(--radius-sm); border-start-start-radius: 4px; background: var(--color-paper); padding: var(--space-md); display: grid; gap: var(--space-xs); font-size: var(--text-sm); line-height: 1.5; box-shadow: 0 1px 2px oklch(22% 0.012 160 / 0.08); }
.coach-msg p { margin: 0; }
.coach-msg b { font-weight: 600; }
.cm-title { font-weight: 600; color: var(--color-ok); }
.cm-sub { font-weight: 600; margin-top: var(--space-2xs) !important; }
.coach-msg ol { margin: 0; padding-inline-start: 1.2em; display: grid; gap: var(--space-2xs); list-style: decimal; }
.coach-msg time { justify-self: end; font-size: var(--text-xs); color: var(--color-muted); }
.coach-phone figcaption { padding: var(--space-sm) var(--space-lg); font-size: var(--text-xs); color: var(--color-muted); text-align: center; background: var(--color-sand); }
.coach-copy { display: grid; gap: var(--space-lg); justify-items: start; }
.coach-copy h2 { max-width: 16ch; }
.why--stack { grid-template-columns: minmax(0, 1fr); gap: var(--space-lg); margin: 0; }
.coach-note { font-weight: 600; color: var(--color-ok); }
#coach .why-ic { background: var(--color-paper); }
@media (max-width: 60rem) { .coach-copy { order: -1; } }

/* real product screens */
.photo.screen { display: grid; place-items: center; padding: var(--space-xl); background: var(--grad-brand); }
.photo.screen img { position: static; width: auto; height: auto; max-width: 100%; max-height: 520px; border-radius: 28px; box-shadow: var(--shadow-float); }
.panel-visual.screens { align-items: start; }
.phone-shot { margin: 0; display: grid; gap: var(--space-sm); justify-items: center; }
.phone-shot img { width: 100%; aspect-ratio: 3 / 4; object-fit: cover; object-position: top; border-radius: var(--radius-card); background: var(--color-paper); box-shadow: var(--shadow-card); }
.phone-shot figcaption { font-size: var(--text-sm); font-weight: 500; color: var(--color-muted); }
.shot.wide { grid-column: 1 / -1; }
.shot-img { width: 100%; height: auto; border-radius: var(--radius-card); background: var(--color-paper); box-shadow: var(--shadow-card); }

/* ---------- money (green sheet) ---------- */
.money { position: relative; overflow: hidden; margin-top: var(--section-gap-s); background: var(--grad-brand); color: var(--color-on-pine); padding-block: var(--section-gap-s) calc(var(--section-gap-s) + var(--radius-sheet)); border-radius: var(--radius-sheet) var(--radius-sheet) 0 0; }
.money :focus-visible { outline-color: var(--color-focus-on-dark); }
.money .lead { color: var(--color-on-pine-muted); }
.money-grid { display: grid; grid-template-columns: minmax(0, 6fr) minmax(0, 6fr); gap: var(--space-2xl); align-items: center; }
.money-head { display: grid; gap: var(--space-lg); }
.calc-control { margin-top: var(--space-lg); display: grid; gap: var(--space-sm); }
.calc-control label { font-weight: 500; color: var(--color-on-pine-muted); }
.bignum { font-family: var(--font-display); font-weight: 600; font-size: var(--text-display-s); line-height: 1; letter-spacing: -0.045em; font-variant-numeric: tabular-nums; }
.bignum small { font-family: var(--font-body); font-size: var(--text-md); font-weight: 400; letter-spacing: 0; color: var(--color-on-pine-muted); }
input[type=range] { width: 100%; height: 44px; margin: 0; background: transparent; -webkit-appearance: none; appearance: none; cursor: pointer; }
input[type=range]::-webkit-slider-runnable-track { height: 6px; border-radius: 3px; background: oklch(100% 0 0 / 0.25); }
input[type=range]::-moz-range-track { height: 6px; border-radius: 3px; background: oklch(100% 0 0 / 0.25); }
input[type=range]::-webkit-slider-thumb { -webkit-appearance: none; width: 28px; height: 28px; margin-top: -11px; border-radius: 50%; background: var(--color-paper); border: 0; box-shadow: 0 2px 8px oklch(18% 0.02 160 / 0.4); }
input[type=range]::-moz-range-thumb { width: 28px; height: 28px; border-radius: 50%; background: var(--color-paper); border: 0; }
input[type=range]:focus-visible { outline: 2px solid var(--color-focus-on-dark); outline-offset: 4px; }
.rng-scale { display: flex; justify-content: space-between; font-size: var(--text-sm); color: var(--color-on-pine-muted); }
.calc-notes { display: grid; gap: var(--space-2xs); margin-top: var(--space-sm); font-size: var(--text-sm); color: var(--color-on-pine-muted); max-width: 52ch; }
.sheet { background: var(--color-paper); color: var(--color-ink); border-radius: var(--radius-card); padding: var(--space-xl); box-shadow: var(--shadow-float); }
.brk { display: flex; justify-content: space-between; align-items: baseline; gap: var(--space-md); padding: var(--space-md) 0; border-bottom: 1px solid var(--color-rule); }
.brk .k { color: var(--color-muted); max-width: 30ch; }
.brk .v { font-variant-numeric: tabular-nums; font-size: var(--text-lg); font-weight: 600; white-space: nowrap; }
.brk.bad .v { color: var(--color-loss); }
.keep { margin-top: var(--space-lg); padding: var(--space-lg); border-radius: var(--radius-sm); background: var(--color-mint); color: var(--color-pine); display: grid; gap: var(--space-2xs); }
.keep .k { font-weight: 500; }
.keep .v { font-family: var(--font-display); font-weight: 600; font-size: var(--text-display-s); line-height: 1; letter-spacing: -0.045em; font-variant-numeric: tabular-nums; }
.keep .yr { font-size: var(--text-sm); }

/* ---------- sheets that follow the green ---------- */
.sheet-sec { position: relative; background: var(--color-paper); border-radius: var(--radius-sheet) var(--radius-sheet) 0 0; margin-top: calc(var(--radius-sheet) * -1); padding-block: var(--section-gap-s); }
.sheet-sec.sand { background: var(--color-sand); }
.sec-head { display: grid; gap: var(--space-md); margin-bottom: var(--space-xl); }
.sec-head.center { justify-items: center; text-align: center; }
.sec-head.center h2 { max-width: 20ch; }

/* steps */
.steps { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--gap-columns); counter-reset: step; }
.steps li { counter-increment: step; border-radius: var(--radius-card); background: var(--color-sand); padding: var(--space-xl); display: grid; gap: var(--space-sm); align-content: start; min-height: 280px; }
.steps li::before { content: counter(step); width: 48px; height: 48px; border-radius: 50%; display: grid; place-items: center; background: var(--color-pine); color: var(--color-on-pine); font-family: var(--font-display); font-weight: 600; font-size: var(--text-lg); margin-bottom: var(--space-lg); }
.steps p { color: var(--color-muted); max-width: 38ch; }

/* features (underline tabs over one panel) */
.seg { display: flex; flex-wrap: wrap; gap: var(--space-xl); margin-bottom: var(--space-lg); border-bottom: 1px solid var(--color-rule); }
.seg button { min-height: 48px; padding: 0; border: 0; border-bottom: 2px solid transparent; margin-bottom: -1px; background: transparent; color: var(--color-muted); font-size: var(--text-lg); font-weight: 500; letter-spacing: -0.02em; cursor: pointer; white-space: nowrap; }
.seg button:hover { color: var(--color-ink); }
.seg button[aria-selected=true] { color: var(--color-ink); border-bottom-color: var(--color-ink); }
.switch:not(.ready) .seg { display: none; }
.switch.ready .panel:not(.on) { display: none; }
.panel-title { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); white-space: nowrap; }
.switch:not(.ready) .panel-title { position: static; width: auto; height: auto; clip-path: none; font-size: var(--text-sm); color: var(--color-muted); }
.panel { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: var(--space-2xl); align-items: center; padding: var(--space-2xl); border-radius: var(--radius-sheet); background: var(--color-paper); min-height: 520px; }
.panel + .panel { margin-top: var(--gap-columns); }
.switch.ready .panel + .panel { margin-top: 0; }
.panel-list { display: grid; gap: var(--space-md); align-content: start; }
.ticks li { position: relative; padding: var(--space-xs) 0 var(--space-xs) var(--space-xl); }
.ticks li::before { content: ""; position: absolute; inset-inline-start: 0; top: 0.55em; width: 20px; height: 20px; border-radius: 50%; background: var(--color-mint-2) url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%231f6b3f' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 12.5 4 4 8-9'/%3E%3C/svg%3E") center / 14px no-repeat; }
[dir=rtl] .ticks li { padding: var(--space-xs) var(--space-xl) var(--space-xs) 0; }
.ticks li.is-soon { color: var(--color-muted); }
.ticks li.is-soon::before { background-color: var(--color-sand-2); }
.panel-visual { display: grid; gap: var(--gap-columns); grid-template-columns: repeat(2, minmax(0, 1fr)); }
.panel-visual.one { grid-template-columns: minmax(0, 1fr); }
.shot { margin: 0; display: grid; gap: var(--space-md); align-content: start; }
.shot-ui { border-radius: var(--radius-card); background: var(--color-sand); padding: var(--space-lg); min-height: 280px; display: grid; align-content: center; gap: var(--space-sm); }
.shot figcaption { display: grid; gap: var(--space-2xs); }
.shot figcaption p { color: var(--color-muted); max-width: 44ch; }
.msg { border-radius: var(--radius-sm); background: var(--color-paper); padding: var(--space-sm) var(--space-md); font-size: var(--text-sm); line-height: 1.5; max-width: 92%; box-shadow: 0 1px 2px oklch(22% 0.012 160 / 0.08); }
.msg.out { justify-self: end; background: var(--color-mint-2); box-shadow: none; }
.msg b { font-weight: 600; }
.msg-head { display: block; font-weight: 600; color: var(--color-ok); margin-bottom: var(--space-2xs); }
.tally { justify-self: start; }
.cols { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--space-sm); }
.col-h { margin: 0 0 var(--space-xs); font-size: var(--text-sm); font-weight: 600; color: var(--color-muted); display: flex; justify-content: space-between; }
.mini { border-radius: var(--radius-sm); background: var(--color-paper); padding: var(--space-sm); font-size: var(--text-sm); display: grid; gap: var(--space-3xs); box-shadow: 0 1px 2px oklch(22% 0.012 160 / 0.08); }
.mini + .mini { margin-top: var(--space-xs); }
.mini b { font-weight: 600; display: flex; justify-content: space-between; }
.mini span { color: var(--color-muted); }
.mini.is-new { background: var(--color-mint); box-shadow: inset 0 0 0 2px var(--color-brand); }
.slip { font-size: var(--text-sm); background: var(--color-paper); border-radius: var(--radius-sm); padding: var(--space-md) var(--space-lg); }
.slip > div { display: flex; justify-content: space-between; gap: var(--space-md); padding: var(--space-xs) 0; border-bottom: 1px solid var(--color-rule); }
.slip .lab { color: var(--color-muted); }
.slip .out .num { color: var(--color-loss); }
.slip .result { border-bottom: 0; border-top: 2px solid var(--color-ink); margin-top: var(--space-xs); padding-top: var(--space-sm); align-items: center; }
.slip .result .lab { color: var(--color-ink); font-weight: 600; }

/* compare */
.compare { width: 100%; border-collapse: separate; border-spacing: 0; background: var(--color-paper); border-radius: var(--radius-card); box-shadow: 0 0 0 1px var(--color-rule); overflow: hidden; }
.compare th, .compare td { padding: var(--space-md) var(--space-lg); text-align: start; border-bottom: 1px solid var(--color-rule); vertical-align: middle; }
.compare thead th { font-size: var(--text-sm); font-weight: 600; color: var(--color-muted); }
.compare thead th.wo { background: var(--color-pine); color: var(--color-on-pine); }
.compare tbody th { font-weight: 500; width: 40%; }
.compare td { color: var(--color-muted); width: 30%; }
.compare td.wo { color: var(--color-ink); font-weight: 600; background: var(--color-mint); }
.compare tr:last-child > * { border-bottom: 0; }
.compare .col-lbl { display: none; }
.compare td span { display: inline-flex; align-items: center; gap: var(--space-xs); }
.compare svg { width: 16px; height: 16px; flex: 0 0 auto; }
.compare td.mkt svg { color: var(--color-loss); }
.compare td.wo svg { color: var(--color-ok); }

/* pricing */
.offer { display: grid; grid-template-columns: minmax(0, 5fr) minmax(0, 7fr); gap: var(--space-2xl); align-items: center; margin-bottom: var(--space-2xl); }
.receipt { background: var(--color-paper); border-radius: var(--radius-card); padding: var(--space-xl); box-shadow: var(--shadow-card); }
.rc-head { display: grid; gap: var(--space-2xs); padding-bottom: var(--space-md); }
.rc-head b { font-family: var(--font-display); font-weight: 600; font-size: var(--text-xl); letter-spacing: -0.03em; }
.rc-head span { font-size: var(--text-sm); color: var(--color-muted); }
.rc-row { display: flex; justify-content: space-between; gap: var(--space-md); padding: var(--space-xs) 0; border-bottom: 1px solid var(--color-rule); }
.rc-row span:last-child { font-variant-numeric: tabular-nums; font-weight: 500; }
.rc-total { display: flex; justify-content: space-between; align-items: baseline; margin-top: var(--space-sm); padding-top: var(--space-sm); font-weight: 600; }
.rc-total span:last-child { font-family: var(--font-display); font-size: var(--text-display-s); line-height: 1; letter-spacing: -0.045em; }
.price-side { display: grid; gap: var(--space-lg); }
.incl { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); column-gap: var(--gap-columns); }
.price-cta { display: flex; flex-wrap: wrap; gap: var(--space-sm); }
.tiers { display: grid; grid-template-columns: repeat(3, minmax(0, 1fr)); gap: var(--gap-columns); align-items: stretch; }
.tier { position: relative; display: flex; flex-direction: column; gap: var(--space-sm); padding: var(--space-xl); border-radius: var(--radius-card); background: var(--color-paper); box-shadow: var(--shadow-card); }
.tier.featured { background: var(--color-pine); color: var(--color-on-pine); }
.tier.featured .tier-for, .tier.featured .tier-sub, .tier.featured .tier-price small, .tier.featured .tier-from { color: var(--color-on-pine-muted); }
.tier.featured .ticks li::before { background-color: oklch(100% 0 0 / 0.16); background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='%23b9efc8' stroke-width='3' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 12.5 4 4 8-9'/%3E%3C/svg%3E"); }
.tier.featured :focus-visible { outline-color: var(--color-focus-on-dark); }
.tier.featured .btn--primary { background: var(--color-brand); color: var(--color-pine); }
.tier.featured .btn--primary:hover { background: var(--color-brand-lite); }
.tier-badge { align-self: flex-start; padding: var(--space-3xs) var(--space-sm); border-radius: var(--radius-pill); background: var(--color-brand); color: var(--color-pine); font-size: var(--text-sm); font-weight: 600; }
.tier-for { color: var(--color-muted); }
.tier-price { margin-top: var(--space-xs); font-family: var(--font-display); font-weight: 600; font-size: var(--text-3xl); line-height: 1; letter-spacing: -0.045em; }
.tier-price small, .tier-from { font-family: var(--font-body); font-size: var(--text-md); font-weight: 400; letter-spacing: 0; color: var(--color-muted); }
.tier-sub { font-size: var(--text-sm); color: var(--color-muted); }
.tier-sub.offer-line { color: var(--color-ok); font-weight: 600; }
.tier .ticks { margin-block: var(--space-sm) var(--space-lg); }
.tier .btn { margin-top: auto; }
.staff-offer { display: flex; flex-wrap: wrap; justify-content: space-between; align-items: center; gap: var(--space-lg) var(--space-2xl); margin-top: var(--gap-columns); padding: var(--space-xl); border: 1px solid #d5e7dd; border-radius: var(--radius-card); background: var(--color-mint-2); }
.staff-offer-copy { flex: 1 1 20rem; display: grid; gap: var(--space-xs); max-width: 38rem; }
.staff-offer-name { justify-self: start; font-size: var(--text-sm); color: var(--color-ok); }
.staff-offer-buy { display: grid; gap: var(--space-xs); justify-items: start; }
.staff-offer .tier-price small, .staff-offer .tier-sub { color: var(--color-ink); }
.staff-offer .btn { margin-top: var(--space-xs); }
.staff-link { display: inline-block; padding-block: var(--space-xs); font-weight: 600; text-decoration: underline; text-underline-offset: 4px; }
.tiers-note { margin-top: var(--space-lg); font-size: var(--text-sm); color: var(--color-muted); text-align: center; }

/* faq */
.faq-wrap { display: grid; grid-template-columns: minmax(0, 4fr) minmax(0, 8fr); gap: var(--space-2xl); align-items: start; }
.faq-head { position: sticky; top: calc(var(--nav-h) + var(--space-xl)); display: grid; gap: var(--space-lg); }
.faq-list { display: grid; gap: var(--space-xs); }
details { border-radius: var(--radius-sm); background: var(--color-sand); padding-inline: var(--space-lg); }
summary { list-style: none; cursor: pointer; display: flex; justify-content: space-between; align-items: center; gap: var(--space-md); min-height: 64px; padding: var(--space-md) 0; font-weight: 600; font-size: var(--text-lg); letter-spacing: -0.02em; }
summary::-webkit-details-marker { display: none; }
.chev { flex: 0 0 auto; width: 32px; height: 32px; border-radius: 50%; background: var(--color-paper); display: grid; place-items: center; }
.chev svg { width: 14px; height: 14px; transition: transform var(--dur-short) var(--ease-out); }
details[open] .chev { background: var(--color-pine); color: var(--color-on-pine); }
details[open] .chev svg { transform: rotate(45deg); }
details p { padding-bottom: var(--space-lg); color: var(--color-muted); max-width: 62ch; }

/* close (green sheet) */
.close { isolation: isolate; position: relative; margin-top: calc(var(--radius-sheet) * -1); background: var(--grad-brand); color: var(--color-on-pine); padding-block: var(--section-gap-s) calc(var(--section-gap-s) + var(--radius-sheet)); border-radius: var(--radius-sheet) var(--radius-sheet) 0 0; overflow: hidden; }
.close :focus-visible { outline-color: var(--color-focus-on-dark); }
.close-grid { display: grid; grid-template-columns: minmax(0, 7fr) minmax(0, 5fr); gap: var(--space-2xl); align-items: center; }
.close-copy { display: grid; gap: var(--space-lg); justify-items: start; }
.close h2 { font-size: var(--text-display-s); max-width: 16ch; }
.close-copy > p { font-size: var(--text-lead); line-height: 1.45; max-width: 40ch; color: var(--color-on-pine-muted); }
.cta-row { display: flex; flex-wrap: wrap; gap: var(--space-sm); }
.close-copy .cta-mail { font-size: var(--text-md); }
.cta-mail a { color: var(--color-on-pine); font-weight: 600; }
.close .ticket { color: var(--color-ink); justify-self: end; width: min(100%, 360px); transform: rotate(-3deg); }
[dir=rtl] .close .ticket { justify-self: start; transform: rotate(3deg); }

/* footer (mast, light) */
.site-foot { position: relative; margin-top: calc(var(--radius-sheet) * -1); background: var(--color-paper); border-radius: var(--radius-sheet) var(--radius-sheet) 0 0; color: var(--color-muted); padding-block: var(--space-3xl) var(--space-xl); }
.foot-mast { display: flex; align-items: center; gap: var(--space-md); color: var(--color-ink); font-family: var(--font-display); font-weight: 600; font-size: clamp(2.5rem, 5vw, 4.5rem); line-height: 1; letter-spacing: -0.05em; }
.foot-mast img { width: clamp(44px, 5vw, 64px); height: auto; }
.foot-grid { margin-top: var(--space-xl); display: flex; flex-wrap: wrap; justify-content: space-between; gap: var(--space-lg); }
.foot-tag { max-width: 44ch; }
.foot-links { display: flex; flex-wrap: wrap; gap: var(--space-xs) var(--space-lg); }
.foot-links a { color: var(--color-ink); text-decoration: none; white-space: nowrap; font-weight: 500; }
.foot-links a:hover { text-decoration: underline; }
.foot-bottom { margin-top: var(--space-xl); padding-top: var(--space-lg); border-top: 1px solid var(--color-rule); display: flex; flex-wrap: wrap; justify-content: space-between; gap: var(--space-sm) var(--space-lg); font-size: var(--text-sm); }
.foot-bottom a { color: var(--color-ink); }

/* site menu (phones and tablets) */
.menu-btn { width: 44px; height: 44px; border: 0; border-radius: 50%; background: var(--color-sand); color: var(--color-ink); display: none; place-items: center; cursor: pointer; }
.menu-btn svg { width: 22px; height: 22px; }
.menu-btn .m-close, .menu-btn[aria-expanded=true] .m-open { display: none; }
.menu-btn[aria-expanded=true] .m-close { display: inline; }
@media (max-width: 75rem) { .menu-btn:not([hidden]) { display: grid; } }
.site-menu { position: fixed; inset: var(--nav-h) 0 0; z-index: var(--z-sticky-nav); overflow-y: auto; background: var(--color-paper); border-top: 1px solid var(--color-rule); }
.site-menu-inner { display: grid; padding-block: var(--space-md) var(--space-3xl); }
.site-menu .acc { border-radius: 0; background: transparent; padding-inline: 0; border-bottom: 1px solid var(--color-rule); }
.acc summary, .acc-link { display: flex; align-items: center; justify-content: space-between; min-height: 64px; padding: var(--space-md) 0; font-family: var(--font-display); font-weight: 600; font-size: var(--text-xl); letter-spacing: -0.03em; color: var(--color-ink); text-decoration: none; cursor: pointer; list-style: none; }
.acc summary::-webkit-details-marker { display: none; }
.acc-link { border-bottom: 1px solid var(--color-rule); }
.acc-chev { width: 22px; height: 22px; transition: transform var(--dur-short) var(--ease-out); }
.acc[open] .acc-chev { transform: rotate(180deg); }
.acc-body { display: grid; gap: var(--space-2xs); padding-bottom: var(--space-lg); }
.acc-body .link-col-h { margin: var(--space-md) 0 0; }
.acc-body .link-col-h:first-child { margin-top: 0; }
.mi { display: flex; align-items: center; gap: var(--space-md); min-height: 48px; color: var(--color-ink); text-decoration: none; font-weight: 600; font-size: var(--text-lg); letter-spacing: -0.02em; }
.mi-ic { width: 26px; height: 26px; flex: 0 0 auto; color: var(--color-muted); }
.acc-body.plain a { min-height: 44px; display: flex; align-items: center; color: var(--color-ink); text-decoration: none; font-size: var(--text-lg); }
.site-menu-cta { display: grid; gap: var(--space-sm); margin-top: var(--space-xl); }
.link-col { display: grid; gap: var(--space-sm); align-content: start; }
.link-col-h { font-size: var(--text-sm); color: var(--color-muted); margin-bottom: var(--space-2xs); }
.link-col a { text-decoration: none; color: var(--color-ink); }
.link-col a:hover { text-decoration: underline; }
body.menu-open { overflow: hidden; }
.foot-cols { margin-top: var(--space-xl); padding-top: var(--space-xl); border-top: 1px solid var(--color-rule); display: grid; grid-template-columns: repeat(5, minmax(0, 1fr)); gap: var(--space-xl); }
.foot-cols .link-col a { font-weight: 500; }
@media (max-width: 80rem) { .foot-cols { grid-template-columns: repeat(3, minmax(0, 1fr)); } }
@media (max-width: 60rem) { .foot-cols { grid-template-columns: repeat(2, minmax(0, 1fr)); } }
@media (max-width: 40rem) { .foot-cols { grid-template-columns: minmax(0, 1fr); } }

/* sticky mobile bar */
.mobile-cta { display: none; }
@media (max-width: 54rem) {
  .mobile-cta { position: fixed; inset-inline: 0; bottom: 0; z-index: var(--z-sticky); display: flex; gap: var(--space-xs); padding: var(--space-sm) var(--space-md) calc(var(--space-sm) + env(safe-area-inset-bottom)); background: color-mix(in oklab, var(--color-paper) 96%, transparent); box-shadow: 0 -1px 0 var(--color-rule); transform: translateY(110%); transition: transform var(--dur-short) var(--ease-out); }
  .mobile-cta.show { transform: none; }
  .mobile-cta .btn { flex: 1; }
  .site-foot { padding-bottom: calc(var(--space-xl) + 80px); }
}

/* ---------- motion ---------- */
.drift { position: absolute; inset: -12% -8%; width: 116%; height: 124%; pointer-events: none; stroke: oklch(100% 0 0 / 0.09); stroke-width: 1.2; vector-effect: non-scaling-stroke; animation: drift 24s cubic-bezier(0.45, 0, 0.55, 1) infinite alternate; }
.money > .container, .close > .container { position: relative; z-index: 1; }
@keyframes drift { from { transform: translate3d(-3%, 2%, 0); } to { transform: translate3d(3%, -3%, 0); } }
.wo-still .drift { animation-play-state: paused; }
.motion-toggle { position: absolute; z-index: 2; top: var(--space-md); inset-inline-end: var(--space-md); min-height: 36px; padding: 0 var(--space-md); border: 0; border-radius: var(--radius-pill); background: oklch(100% 0 0 / 0.16); color: var(--color-on-pine); font-size: var(--text-sm); font-weight: 500; cursor: pointer; }
.motion-toggle:hover { background: oklch(100% 0 0 / 0.26); }
.motion-toggle:focus-visible { outline: 2px solid var(--color-focus-on-dark); outline-offset: 2px; }
[data-s], [data-q] { transition: opacity 0.45s var(--ease-out), transform 0.45s var(--ease-out); }
.stagepanel.is-playing [data-s]:not(.on), .seq-armed [data-q]:not(.on) { opacity: 0; transform: translateY(10px); }
.stagepanel.is-playing .route:not(.on) { transform: scale(0.6); }
.route.on { animation: pop 0.5s var(--ease-out); }
.ticket-foot.on .chip, .seq-armed .tally.on, .seq-armed .result.on .chip { animation: pop 0.5s var(--ease-out); }
.seq-armed .mini.is-new.on { animation: drop 0.6s var(--ease-out); }
@keyframes pop { 0% { transform: scale(0.85); } 60% { transform: scale(1.06); } 100% { transform: scale(1); } }
@keyframes drop { 0% { transform: translateY(-24px); opacity: 0; } 100% { transform: none; opacity: 1; } }
.bubble.typing { display: none; gap: 4px; align-items: center; padding: var(--space-sm) var(--space-md); }
.stagepanel.is-playing .bubble.typing.show { display: inline-flex; }
.bubble.typing i { width: 6px; height: 6px; border-radius: 50%; background: var(--color-muted); animation: dot 1s ease-in-out infinite; }
.bubble.typing i:nth-child(2) { animation-delay: 0.15s; } .bubble.typing i:nth-child(3) { animation-delay: 0.3s; }
@keyframes dot { 0%, 60%, 100% { transform: translateY(0); opacity: 0.45; } 30% { transform: translateY(-4px); opacity: 1; } }
@media (prefers-reduced-motion: reduce) {
  .drift, .bubble.typing i, .route.on, .ticket-foot.on .chip, .seq-armed .tally.on, .seq-armed .result.on .chip, .seq-armed .mini.is-new.on { animation: none !important; }
  .stagepanel.is-playing [data-s], .seq-armed [data-q] { opacity: 1 !important; transform: none !important; }
}

/* languages */
body.lang-ar { --font-body: var(--font-ar); --font-display: var(--font-ar); --font-outlier: var(--font-ar); }
body.lang-ml { --font-body: var(--font-ml); --font-display: var(--font-ml); }
body.lang-ar, body.lang-ml { --tracking-display: 0; }
body.lang-ar h1, body.lang-ar h2 { line-height: 1.25; }
body.lang-ml h1 { font-size: clamp(2.25rem, 3.4vw + 0.5rem, 3.75rem); line-height: 1.3; }
body.lang-ml h2 { font-size: clamp(1.75rem, 2vw + 1rem, 2.75rem); line-height: 1.3; }
body.lang-ml h3, body.lang-ml summary { line-height: 1.4; }
/* Malayalam glyphs run about 1.4x wider than Latin: widen the measures set in ch and step the display sizes down */
body.lang-ml .hero h1 { max-width: 24ch; }
body.lang-ml h2, body.lang-ml .sec-head.center h2 { max-width: 30ch; }
body.lang-ml .close h2 { max-width: 24ch; font-size: clamp(1.75rem, 2.4vw + 0.75rem, 3rem); }
body.lang-ml .facts dt { font-size: clamp(1.75rem, 2.2vw + 0.75rem, 2.75rem); white-space: nowrap; }
body.lang-ml .lead { max-width: 60ch; }
body.lang-ml .money h2 { font-size: clamp(1.75rem, 1.8vw + 1rem, 2.6rem); max-width: 26ch; }
[dir=rtl] [data-no-i18n] { direction: ltr; }
/* Malayalam and Arabic labels run longer than English: let controls wrap instead of pushing the column past the screen */
body.lang-ml .btn, body.lang-ar .btn, body.lang-ml .hero-chip, body.lang-ar .hero-chip { white-space: normal; text-align: center; line-height: 1.35; padding-block: var(--space-xs); height: auto; }
body.lang-ml .hero-chip, body.lang-ar .hero-chip { min-height: 36px; }
body.lang-ml .nav-cta .btn { font-size: var(--text-sm); }

/* responsive */
@media (max-width: 60rem) {
  :root { --gutter: 24px; --section-gap-s: 80px; --section-gap: 96px; --radius-sheet: 24px; }
  .stagepanel { grid-template-columns: minmax(0, 1fr); padding: var(--space-xl) var(--space-lg) var(--space-3xl); }
  .route { transform: rotate(90deg); }
  [dir=rtl] .route { transform: rotate(90deg); }
  .split, .money-grid, .panel, .offer, .faq-wrap, .close-grid, .coach-grid { grid-template-columns: minmax(0, 1fr); gap: var(--space-xl); }
  .photo { min-height: 320px; }
  .place-copy, .panel { padding: var(--space-xl) var(--space-lg); }
  .facts { grid-template-columns: repeat(2, minmax(0, 1fr)); }
  .steps, .tiers, .samples, .why { grid-template-columns: minmax(0, 1fr); }
  .pairing { padding: var(--space-xl) var(--space-md); }
  .pair-row { gap: var(--space-xs); }
  .steps li { min-height: 0; }
  .faq-head { position: static; }
  .close .ticket { justify-self: center; }
}
@media (max-width: 40rem) {
  :root { --gutter: 16px; --section-gap-s: 64px; --gap-columns: 12px; }
  .hero-cta .btn { flex: 1 1 100%; }
  .panel-visual, .incl, .cols { grid-template-columns: minmax(0, 1fr); }
  .seg { gap: var(--space-lg); overflow-x: auto; flex-wrap: nowrap; }
  .compare thead { display: none; }
  .compare, .compare tbody, .compare tr, .compare th, .compare td { display: block; width: 100%; }
  .compare tbody th, .compare td { width: 100%; }
  .compare tbody th { background: var(--color-sand); border-bottom: 0; }
  .compare td { border-bottom: 0; padding-block: var(--space-xs); }
  .compare .col-lbl { display: block; font-size: var(--text-sm); color: var(--color-muted); font-weight: 400; }
  .facts dt { font-size: var(--text-3xl); }
  .pair-lines { display: none; }
  .pair-src { margin-bottom: var(--space-md); }
  .pair-row { grid-template-columns: minmax(0, 1fr); }
  .pair-opt { grid-template-columns: auto 1fr; justify-items: start; align-items: center; text-align: start; padding: var(--space-sm) var(--space-md); }
  .pair-opt.win { grid-template-columns: 1fr; }
  .receipt, .sheet, .tier, details { padding-inline: var(--space-lg); }
}
/* outcome carousel on phones: one card fits about one screen */
@media (max-width: 40rem) {
  #features .sec-head { margin-bottom: var(--space-lg); }
  .seg { display: grid; grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-xs); border-bottom: 0; overflow: visible; margin-bottom: var(--space-md); }
  .seg button { min-height: 44px; padding: var(--space-2xs) var(--space-sm); margin: 0; border: 0; border-radius: var(--radius-pill); background: var(--color-paper); font-size: var(--text-sm); line-height: 1.25; white-space: normal; letter-spacing: 0; }
  .seg button[aria-selected=true] { background: var(--color-pine); color: var(--color-on-pine); }
  .panel { padding: var(--space-lg) var(--space-md); gap: var(--space-md); min-height: 0; }
  .panel-list { gap: var(--space-sm); }
  .card-title { font-size: 1.45rem; margin-bottom: 0; }
  .panel .ticks { display: flex; flex-wrap: wrap; gap: var(--space-2xs); }
  .panel .ticks li { padding: var(--space-2xs) var(--space-sm); border-radius: var(--radius-pill); background: oklch(100% 0 0 / 0.7); font-size: var(--text-sm); line-height: 1.35; }
  .panel .ticks li::before { display: none; }
  #panel-upsize .ticks li { background: oklch(100% 0 0 / 0.14); }
  #panel-back .ticks li, #panel-team .ticks li { background: var(--color-sand); }
  .panel-visual.screens { grid-template-columns: repeat(2, minmax(0, 1fr)); gap: var(--space-sm); }
  .phone-shot img { aspect-ratio: 3 / 4; }
  .phone-shot figcaption { font-size: var(--text-xs); text-align: center; }
  #panel-back .panel-visual > .shot:not(.wide), .panel .shot figcaption { display: none; }
  .panel .shot-ui { min-height: 0; padding: var(--space-md); }
  .upsize-ui { padding: var(--space-md); }
  .switch-nav { margin-top: var(--space-md); }
  .sw-btn { width: 44px; height: 44px; }
}
@media (prefers-reduced-motion: reduce) { *, *::before, *::after { transition-duration: 0.01ms !important; scroll-behavior: auto !important; } }

/* Operations homepage */
:root { --color-paper:#fff; --color-pine:#005943; --color-pine-2:#004333; --section-gap-s:clamp(4rem,6vw,6rem); --section-gap:clamp(5rem,8vw,7rem); }
.site-head { box-shadow:0 1px 0 #0a473314; background:#ffffffed; }
.btn { border-radius:14px; font-weight:600; }
.btn--primary { box-shadow:0 3px 8px #004a3514; }
.hero { text-align:start; padding:clamp(3rem,6vw,6rem) 0; background:radial-gradient(ellipse 50% 70% at 81% 55%,#cef5e4,transparent),linear-gradient(150deg,#fff 40%,#f1faf6); }
.hero>.container { display:grid; grid-template-columns:minmax(0,1fr) minmax(0,1.06fr); gap:4%; align-items:center; }
.hero .hero-copy { justify-items:start; gap:1.35rem; }
.hero h1 { font-size:clamp(3rem,5.15vw,4.85rem); font-weight:650; line-height:1.04; letter-spacing:-.063em; max-width:none; }
.hero h1 span:last-child { color:#007453; }
.hero .lead { max-width:39ch; font-size:clamp(1.1rem,1.55vw,1.35rem); line-height:1.5; }
.hero .hero-cta { justify-content:flex-start; }
.hero-cta .btn { padding: .75rem 1.2rem; }
.hero-cta .btn:last-child { background:#fff; border:1px solid #cdded7; }
.hero-cta .btn:last-child:hover { background:#eff8f4; }
.wo-scene { position:relative; isolation:isolate; padding:6% 9% 4% 0; font-size:clamp(.9rem,1.22vw,1.1rem); color:#10372c; }
.wo-scene::before { content:""; position:absolute; inset:0 0 2% 7%; z-index:-1; background:linear-gradient(120deg,#e3f7e9,#91dfbe); border-radius:48% 13% 42% 22%/47% 20% 49% 28%; transform:rotate(-5deg); }
.wo-board,.wo-report,.wo-ledger { background:white; border:1px solid #d6e4dc; border-radius:1.35em; box-shadow:0 25px 55px -20px #103e3038,0 2px 6px #103e3009; }
.wo-board { padding:1.25em 1.55em 3.5em; }
.wo-top,.wo-day,.wo-row,.wo-report>div,.wo-report p,.wo-ledger div { display:flex; align-items:center; gap:.7em; }
.wo-top { font-weight:700; letter-spacing:-.03em; }
.wo-top small { margin-inline-start:auto; font-size:.73em; letter-spacing:0; font-weight:500; }
.wo-day { margin-block:1.5em .6em; }
.wo-day b { font-size:1.45em; letter-spacing:-.04em; }
.wo-day span { font-size:.8em; background:#def6e9; border-radius:1em; padding:.1em .7em; }
.wo-row { border-top:1px solid #edf2ef; padding-block:.94em; }
.wo-row small,.wo-top small,.wo-ledger small { color:#51665f; }
.wo-row small { display:block; direction:ltr; text-align:match-parent; font-size:.73em; }
.wo-row i { border-radius:.9em; background:#fff2db; color:#a05620; padding:.6em; }
.wo-row:nth-child(4) i { background:#f5eade; color:#83491b; }
.wo-row:last-child i { background:#e8f5dc; color:#497321; }
.wo-row svg { width:1.75em; height:1.75em; stroke:currentColor; fill:none; stroke-width:1.8; stroke-linecap:round; stroke-linejoin:round; display:block; }
.wo-row em { font-size:.76em; margin-inline-start:auto; border-radius:2em; padding:.33em .8em; background:#e9f1ff; color:#275694; font-style:normal; font-weight:600; }
.wo-row:nth-child(4) em { background:#fff3d8; color:#86500d; }
.wo-row:last-child em { background:#dbf7e8; color:#00673f; }
.wo-report { position:relative; margin:-6.5em -9% 0 auto; width:57%; padding:1.05em 1.3em; background:#063f32; color:#fff; border:4px solid white; font-size:.86em; }
.wo-report>div { font-size:.85em; color:#a5f5cb; margin-bottom:.55em; }
.wo-report>div span { width:.7em; height:.7em; background:#69e7a7; border-radius:50%; }
.wo-report p,.wo-ledger div { justify-content:space-between; font-variant-numeric:tabular-nums; }
.wo-report p { margin:.25em 0 0; }
.wo-report p span { color:#d9f5e9; }
.wo-proof { background:#064938; color:white; }
.wo-proof .container { display:grid; grid-template-columns:1.4fr 1fr 1fr 1fr; padding-block:2rem; align-items:center; }
.wo-proof .container>div { display:grid; gap:.2rem; }
.wo-proof .container>div+div { border-inline-start:1px solid #ffffff3d; padding-inline-start:clamp(1rem,4vw,4rem); }
.wo-proof b { font-size:clamp(1.5rem,2.4vw,2.25rem); line-height:1.15; letter-spacing:-.035em; }
.wo-proof div:first-child>b { font-size:1.22rem; }
.wo-proof span,.wo-proof small { color:#cef3e1; font-size:.94rem; }
.wo-proof small { font-size:.8rem; }
#features { margin:0; border-radius:0; background:linear-gradient(#fffaf3,#f7f3ed); }
#features .seg { flex-wrap:wrap; justify-content:center; gap:.45rem; border:0; }
#features .seg button { font-size:1rem; background:#fff; border:1px solid #dfe7de; border-radius:2rem; padding:.5rem 1rem; white-space:normal; }
#features .seg button[aria-selected=true] { background:#005943; color:white; }
.wo-ledger { padding:clamp(1.2rem,4vw,3.5rem); }
.wo-ledger h3 { margin: .5rem 0 1.5rem; }
.wo-ledger div { padding:1.2rem 0; border-top:1px solid #dceae2; }
.wo-ledger bdi { font-weight:650; color:#005943; }
#coach { background:radial-gradient(ellipse at 15% 40%,#10694e,transparent 55%),#062e26; }
#coach .coach-copy, #coach .coach-copy h2, #coach .coach-copy h3 { color:white; }
#coach .coach-copy p { color:#d0e7df; }
#coach .coach-copy .coach-note { color:#92f8bf; }
#pricing { background:#f5f9f6; }
#pricing .tier { border:1px solid #d5e7dd; box-shadow:0 15px 35px -25px #16413155; }
.site-foot { background:#062e26; --color-ink:#fff; --color-muted:#c3e1d7; --color-rule:#ffffff33; color:#c3e1d7; }
.site-foot a:focus-visible { outline-color:#97f6c9; }
body:is(.lang-ml,.lang-ar) .hero h1 { letter-spacing:normal; line-height:1.25; font-size:clamp(2rem,3.8vw,3.8rem); }
[dir=rtl] .wo-report { margin-inline:-0.1rem auto; }
[dir=rtl] .wo-scene { padding-inline:0 9%; }
@media(min-width:60.01rem) {
  .wo-row { padding-inline-end:2%; }
  .wo-board { padding-bottom:6.9em; }
}
@media(max-width:60rem) {
  .hero>.container { grid-template-columns:100%; justify-items:center; gap:2rem; }
  .hero .hero-copy { justify-items:center; text-align:center; gap:1rem; }
  .hero .hero-cta { justify-content:center; }
  .wo-scene { width:min(100%,37rem); padding-block:1rem 2rem; }
  .wo-board { padding-bottom:8em; }
  .wo-proof .container { grid-template-columns:1fr 1fr; gap:1.6rem 1rem; }
  .wo-proof .container>div+div { padding:0; border:0; }
}
@media(max-width:40rem) {
  .hero { padding:2rem 0; }
  .hero h1 { font-size:clamp(2.15rem,9.8vw,3.3rem); }
  .hero .lead { font-size:1rem; }
  .wo-scene { font-size:.84rem; padding-inline:0; }
  .wo-board { padding:1em 1em 8em; }
  .wo-row { gap:.5em; }
  .wo-row em { padding:.28em .5em; }
  .wo-report { margin-inline:auto 0; width:74%; font-size:.92em; }
  .wo-proof span { font-size:.85rem; }
  #features .seg button { font-size:.9rem; padding:.45rem; }
  body:is(.lang-ar,.lang-ml) .wo-report { position:relative; margin:-6.5em auto 0; width:94%; }
}

.wo-place { padding-block:0 var(--section-gap-s); }
.wo-scene, .wo-row, .wo-ledger, .hero-copy { min-width:0; overflow-wrap:anywhere; }
.wo-row b { font-weight:600; }
.wo-row i { flex-shrink:0; }
.wo-row em { max-width:36%; }
.wo-report p { flex-wrap:wrap; }
.wo-ledger p { margin:0; }
.wo-board .wo-row:last-child { margin-bottom:1rem; }
@media(max-width:60rem) { .wo-scene { padding-inline:4%; } .wo-report { margin-inline:auto -3%; } }
@media(max-width:40rem) { .hero .wo-scene { padding-inline:0; } .wo-report { margin-inline:auto 0; } }
@media(prefers-reduced-motion:no-preference) {
  .wo-report { animation:wo-arrive .65s ease-out both; }
  @keyframes wo-arrive { from { transform:translateY(14px); opacity:0; } to { transform:none; opacity:1; } }
}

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
      <a href="/staff">Staff management</a>
      <a href="#faq">FAQ</a>
    </nav>
    <div class="nav-cta">
      <div class="lang-switch" role="group" aria-label="Language">
        <button type="button" data-lang="en" class="on">EN</button>
        <button type="button" data-lang="ar" lang="ar">عربي</button>
        <button type="button" data-lang="ml" lang="ml">മലയാളം</button>
      </div>
      <a class="btn" href="/r/chaixpress">Live demo</a>
      <a class="btn btn--primary nav-start" href="/try?src=home"><span class="cta-long">Start free trial</span><span class="cta-short">Start free</span></a>
      <button type="button" class="menu-btn" aria-expanded="false" aria-controls="siteMenu" hidden><span class="visually-hidden">Menu</span><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path class="m-open" d="M4 8h16M4 16h16" stroke="currentColor" stroke-width="2" stroke-linecap="round"/><path class="m-close" d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></button>
    </div>
  </div>
</header>
<nav class="site-menu" id="siteMenu" aria-label="Menu" hidden>
  <div class="container site-menu-inner">
    <div class="menu-lang">
      <span class="menu-lang-label">Language</span>
      <div class="lang-switch" role="group" aria-label="Language">
        <button type="button" data-lang="en" class="on">EN</button>
        <button type="button" data-lang="ar" lang="ar">عربي</button>
        <button type="button" data-lang="ml" lang="ml">മലയാളം</button>
      </div>
    </div>
    <details class="acc">
      <summary>Product<svg class="acc-chev" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m6 9 6 6 6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></summary>
      <div class="acc-body">
        <p class="link-col-h">Get more orders</p>
          <a class="mi" href="#features" data-tab="tab-orders"><svg class="mi-ic" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 18.5V6.5a2 2 0 0 1 2-2h12a2 2 0 0 1 2 2v8a2 2 0 0 1-2 2H8l-4 2Z" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Direct WhatsApp orders</span></a>
          <a class="mi" href="#upsell"><svg class="mi-ic" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 19V5m0 14h16M8 15l4-4 3 3 5-6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Checkout upsell</span></a>
          <a class="mi" href="#features" data-tab="tab-upsize"><svg class="mi-ic" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="9" cy="8" r="3" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M3.5 19a5.5 5.5 0 0 1 11 0M16 5.5a3 3 0 0 1 0 5.5M17.5 14a5 5 0 0 1 3 5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Group orders and offers</span></a>
          <a class="mi" href="/r/chaixpress"><svg class="mi-ic" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="6" y="2.5" width="12" height="19" rx="2.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M11 18h2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Live demo</span></a>
        <p class="link-col-h">Bring customers back</p>
          <a class="mi" href="#features" data-tab="tab-back"><svg class="mi-ic" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="9" r="5.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="m9 14-1.5 7L12 19l4.5 2L15 14" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Stamp-card loyalty</span></a>
          <a class="mi" href="#features" data-tab="tab-back"><svg class="mi-ic" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m12 3.5 2.6 5.3 5.9.9-4.3 4.1 1 5.8L12 16.9l-5.2 2.7 1-5.8L3.5 9.7l5.9-.9Z" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Feedback after every order</span></a>
          <a class="mi" href="#features" data-tab="tab-back"><svg class="mi-ic" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 10v4h3l7 4V6L7 10H4ZM17.5 9a4 4 0 0 1 0 6" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg><span>WhatsApp posters</span></a>
        <p class="link-col-h">Run your cafe</p>
          <a class="mi" href="#features" data-tab="tab-orders"><svg class="mi-ic" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3.5" y="4.5" width="17" height="15" rx="2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M9 4.5v15M15 4.5v15" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Order board and kitchen tickets</span></a>
          <a class="mi" href="#features" data-tab="tab-close"><svg class="mi-ic" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="6.5" width="18" height="11" rx="2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><circle cx="12" cy="12" r="2.5" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Shift cash-up</span></a>
          <a class="mi" href="/staff"><svg class="mi-ic" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="4" y="5" width="16" height="15" rx="2" stroke="currentColor" stroke-width="1.6"/><path d="M8 3v4M16 3v4M4 10h16m-11 5 2 2 4-4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Staff management</span></a>
          <a class="mi" href="#coach"><svg class="mi-ic" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 3v2M5.6 5.6 7 7M3 12h2M19 12h2M17 7l1.4-1.4M8 15a4 4 0 1 1 8 0c0 1.5-1 2.3-1.5 3h-5C9 17.3 8 16.5 8 15ZM10 21h4" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Daily coach on WhatsApp</span></a>
          <a class="mi" href="#math"><svg class="mi-ic" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="5.5" y="3" width="13" height="18" rx="2" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/><path d="M8.5 7h7M8.5 11.5h.01M12 11.5h.01M15.5 11.5h.01M8.5 15h.01M12 15h.01M15.5 15h.01" stroke="currentColor" stroke-width="1.6" stroke-linecap="round" stroke-linejoin="round"/></svg><span>Commission calculator</span></a>
      </div>
    </details>
    <a class="acc-link" href="#pricing">Pricing</a>
    <a class="acc-link" href="#how">How it works</a>
    <a class="acc-link" href="#faq">FAQ</a>
    <details class="acc">
      <summary>Company<svg class="acc-chev" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m6 9 6 6 6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></summary>
      <div class="acc-body plain">
        <a href="/jobs">Restaurant jobs</a>
        <a href="/jobs/post">Post a job</a>
        <a href="/privacy">Privacy</a>
      </div>
    </details>
    <details class="acc">
      <summary>Support<svg class="acc-chev" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m6 9 6 6 6-6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></summary>
      <div class="acc-body plain">
        <a href="https://wa.me/971551150068?text=Hi%20WhatsOrder%2C%20I%20would%20like%20to%20start%20a%20free%20trial%20for%20my%20restaurant." target="_blank" rel="noopener">WhatsApp us</a>
        <a href="mailto:whatsorder.ae@gmail.com" data-no-i18n>whatsorder.ae@gmail.com</a>
      </div>
    </details>
    <div class="site-menu-cta">
      <a class="btn btn--primary btn--lg" href="/try?src=home">Start 14-day free trial</a>
      <a class="btn btn--lg" href="/admin-login">Log in</a>
    </div>
  </div>
</nav>

<main id="top">

<section class="hero">
  <div class="container">
    <div class="hero-copy">
      <a class="hero-chip" href="/r/chaixpress"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m5 13 4 4L19 7" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>Try a live cafe menu</a>
<h1><span>Run your restaurant.</span> <span>From one place.</span></h1>
<p class="lead">Manage orders, staff and expenses. Get your daily report on WhatsApp.</p>
      <div class="hero-cta">
        <a class="btn btn--primary btn--lg" href="/try?src=home">Start 14-day free trial</a>
<a class="btn btn--lg" href="#features">Explore features</a>
      </div>
      <div class="hero-terms">
        <p>Build your menu from a photo in about 2 minutes. No card needed.</p>
</div></div>
<div class="wo-scene">
  <div class="wo-board">
    <div class="wo-top"><img width="26" height="26" src="/icons/whatsorder-mark.png" alt="">WhatsOrder <small>Sample shift</small></div>
    <div class="wo-day"><b>Live orders</b><span>3</span></div>
    <div class="wo-row">
      <i><svg viewBox="0 0 32 32"><path d="M5 13a11 9 0 0 1 22 0H5Zm0 8h22q0 6-6 6H11q-6 0-6-6ZM4 17h6l3 2 5-2h10M13 9h.3M18 8h.3"/></svg></i>
      <div><small>#1045 · 12:32</small><b>Zinger Burger</b></div><em>New</em>
    </div>
    <div class="wo-row">
      <i><svg viewBox="0 0 32 32"><path d="M5 12h17v7a8 8 0 0 1-8 8h-1a8 8 0 0 1-8-8Zm17 2h2a4 4 0 1 1-2 8M10 8q2-1 0-4m6 4q2-1 0-4"/></svg></i>
      <div><small>#1044 · 12:29</small><b>2 × Karak</b></div><em>Preparing</em>
    </div>
    <div class="wo-row">
      <i><svg viewBox="0 0 32 32"><path d="M6 10h19l-3 18H9Zm-2 0h23M15 10l2-6h6M8 17q4-3 8 0t7 0"/></svg></i>
      <div><small>#1043 · 12:26</small><b>Fresh Lime Juice</b></div><em>Ready</em>
    </div>
  </div>
  <div class="wo-report"><div><span></span>WhatsApp</div><b>Daily report</b>
    <p><span>Sales</span><bdi>AED 1,200</bdi></p><p><span>Orders</span>80</p><p><span>Average order</span><bdi>AED 15</bdi></p>
  </div>
</div>
  </div>
</section>
<section class="wo-proof"><div class="container">
  <div><b>Chai Xpress · Ajman</b><span>Founder-operated pilot</span><small>20 Jun – 13 Dec 2026</small></div>
  <div><b>10,684</b><span>Completed orders</span></div>
  <div><b>270</b><span>Shifts closed</span></div>
  <div><b>168</b><span>Active ordering days</span></div>
</div></section>
<section class="sheet-sec sand" id="features">
  <div class="container">
    <div class="sec-head center">
<h2>From the first order to cash-up.</h2>
    </div>

    <div class="switch" id="featSwitch">
      <div class="seg" role="tablist" aria-label="Features">
        <button type="button" role="tab" id="tab-orders" aria-controls="panel-orders" aria-selected="true">More direct orders</button>
<button type="button" role="tab" id="tab-team" aria-controls="panel-team" aria-selected="false" tabindex="-1">Team</button>
<button type="button" role="tab" id="tab-finance" aria-controls="panel-finance" aria-selected="false" tabindex="-1">Finance</button>
        <button type="button" role="tab" id="tab-upsize" aria-controls="panel-upsize" aria-selected="false" tabindex="-1">Bigger orders</button>
        <button type="button" role="tab" id="tab-back" aria-controls="panel-back" aria-selected="false" tabindex="-1">More regulars</button>
        <button type="button" role="tab" id="tab-close" aria-controls="panel-close" aria-selected="false" tabindex="-1">An easier close</button>
</div>
<div class="panel" id="panel-team" role="tabpanel" aria-labelledby="tab-team">
  <div class="panel-list"><h3 class="panel-title">Team</h3><p class="card-title">See who’s on shift.</p><p>Staff clock in and out from their phones. Check attendance before the next handover.</p>
    <ul class="ticks">
      <li>Weekly roster on each person’s phone</li>
      <li>GPS clock-in at the shop</li>
      <li>Leave requests and salary advances</li>
      <li>Payroll and payslips</li>
      <li>Visa and health card expiry reminders</li>
    </ul>
    <a class="staff-link" href="/staff">See staff management</a></div>
  <div class="wo-ledger"><small>Illustrative example</small><h3>Morning team</h3><div data-q="1"><span>Counter</span><bdi>06:00</bdi></div><div data-q="2"><span>Kitchen</span><bdi>06:05</bdi></div><div data-q="3"><span>Delivery</span><bdi>07:00</bdi></div></div>
</div>
<div class="panel" id="panel-finance" role="tabpanel" aria-labelledby="tab-finance">
  <div class="panel-list"><h3 class="panel-title">Finance</h3><p class="card-title">See what every recipe costs.</p><p>With Growth, scan supplier bills and cost recipes. Compare ingredient costs with the selling price before you change the menu.</p></div>
  <div class="wo-ledger"><small>Illustrative example</small><h3>Recipe costing</h3><div data-q="1"><span>Selling price</span><bdi>AED 15</bdi></div><div data-q="2"><span>Ingredients</span><bdi>AED 6</bdi></div><div data-q="3"><span>Food cost</span><bdi>40%</bdi></div></div>
</div>
      <div class="panel on" id="panel-orders" role="tabpanel" aria-labelledby="tab-orders">
        <div class="panel-list">
          <h3 class="panel-title">More direct orders</h3>
          <p class="card-title">Your own menu link sends orders straight to WhatsApp.</p>
          <ul class="ticks">
            <li>Menu link and QR code</li>
            <li>Delivery, pickup, car pickup and dine-in</li>
            <li>Menu in English and Arabic</li>
            <li>Live order board with sound alerts</li>
            <li>Kitchen ticket printing</li>
            <li>Counter orders entered by staff</li>
          </ul>
        </div>
        <div class="panel-visual screens">
          <figure class="phone-shot">
            <img src="/landing/shot-pwa-menu.jpg" alt="The Chai Xpress menu on a phone, with best sellers, photos, prices and an add button" width="720" height="1400" loading="lazy" data-q="1">
            <figcaption>What your customer sees</figcaption>
          </figure>
          <figure class="phone-shot">
            <img src="/landing/shot-orders.jpg" alt="The WhatsOrder orders board with three active takeaway orders, their items and a complete and collect payment button" width="900" height="1162" loading="lazy" data-q="2">
            <figcaption>What your counter sees</figcaption>
          </figure>
        </div>
      </div>

      <div class="panel" id="panel-upsize" role="tabpanel" aria-labelledby="tab-upsize">
        <div class="panel-list">
          <h3 class="panel-title">Bigger orders</h3>
          <p class="card-title">Every checkout suggests the add-on your customers usually pick.</p>
          <ul class="ticks">
            <li>Goes well with your order, at checkout</li>
            <li>Sizes and add-ons</li>
            <li>Offers and combo deals</li>
            <li>Group orders for offices</li>
            <li>Promo codes (Growth)</li>
          </ul>
          <a class="text-link" href="#upsell">How the suggestion works</a>
        </div>
        <div class="panel-visual one">
          <div class="shot-ui upsize-ui" aria-hidden="true" data-no-i18n>
            <div class="mini-item added" data-q="1"><span class="mi-name">Zinger Burger</span><span class="num">AED 15</span><span class="chip chip--ok"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m5 13 4 4L19 7" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>Added</span></div>
            <p class="mi-head" data-q="2">Goes well with your order</p>
            <div class="mini-item pick" data-q="3"><span class="mi-name">Fresh Lime Juice</span><span class="num">AED 8</span><span class="mi-add">+</span></div>
          </div>
        </div>
      </div>

      <div class="panel" id="panel-back" role="tabpanel" aria-labelledby="tab-back">
        <div class="panel-list">
          <h3 class="panel-title">More regulars</h3>
          <p class="card-title">Stamp cards, feedback and posters bring customers back.</p>
          <ul class="ticks">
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
          <figure class="shot wide">
            <img class="shot-img" src="/landing/shot-posters.jpg" alt="Four WhatsApp posters made by WhatsOrder for Chai Xpress items, each with a price and an order on WhatsApp QR code" width="1100" height="458" loading="lazy" data-q="1">
            <figcaption>
              <h3>Posters made from your menu</h3>
              <p>Pick an item and a look, then share it on WhatsApp.</p>
            </figcaption>
          </figure>
          <figure class="shot">
            <div class="shot-ui" aria-hidden="true" data-no-i18n>
              <div class="msg" data-q="2"><span class="msg-head">Daily recap, Tuesday</span>Solid Tuesday: <b>41 orders, AED 1,490</b>, your best in 4 weeks. <b>Karak Tea is rising</b> (+30% on last week). Make it today's hero: pair it with samosa from 4 to 6 PM to lift your quiet hour.</div>
            </div>
            <figcaption>
              <h3>A morning recap that tells you what to do</h3>
              <p>AI reads yesterday's sales against your usual weekday and sends one clear move for today.</p>
            </figcaption>
          </figure>
          <figure class="shot">
            <img class="shot-img" src="/landing/shot-feedback.jpg" alt="The customer feedback page: average rating 5.0 from a verified completed order" width="900" height="395" loading="lazy" data-q="3">
            <figcaption>
              <h3>Feedback tied to the exact order</h3>
              <p>Every completed order asks one question, so you can spot a bad night by item and fix it.</p>
            </figcaption>
          </figure>
        </div>
      </div>

      <div class="panel" id="panel-close" role="tabpanel" aria-labelledby="tab-close">
        <div class="panel-list">
          <h3 class="panel-title">An easier close</h3>
          <p class="card-title">Close the shift with a drawer that matches.</p>
          <ul class="ticks">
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
                <div data-q="1"><span class="lab">Opening float</span><span class="num">AED 300</span></div>
                <div data-q="2"><span class="lab">Cash sales</span><span class="num">AED 1,240</span></div>
                <div class="out" data-q="3"><span class="lab">Paid out, milk supplier</span><span class="num">−AED 180</span></div>
                <div data-q="4"><span class="lab">Counted</span><span class="num">AED 1,360</span></div>
                <div class="result" data-q="5"><span class="lab">Variance</span><span class="chip chip--ok"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m5 13 4 4L19 7" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>Balanced, AED 0</span></div>
              </div>
            </div>
            <figcaption>
              <h3>A cash drawer that ties out</h3>
              <p>Open a shift, log pay-outs as they happen, count at close. The app shows any difference straight away.</p>
            </figcaption>
          </figure>
        </div>
      </div>
      <div class="switch-nav">
        <button type="button" class="sw-btn" data-step="-1" aria-label="Previous"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M20 12H5m0 0 6-6m-6 6 6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
        <button type="button" class="sw-btn" data-step="1" aria-label="Next"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M4 12h15m0 0-6-6m6 6-6 6" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg></button>
      </div>
    </div>
  </div>
</section>
<section class="sheet-sec sand" id="coach">
  <div class="container coach-grid">
    <figure class="coach-phone" aria-label="Example Daily Coach message on WhatsApp">
      <div class="coach-head"><span class="ava" aria-hidden="true"><img src="/icons/whatsorder-mark.png" alt="" width="26" height="26"></span><span><b>WhatsOrder</b><small>Daily Coach</small></span></div>
      <div class="coach-chat" data-no-i18n>
        <div class="coach-msg" data-q="1">
          <p class="cm-title">Daily Coach, Tuesday</p>
          <p data-q="2"><b>AED 1,200</b> sales from <b>80 orders</b>, AED 15 average.<br>6 more orders than last Tuesday.</p>
          <p data-q="3">Top sellers: Karak Tea, Zinger Burger.<br>Busiest: evening.</p>
          <p class="cm-sub" data-q="4">Today's priorities</p>
          <ol data-q="5">
            <li>Lunch: 4 orders against a usual 9. Put Samosa first at lunch and pair it with Karak Tea.</li>
            <li>Evening: your busiest time. Keep Zinger Burger in stock from 6 PM.</li>
          </ol>
          <time>7:00 AM</time>
        </div>
      </div>
      <figcaption>Example report with sample figures</figcaption>
    </figure>
    <div class="coach-copy">
<b class="coach-note">WhatsOrder AI</b><h2>Yesterday’s sales. Today’s priorities.</h2>
      <p class="lead">Before you open, WhatsOrder sends you yesterday in one message and what to do about it today.</p>
      <ul class="why why--stack">
        <li><span class="why-ic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M4 19V5m0 14h16M8 15l4-4 3 3 5-6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></span><div><h3>Yesterday in one message</h3><p>Sales, orders, payments, top sellers and your busiest hours, against the same day last week.</p></div></li>
        <li><span class="why-ic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M9 11.5 11.5 14 16 9" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/><circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.8"/></svg></span><div><h3>Today's priorities</h3><p>One clear move for each quiet part of the day, so you know what to push and when.</p></div></li>
        <li><span class="why-ic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M12 3.5 5 6.5v5c0 4.2 3 7.6 7 9 4-1.4 7-4.8 7-9v-5l-7-3Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg></span><div><h3>Numbers you can trust</h3><p>Every figure comes straight from your own orders. The AI only writes the words.</p></div></li>
      </ul>
      <p class="coach-note">Included in every plan, on from day one.</p>
    </div>
  </div>
</section>
<section class="sheet-sec" id="how">
  <div class="container">
    <div class="sec-head center">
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
    <figure class="stagepanel">
      <svg class="drift" aria-hidden="true" viewBox="0 0 1200 600" preserveAspectRatio="none" fill="none"><path d="M-50 520C200 430 330 560 560 470S960 300 1250 380"/><path d="M-50 450C220 360 360 500 600 400S980 240 1250 300"/><path d="M-50 380C240 290 390 440 640 330S1000 180 1250 220"/><path d="M-50 310C260 220 420 380 680 260S1020 120 1250 140"/><path d="M-50 240C280 150 450 320 720 190S1040 60 1250 60"/></svg>
      <button type="button" class="motion-toggle" aria-pressed="false" hidden><span class="m-pause">Pause animation</span><span class="m-play" hidden>Play animation</span></button>
      <div class="chat" data-no-i18n>
        <div class="chat-head"><span class="ava" aria-hidden="true">A</span><span>Customer on WhatsApp</span></div>
        <div class="chat-body">
          <p class="bubble" data-s="1">2 karak chai &amp; one zinger burger pls</p>
          <p class="bubble out" data-s="2">Anything else?</p>
          <p class="bubble" data-s="3">ya add a lime juice. deliver to rawdha 3 near the masjid</p>
          <p class="bubble" data-s="4">cash on delivery<time>8:41 PM</time></p>
          <p class="bubble typing" aria-hidden="true"><i></i><i></i><i></i></p>
        </div>
      </div>
      <div class="route" aria-hidden="true" data-s="5">
        <svg viewBox="0 0 24 24" fill="none"><path d="M4 12h15m0 0-6-6m6 6-6 6" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>
      </div>
      <div class="ticket" data-no-i18n>
        <div class="ticket-head"><span>New order</span><span class="num">8:41 PM</span></div>
        <div class="ticket-no">#1043</div>
        <div class="ticket-rows">
          <div data-s="6"><span>Karak Tea <span class="qty">×2</span></span><span class="num">AED&nbsp;4</span></div>
          <div data-s="7"><span>Zinger Burger <span class="qty">×1</span></span><span class="num">AED&nbsp;15</span></div>
          <div data-s="8"><span>Fresh Lime Juice <span class="qty">×1</span></span><span class="num">AED&nbsp;8</span></div>
        </div>
        <div class="ticket-meta" data-s="9">
          <div><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 21s7-6.4 7-11a7 7 0 1 0-14 0c0 4.6 7 11 7 11Z" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="10" r="2.4" stroke="currentColor" stroke-width="2"/></svg>Rawdha 3, near the masjid</div>
          <div><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="3" y="6" width="18" height="12" rx="2" stroke="currentColor" stroke-width="2"/><path d="M3 10h18" stroke="currentColor" stroke-width="2"/></svg>Cash on delivery</div>
        </div>
        <div class="ticket-total" data-s="10"><span>Total</span><span class="num" data-count="27">AED&nbsp;27</span></div>
        <div class="ticket-foot" data-s="11"><span class="chip chip--ok"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m5 13 4 4L19 7" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>Ready to make</span></div>
      </div>
      <figcaption>The same order, before and after WhatsOrder.</figcaption>
    </figure>
  </div>
</section>
<section class="proof-sec wo-place">
  <div class="container">
    <div class="split">
    <figure class="photo screen">
        <img src="/landing/shot-pwa-home.jpg" alt="The Chai Xpress ordering page on a phone: delivery, pickup, to car and dine-in, a stamp card two orders from a free burger, and an evening combo offer" width="720" height="1251" loading="lazy">
      </figure>
    <div class="place-copy">
      <h2>See it working in a real cafe.</h2>
      <p>WhatsOrder is built inside a working cafe, not a lab. Open the real menu, add a karak to your cart and see exactly what your customers would see.</p>
      <div class="live-row">
        <a class="btn btn--primary" href="/r/chaixpress">Order from the live menu</a>
        <span class="live" role="status">Live now</span>
      </div>
    </div>
    </div>
  </div>
</section>
<section class="sheet-sec" id="upsell">
  <div class="container">
    <div class="sec-head center">
      <h2>Checkout that upsells like your best waiter.</h2>
    </div>
    <figure class="pairing" aria-label="Diagram: a Zinger Burger is added, and of three items the one most ordered with it, Fresh Lime Juice, is suggested">
      <div class="pair-src" data-q="1"><span class="mi-name">Zinger Burger</span><span class="num">AED 15</span><span class="chip chip--ok"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m5 13 4 4L19 7" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>Added</span></div>
      <svg class="pair-lines" data-q="2" viewBox="0 0 600 120" preserveAspectRatio="none" aria-hidden="true"><path class="win" d="M300 0V60H100V120"/><path d="M300 60H300V120"/><path d="M300 60H500V120"/></svg>
      <div class="pair-row">
        <div class="pair-opt win" data-q="3"><span class="pair-tag"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m5 13 4 4L19 7" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>Most ordered with it</span><span class="mi-name">Fresh Lime Juice</span></div>
        <div class="pair-opt" data-q="3"><span class="pair-x" aria-hidden="true">×</span><span class="mi-name">Karak Tea</span></div>
        <div class="pair-opt" data-q="3"><span class="pair-x" aria-hidden="true">×</span><span class="mi-name">Samosa</span></div>
      </div>
    </figure>
    <ul class="why">
      <li><span class="why-ic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M13 3 5 14h6l-1 7 8-11h-6l1-7Z" stroke="currentColor" stroke-width="1.8" stroke-linejoin="round"/></svg></span><div><h3>One suggestion, never pushy</h3><p>Customers see one add-on that fits what is already in their cart.</p></div></li>
      <li><span class="why-ic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><circle cx="12" cy="12" r="8.5" stroke="currentColor" stroke-width="1.8"/><path d="M12 12 16 8" stroke="currentColor" stroke-width="1.8" stroke-linecap="round"/></svg></span><div><h3>Learned from your own orders</h3><p>WhatsOrder counts what your customers order together. No setup and no personal data.</p></div></li>
      <li><span class="why-ic" aria-hidden="true"><svg viewBox="0 0 24 24" fill="none"><path d="M4 19V5m0 14h16M8 15l4-4 3 3 5-6" stroke="currentColor" stroke-width="1.8" stroke-linecap="round" stroke-linejoin="round"/></svg></span><div><h3>Sharper as you sell</h3><p>Every order you take makes the next suggestion more accurate.</p></div></li>
    </ul>
  </div>
</section>

<section class="money" id="math">
  <svg class="drift" aria-hidden="true" viewBox="0 0 1200 600" preserveAspectRatio="none" fill="none"><path d="M-50 520C200 430 330 560 560 470S960 300 1250 380"/><path d="M-50 450C220 360 360 500 600 400S980 240 1250 300"/><path d="M-50 380C240 290 390 440 640 330S1000 180 1250 220"/><path d="M-50 310C260 220 420 380 680 260S1020 120 1250 140"/><path d="M-50 240C280 150 450 320 720 190S1040 60 1250 60"/></svg>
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
        <span class="k">WhatsOrder Starter, founding offer (AED 99 a month)</span>
        <span class="v" id="flatOut">AED 99</span>
      </div>
      <div class="keep">
        <div class="k">You keep, every month</div>
        <div class="v" id="keepOut">AED 5,301</div>
        <div class="yr" id="yrOut">≈ AED 63,612 a year back in your pocket</div>
      </div>
    </div>
  </div>
</section>

<section class="sheet-sec" id="compare">
  <div class="container">
    <div class="sec-head center">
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
        <tr><th scope="row">What it costs you</th><td class="mkt"><small class="col-lbl">Marketplace app</small><span><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M6 6l12 12M18 6 6 18" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>A cut of all sales</span></td><td class="wo"><small class="col-lbl">WhatsOrder</small><span><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m5 13 4 4L19 7" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>From AED 99 flat / month</span></td></tr>
      </tbody>
    </table>
  </div>
</section>

<section class="sheet-sec sand" id="pricing">
  <div class="container">
    <div class="sec-head center">
      <h2>Simple flat plans. Free for the first 14 days.</h2>
      <p class="lead">One flat monthly price, never a percentage of your sales. Founding restaurants pay AED 99 a month for their first year.</p>
    </div>
    <div class="offer">
      <div class="receipt" aria-label="Starter plan price summary">
        <div class="rc-head">
          <b>WhatsOrder Starter</b>
          <span>Founding offer: AED 99 a month for your first year. First 50 restaurants.</span>
        </div>
        <div class="rc-row"><span>Per month, first year</span><span data-no-i18n>AED 99</span></div>
        <div class="rc-row"><span>Per month, from year two</span><span data-no-i18n>AED 149</span></div>
        <div class="rc-row"><span>Commission on orders</span><span data-no-i18n>AED 0</span></div>
        <div class="rc-row"><span>Setup help</span><span>Free</span></div>
        <div class="rc-row"><span>First 14 days</span><span>Free</span></div>
        <div class="rc-total"><span>Due today</span><span data-no-i18n>AED 0</span></div>
      </div>
      <div class="price-side">
        <h3>Starter includes</h3>
        <ul class="incl ticks">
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
        <p class="tier-sub offer-line">Founding offer: AED 99 a month in your first year</p>
        <ul class="ticks">
          <li>Everything listed above</li>
          <li>Full staff management: rosters, attendance, leave and payroll</li>
          <li>4 dashboard logins</li>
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
        <ul class="ticks">
          <li>Everything in Starter</li>
          <li>Marketing posters with AI artwork</li>
          <li>Share posters with your customers on WhatsApp</li>
          <li>WhatsApp chat inbox with AI replies</li>
          <li>Finance, recipe costing and bill scanning</li>
          <li>Scheduled orders</li>
          <li>10 dashboard logins</li>
          <li>100 AI images a month</li>
        </ul>
        <a class="btn btn--primary" href="/try?src=home">Start 14-day free trial</a>
      </article>
      <article class="tier">
        <h3>Personalised</h3>
        <p class="tier-for">For groups, cloud kitchens and several branches</p>
        <p class="tier-price"><span class="tier-from">From</span> <span data-no-i18n>AED 599</span> <small>/ month</small></p>
        <p class="tier-sub">Priced for the branches you run</p>
        <ul class="ticks">
          <li>Everything in Growth</li>
          <li>Custom pricing for more branches</li>
          <li>Up to 50 dashboard logins</li>
          <li>300 or more AI images a month</li>
          <li>Setup done for you</li>
          <li>Priority support on WhatsApp</li>
        </ul>
        <a class="btn" href="https://wa.me/971551150068?text=Hi%20WhatsOrder%2C%20I%20would%20like%20to%20talk%20about%20the%20Personalised%20plan." target="_blank" rel="noopener"><svg class="wa" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15l-1.3 4.8 4.9-1.3A10 10 0 1 0 12 2Zm5.4 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .1-1.6-.1-.4-.1-.9-.3-1.5-.6-2.6-1.1-4.3-3.8-4.4-4-.1-.2-1-1.3-1-2.6 0-1.2.6-1.8.9-2 .2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 1.9c.1.2.1.3 0 .5l-.4.5-.3.3c-.1.2-.3.3-.1.6.2.3.8 1.3 1.7 2 1.1.9 2 1.2 2.3 1.4.2.1.4.1.6-.1l.7-.9c.2-.3.4-.2.6-.1l1.8.9c.3.1.4.2.5.3 0 .2 0 .8-.3 1.4Z"/></svg>Talk to us on WhatsApp</a>
      </article>
    </div>
    <aside class="staff-offer" aria-labelledby="staffOfferTitle">
      <div class="staff-offer-copy">
        <b class="staff-offer-name" data-no-i18n>WhatsOrder Staff</b>
        <h3 id="staffOfferTitle">Only need to manage your team?</h3>
        <p>Rosters, attendance, leave, payroll and staff documents, without ordering. One location, up to 25 employees.</p>
      </div>
      <div class="staff-offer-buy">
        <p class="tier-price"><span data-no-i18n>AED 49</span> <small>/ month</small></p>
        <p class="tier-sub">or AED 490 a year (2 months free)</p>
        <a class="btn" href="/staff">See WhatsOrder Staff</a>
      </div>
    </aside>
    <p class="tiers-note">Your 14-day free trial includes every Growth feature. No card needed.</p>
  </div>
</section>

<section class="sheet-sec" id="faq">
  <div class="container faq-wrap">
    <div class="faq-head">
      <h2>The questions owners ask first.</h2>
      <p class="lead">Still unsure about something? Message us on WhatsApp and a person will answer.</p>
    </div>
    <div class="faq-list">
      <details open>
        <summary>How does the 14-day free trial work? <span class="chev"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></span></summary>
        <p>Build your menu, share your link and take real orders for 14 days at no cost, with every Growth feature switched on. If you carry on, pick a plan. Ask us to confirm eligibility before your first payment. Founding restaurants on Starter pay AED 99 a month, for their first year, then AED 149 a month. If not, you stop. There is no commission either way.</p>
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
        <summary>Can I use only the staff features? <span class="chev"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></span></summary>
        <p>Yes. WhatsOrder Staff works on its own for AED 49 a month or AED 490 a year. It covers one location and up to 25 employees. You get 14 days free, with no card needed. Starter, Growth and Personalised already include staff management, so you don't need both.</p>
      </details>
      <details>
        <summary>Is there any commission? <span class="chev"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></span></summary>
        <p>None. WhatsOrder is a flat monthly fee. We never take a percentage of your sales.</p>
      </details>
      <details>
        <summary>How do I get help? <span class="chev"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 5v14M5 12h14" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg></span></summary>
        <p>Message us on WhatsApp. WhatsOrder is built in the UAE by people who run a cafe themselves.</p>
      </details>
    </div>
  </div>
</section>

<section class="close" id="contact">
  <svg class="drift" aria-hidden="true" viewBox="0 0 1200 600" preserveAspectRatio="none" fill="none"><path d="M-50 520C200 430 330 560 560 470S960 300 1250 380"/><path d="M-50 450C220 360 360 500 600 400S980 240 1250 300"/><path d="M-50 380C240 290 390 440 640 330S1000 180 1250 220"/><path d="M-50 310C260 220 420 380 680 260S1020 120 1250 140"/><path d="M-50 240C280 150 450 320 720 190S1040 60 1250 60"/></svg>
  <div class="container close-grid">
    <div class="close-copy">
<h2>Try it with your own menu.</h2>
      <p>Start your 14-day free trial, or message us and we'll set it up with you.</p>
      <div class="cta-row">
        <a class="btn btn--light btn--lg" href="/try?src=home">Start 14-day free trial</a>
        <a class="btn btn--ghost-dark btn--lg" href="https://wa.me/971551150068?text=Hi%20WhatsOrder%2C%20I%20would%20like%20to%20start%20a%20free%20trial%20for%20my%20restaurant." target="_blank" rel="noopener"><svg class="wa" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true"><path d="M12 2a10 10 0 0 0-8.6 15l-1.3 4.8 4.9-1.3A10 10 0 1 0 12 2Zm5.4 14.1c-.2.6-1.3 1.2-1.8 1.2-.5.1-1 .1-1.6-.1-.4-.1-.9-.3-1.5-.6-2.6-1.1-4.3-3.8-4.4-4-.1-.2-1-1.3-1-2.6 0-1.2.6-1.8.9-2 .2-.3.5-.3.7-.3h.5c.2 0 .4 0 .6.5l.8 1.9c.1.2.1.3 0 .5l-.4.5-.3.3c-.1.2-.3.3-.1.6.2.3.8 1.3 1.7 2 1.1.9 2 1.2 2.3 1.4.2.1.4.1.6-.1l.7-.9c.2-.3.4-.2.6-.1l1.8.9c.3.1.4.2.5.3 0 .2 0 .8-.3 1.4Z"/></svg>Message us on WhatsApp</a>
      </div>
      <p class="cta-mail">Prefer email? <a href="mailto:whatsorder.ae@gmail.com?subject=WhatsOrder%20free%20trial" data-no-i18n>whatsorder.ae@gmail.com</a></p>
    </div>
    <div class="ticket" aria-hidden="true" data-no-i18n>
      <div class="ticket-head"><span>New order</span><span class="num">8:44 PM</span></div>
      <div class="ticket-no">#1044</div>
      <div class="ticket-rows">
        <div><span>Karak Tea <span class="qty">×3</span></span><span class="num">AED&nbsp;6</span></div>
      </div>
      <div class="ticket-meta"><div>Car pickup</div></div>
      <div class="ticket-total"><span>Total</span><span class="num">AED&nbsp;6</span></div>
      <div class="ticket-foot"><span class="chip chip--ok"><svg viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="m5 13 4 4L19 7" stroke="currentColor" stroke-width="2.4" stroke-linecap="round" stroke-linejoin="round"/></svg>Ready to make</span></div>
    </div>
  </div>
</section>

</main>

<footer class="site-foot">
  <div class="container">
    <div class="foot-mast"><img src="/icons/whatsorder-mark.png" alt="" width="72" height="72">WhatsOrder</div>
    <p class="foot-tag">Commission-free WhatsApp ordering for cafes and small restaurants. Built in UAE.</p>
    <nav class="foot-cols" aria-label="Footer">
      <div class="link-col">
        <p class="link-col-h">Get more orders</p>
        <a href="#features" data-tab="tab-orders">Direct WhatsApp orders</a>
        <a href="#upsell">Checkout upsell</a>
        <a href="#features" data-tab="tab-upsize">Group orders and offers</a>
        <a href="/r/chaixpress">Live demo</a>
      </div>
      <div class="link-col">
        <p class="link-col-h">Bring customers back</p>
        <a href="#features" data-tab="tab-back">Stamp-card loyalty</a>
        <a href="#features" data-tab="tab-back">Feedback after every order</a>
        <a href="#features" data-tab="tab-back">WhatsApp posters</a>
      </div>
      <div class="link-col">
        <p class="link-col-h">Run your cafe</p>
        <a href="#features" data-tab="tab-orders">Order board and kitchen tickets</a>
        <a href="#features" data-tab="tab-close">Shift cash-up</a>
        <a href="/staff">Staff management</a>
        <a href="#coach">Daily coach on WhatsApp</a>
      <a href="#math">Commission calculator</a>
      </div>
      <div class="link-col">
        <p class="link-col-h">Company</p>
        <a href="#pricing">Pricing</a>
        <a href="#faq">FAQ</a>
        <a href="/jobs">Restaurant jobs</a>
        <a href="/jobs/post">Post a job</a>
        <a href="/privacy">Privacy</a>
      </div>
      <div class="link-col">
        <p class="link-col-h">Support</p>
        <a href="https://wa.me/971551150068?text=Hi%20WhatsOrder%2C%20I%20would%20like%20to%20start%20a%20free%20trial%20for%20my%20restaurant." target="_blank" rel="noopener">WhatsApp us</a>
        <a href="mailto:whatsorder.ae@gmail.com" data-no-i18n>whatsorder.ae@gmail.com</a>
      </div>
    </nav>
    <div class="foot-bottom" data-no-i18n>
      <span>© <span id="yr"></span> WhatsOrder</span>
      <span>@whatsorder.ae</span>
      <span>whatsorder.ae@gmail.com</span>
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

  // commission calculator: the totals glide to their new values as the slider moves
  (function(){
    var vol = document.getElementById('vol');
    if(!vol) return;
    var fmt = new Intl.NumberFormat('en-AE');
    var RATE = 0.27, FLAT = 99;
    var reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    function totals(m){ var comm = Math.round(m * RATE); return { m: m, comm: comm, keep: comm - FLAT }; }
    var shown = totals(+vol.value), raf = 0;
    function paint(v){
      var t = window.__woCalcI18n || { month: '/ month', yr: '≈ AED {v} a year back in your pocket' };
      var keep = Math.round(v.keep);
      document.getElementById('volOut').innerHTML = 'AED ' + fmt.format(Math.round(v.m)) + ' <small>' + t.month + '</small>';
      document.getElementById('commOut').textContent = '−AED ' + fmt.format(Math.round(v.comm));
      document.getElementById('flatOut').textContent = 'AED ' + FLAT;
      document.getElementById('keepOut').textContent = 'AED ' + fmt.format(keep);
      document.getElementById('yrOut').textContent = t.yr.replace('{v}', fmt.format(keep * 12));
    }
    function render(){
      var target = totals(+vol.value);
      cancelAnimationFrame(raf);
      if(reduce){ shown = target; paint(shown); return; }
      var from = shown, t0 = performance.now(), D = 320;
      (function step(now){
        var k = Math.min(1, (now - t0) / D), e = 1 - Math.pow(1 - k, 3);
        shown = { m: from.m + (target.m - from.m) * e, comm: from.comm + (target.comm - from.comm) * e, keep: from.keep + (target.keep - from.keep) * e };
        paint(shown);
        if(k < 1) raf = requestAnimationFrame(step); else { shown = target; paint(shown); }
      })(t0);
    }
    vol.addEventListener('input', render);
    window.__woCalcRender = function(){ cancelAnimationFrame(raf); shown = totals(+vol.value); paint(shown); };
    window.__woCalcRender();
  })();

  // ===== i18n (EN / AR / ML) =====
  (function(){
    var AR = {
      "Run your restaurant.": "أدِر مطعمك",
      "From one place.": "من مكان واحد.",
      "Manage orders, staff and expenses. Get your daily report on WhatsApp.": "أدِر الطلبات والموظفين والمصروفات، واستلم تقريرك اليومي عبر واتساب.",
      "Explore features": "استكشف المزايا",
      "Sample shift": "وردية تجريبية",
      "Live orders": "الطلبات المباشرة",
      "Zinger Burger": "برجر زنجر",
      "2 × Karak": "٢ × كرك",
      "Fresh Lime Juice": "عصير ليمون طازج",
      "New": "جديد",
      "Preparing": "قيد التحضير",
      "Ready": "جاهز",
      "Daily report": "التقرير اليومي",
      "Sales": "المبيعات",
      "Orders": "الطلبات",
      "Average order": "متوسط الطلب",
      "Chai Xpress · Ajman": "تشاي إكسبرس · عجمان",
      "Founder-operated pilot": "تجربة في مقهى يديره المؤسس",
      "20 Jun – 13 Dec 2026": "٢٠ يونيو – ١٣ ديسمبر ٢٠٢٦",
      "Completed orders": "طلبات مكتملة",
      "Shifts closed": "ورديات مغلقة",
      "Active ordering days": "أيام شهدت طلبات",
      "From the first order to cash-up.": "من أول طلب إلى تسوية الصندوق.",
      "Team": "الفريق",
      "Weekly roster on each person’s phone": "جدول أسبوعي على هاتف كل موظف",
      "GPS clock-in at the shop": "تسجيل الحضور في المحل عبر GPS",
      "Leave requests and salary advances": "طلبات الإجازة وسلف الرواتب",
      "Payroll and payslips": "الرواتب وقسائم الراتب",
      "Visa and health card expiry reminders": "تذكير بانتهاء التأشيرة والبطاقة الصحية",
      "See staff management": "اطّلع على إدارة الموظفين",
      "Staff management": "إدارة الموظفين",
      "Full staff management: rosters, attendance, leave and payroll": "إدارة كاملة للموظفين: الجداول والحضور والإجازات والرواتب",
      "4 dashboard logins": "4 حسابات دخول إلى لوحة التحكم",
      "10 dashboard logins": "10 حسابات دخول إلى لوحة التحكم",
      "Up to 50 dashboard logins": "حتى 50 حساب دخول إلى لوحة التحكم",
      "Only need to manage your team?": "تحتاج إلى إدارة فريقك فقط؟",
      "Rosters, attendance, leave, payroll and staff documents, without ordering. One location, up to 25 employees.": "الجداول والحضور والإجازات والرواتب ووثائق الموظفين، من دون نظام الطلبات. لفرع واحد وحتى 25 موظفاً.",
      "or AED 490 a year (2 months free)": "أو 490 درهماً سنوياً (شهران مجاناً)",
      "See WhatsOrder Staff": "اكتشف WhatsOrder Staff",
      "Can I use only the staff features?": "هل يمكنني استخدام مزايا إدارة الموظفين فقط؟",
      "Yes. WhatsOrder Staff works on its own for AED 49 a month or AED 490 a year. It covers one location and up to 25 employees. You get 14 days free, with no card needed. Starter, Growth and Personalised already include staff management, so you don't need both.": "نعم. يعمل WhatsOrder Staff بشكل مستقل مقابل 49 درهماً شهرياً أو 490 درهماً سنوياً، لفرع واحد وحتى 25 موظفاً. تحصل على 14 يوماً مجاناً من دون بطاقة. باقات ستارتر والنمو والمخصّصة تشمل إدارة الموظفين، فلا تحتاج إلى الاثنين معاً.",
      "See who’s on shift.": "اعرف من يعمل الآن.",
      "Staff clock in and out from their phones. Check attendance before the next handover.": "يسجّل الموظفون الحضور والانصراف من هواتفهم. راجع الحضور قبل تسليم الوردية.",
      "Morning team": "فريق الصباح",
      "Counter": "الكاشير",
      "Kitchen": "المطبخ",
      "Delivery": "التوصيل",
      "Finance": "المالية",
      "See what every recipe costs.": "اعرف تكلفة كل وصفة.",
      "With Growth, scan supplier bills and cost recipes. Compare ingredient costs with the selling price before you change the menu.": "مع باقة النمو، امسح فواتير الموردين واحسب تكلفة الوصفات. قارن تكلفة المكونات بسعر البيع قبل تعديل القائمة.",
      "Recipe costing": "تكلفة الوصفة",
      "Selling price": "سعر البيع",
      "Ingredients": "المكونات",
      "Food cost": "نسبة تكلفة الطعام",
      "Illustrative example": "مثال توضيحي",
      "WhatsOrder AI": "ذكاء واتس أوردر الاصطناعي",
      "Yesterday’s sales. Today’s priorities.": "مبيعات الأمس وأولويات اليوم.",
      "Try it with your own menu.": "جرّبه مع قائمة مطعمك.",
      "With WhatsOrder you get more direct orders, more regulars and an easier close.": "مع واتس أوردر تحصل على طلبات مباشرة أكثر، وزبائن دائمين أكثر، وإقفال أسهل لليوم.",
      "More direct orders": "طلبات مباشرة أكثر",
      "Bigger orders": "طلبات أكبر",
      "More regulars": "زبائن دائمون أكثر",
      "An easier close": "إقفال أسهل",
      "Your own menu link sends orders straight to WhatsApp.": "رابط قائمتك الخاص يرسل الطلبات مباشرة إلى واتساب.",
      "Every checkout suggests the add-on your customers usually pick.": "كل عملية دفع تقترح الإضافة التي يختارها زبائنك عادةً.",
      "Stamp cards, feedback and posters bring customers back.": "بطاقات الأختام والتقييمات والملصقات تعيد زبائنك إليك.",
      "Close the shift with a drawer that matches.": "أقفل الوردية والدرج مطابق.",
      "Goes well with your order, at checkout": "«يناسب طلبك» عند الدفع",
      "Sizes and add-ons": "الأحجام والإضافات",
      "Offers and combo deals": "العروض والوجبات المجمّعة",
      "Group orders for offices": "طلبات جماعية للمكاتب",
      "Promo codes (Growth)": "أكواد الخصم (باقة النمو)",
      "How the suggestion works": "كيف يعمل الاقتراح",
      "Checkout that upsells like your best waiter.": "صفحة دفع تبيع الإضافات مثل أفضل نادل لديك.",
      "Most ordered with it": "الأكثر طلباً معه",
      "One suggestion, never pushy": "اقتراح واحد، بلا إلحاح",
      "Customers see one add-on that fits what is already in their cart.": "يرى الزبون إضافة واحدة تناسب ما في سلته.",
      "Learned from your own orders": "مستفاد من طلباتك أنت",
      "WhatsOrder counts what your customers order together. No setup and no personal data.": "واتس أوردر يحسب ما يطلبه زبائنك معاً. بلا إعداد وبلا بيانات شخصية.",
      "Sharper as you sell": "أدق كلما بعت أكثر",
      "Every order you take makes the next suggestion more accurate.": "كل طلب تستقبله يجعل الاقتراح التالي أدق.",
      "Get more orders": "احصل على طلبات أكثر",
      "Direct WhatsApp orders": "طلبات واتساب مباشرة",
      "Checkout upsell": "اقتراحات عند الدفع",
      "Group orders and offers": "الطلبات الجماعية والعروض",
      "WhatsApp posters": "ملصقات واتساب",
      "Run your cafe": "أدر مقهاك",
      "Order board and kitchen tickets": "لوحة الطلبات وتذاكر المطبخ",
      "Shift cash-up": "إقفال صندوق الوردية",
      "Commission calculator": "حاسبة العمولة",
      "Company": "الشركة",
      "Support": "الدعم",
      "WhatsApp us": "راسلنا على واتساب",
      "Menu": "القائمة",
      "Product": "المنتج",
      "Log in": "تسجيل الدخول",
      "A business coach in your WhatsApp every morning.": "مدرّب لأعمالك على واتساب كل صباح.",
      "Before you open, WhatsOrder sends you yesterday in one message and what to do about it today.": "قبل أن تفتح، يرسل لك واتس أوردر ملخص أمس في رسالة واحدة وما عليك فعله اليوم.",
      "Yesterday in one message": "أمس في رسالة واحدة",
      "Sales, orders, payments, top sellers and your busiest hours, against the same day last week.": "المبيعات والطلبات والمدفوعات والأكثر مبيعاً وأوقات الذروة، مقارنةً بنفس اليوم من الأسبوع الماضي.",
      "Today's priorities": "أولويات اليوم",
      "One clear move for each quiet part of the day, so you know what to push and when.": "خطوة واضحة لكل فترة هادئة من اليوم، لتعرف ماذا تروّج ومتى.",
      "Numbers you can trust": "أرقام يمكنك الوثوق بها",
      "Every figure comes straight from your own orders. The AI only writes the words.": "كل رقم يأتي مباشرة من طلباتك. الذكاء الاصطناعي يكتب الكلمات فقط.",
      "Included in every plan, on from day one.": "متاح في كل الباقات، ومفعّل من اليوم الأول.",
      "Example report with sample figures": "تقرير مثال بأرقام توضيحية",
      "Daily coach on WhatsApp": "المدرّب اليومي على واتساب",
      "Pause animation": "إيقاف الحركة مؤقتاً",
      "Play animation": "تشغيل الحركة",
      "What your customer sees": "ما يراه عميلك",
      "What your counter sees": "ما يراه فريق الكاونتر",
      "Posters made from your menu": "ملصقات مصنوعة من قائمتك",
      "Pick an item and a look, then share it on WhatsApp.": "اختر صنفاً وتصميماً، ثم شاركه على واتساب.",
      "Try a live cafe menu": "جرّب قائمة مقهى حقيقية",
      "See it working in a real cafe.": "شاهده يعمل في مقهى حقيقي.",
      "Every WhatsApp chat becomes a ticket your kitchen can read.": "كل محادثة واتساب تتحول إلى تذكرة يقرؤها مطبخك.",
      "No more copying orders from chats onto paper.": "لا مزيد من نسخ الطلبات من المحادثات على الورق.",
      "Close the day in minutes, with a drawer that matches.": "أغلق يومك في دقائق، والدرج مطابق.",
      "Live at Chai Xpress, Ajman": "يعمل الآن في تشاي إكسبريس، عجمان",
      "For cafes and small restaurants in the UAE": "للمقاهي والمطاعم الصغيرة في الإمارات",
      "From": "ابتداءً من",
      "WhatsOrder gives your cafe its own menu link, turns each chat into a clean order ticket, and remembers every customer. No commission, ever.": "واتس أوردر يمنح مقهاك رابط قائمة خاصاً به، ويحوّل كل محادثة إلى تذكرة طلب واضحة، ويتذكّر كل عميل. من دون أي عمولة، أبداً.",
      "Founding offer: AED 99 a month for your first year. First 50 restaurants.": "عرض المؤسسين: 99 درهماً شهرياً خلال سنتك الأولى. لأول 50 مطعماً.",
      "a month in your first year (founding offer)": "شهرياً خلال سنتك الأولى (عرض المؤسسين)",
      "WhatsOrder Starter, founding offer (AED 99 a month)": "باقة ستارتر من واتس أوردر، عرض المؤسسين (99 درهماً شهرياً)",
      "After the founding year, Starter is AED 149 a month.": "بعد سنة المؤسسين، باقة ستارتر بسعر 149 درهماً شهرياً.",
      "Marketing posters made from your menu (Growth)": "ملصقات تسويقية من قائمتك (باقة النمو)",
      "From AED 99 flat / month": "من 99 درهماً ثابتة شهرياً",
      "Simple flat plans. Free for the first 14 days.": "باقات بسيطة بسعر ثابت. مجاناً أول 14 يوماً.",
      "One flat monthly price, never a percentage of your sales. Founding restaurants pay AED 99 a month for their first year.": "سعر شهري ثابت واحد، ولا نسبة من مبيعاتك أبداً. المطاعم المؤسِّسة تدفع 99 درهماً شهرياً خلال سنتها الأولى.",
      "Founding offer · first 50 restaurants": "عرض المؤسسين · لأول 50 مطعماً",
      "Per month, first year": "في الشهر، السنة الأولى",
      "Per month, from year two": "في الشهر، من السنة الثانية",
      "Starter includes": "تشمل باقة ستارتر",
      "Starter": "ستارتر",
      "For a single cafe starting direct orders": "لمقهى واحد يبدأ بالطلبات المباشرة",
      "/ month": "/ شهرياً",
      "or AED 1,490 a year": "أو 1,490 درهماً سنوياً",
      "Founding offer: AED 99 a month in your first year": "عرض المؤسسين: 99 درهماً شهرياً في سنتك الأولى",
      "Everything listed above": "كل ما سبق ذكره",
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
      "100 AI images a month": "100 صورة بالذكاء الاصطناعي شهرياً",
      "Personalised": "مخصص",
      "For groups, cloud kitchens and several branches": "للمجموعات والمطابخ السحابية والفروع المتعددة",
      "Priced for the branches you run": "بسعر يناسب عدد فروعك",
      "Everything in Growth": "كل ما في باقة النمو",
      "Custom pricing for more branches": "تسعير خاص للفروع الإضافية",
      "300 or more AI images a month": "300 صورة أو أكثر بالذكاء الاصطناعي شهرياً",
      "Setup done for you": "نتولّى الإعداد عنك",
      "Priority support on WhatsApp": "دعم ذو أولوية على واتساب",
      "Talk to us on WhatsApp": "تحدّث معنا على واتساب",
      "Your 14-day free trial includes every Growth feature. No card needed.": "تجربتك المجانية لمدة 14 يوماً تشمل كل مزايا باقة النمو. لا حاجة إلى بطاقة.",
      "Build your menu, share your link and take real orders for 14 days at no cost, with every Growth feature switched on. If you carry on, pick a plan. Ask us to confirm eligibility before your first payment. Founding restaurants on Starter pay AED 99 a month, for their first year, then AED 149 a month. If not, you stop. There is no commission either way.": "أنشئ قائمتك، شارك رابطك واستقبل طلبات حقيقية لمدة 14 يوماً من دون أي تكلفة، مع تفعيل كل مزايا باقة النمو. إن أردت الاستمرار، اختر باقة. اطلب منا تأكيد أهليتك قبل أول دفعة. المطاعم المؤسِّسة على باقة ستارتر تدفع 99 درهماً شهرياً، خلال سنتها الأولى، ثم 149 درهماً شهرياً. وإن لم ترد، تتوقف. لا عمولة في الحالتين.",
      "How it works": "كيف يعمل",
      "Features": "المزايا",
      "Pricing": "الأسعار",
      "FAQ": "الأسئلة الشائعة",
      "Live demo": "عرض مباشر",
      "Start free trial": "ابدأ التجربة المجانية",
      "Start free": "ابدأ مجاناً",
      "Language": "اللغة",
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
      "Message us on WhatsApp. WhatsOrder is built in the UAE by people who run a cafe themselves.": "راسلنا على واتساب. واتس أوردر صُنع في الإمارات العربية المتحدة على يد أشخاص يديرون مقهى بأنفسهم.",
      "Put your menu on WhatsApp today.": "ضع قائمتك على واتساب اليوم.",
      "Start your 14-day free trial, or message us and we'll set it up with you.": "ابدأ تجربتك المجانية لمدة 14 يوماً، أو راسلنا وسنجهّزها معك.",
      "Message us on WhatsApp": "راسلنا على واتساب",
      "Prefer email?": "تفضّل البريد الإلكتروني؟",
      "Commission-free WhatsApp ordering for cafes and small restaurants. Built in UAE.": "طلبات واتساب بلا عمولة للمقاهي والمطاعم الصغيرة. صُنع في الإمارات العربية المتحدة.",
      "Restaurant jobs": "وظائف المطاعم",
      "Post a job": "انشر وظيفة",
      "Privacy": "الخصوصية",
      "WhatsApp": "واتساب"
    };
    var ML = {
      "Run your restaurant.": "റെസ്റ്റോറന്റ് നടത്താം.",
      "From one place.": "ഒരിടത്തുനിന്ന്.",
      "Manage orders, staff and expenses. Get your daily report on WhatsApp.": "ഓർഡറുകളും ജീവനക്കാരും ചെലവുകളും നിയന്ത്രിക്കൂ. ദിവസത്തെ റിപ്പോർട്ട് വാട്സ്ആപ്പിൽ ലഭിക്കും.",
      "Explore features": "സവിശേഷതകൾ കാണുക",
      "Sample shift": "മാതൃകാ ഷിഫ്റ്റ്",
      "Live orders": "തത്സമയ ഓർഡറുകൾ",
      "Zinger Burger": "സിംഗർ ബർഗർ",
      "2 × Karak": "2 × കരക്ക്",
      "Fresh Lime Juice": "ഫ്രഷ് ലൈം",
      "New": "പുതിയത്",
      "Preparing": "തയ്യാറാക്കുന്നു",
      "Ready": "തയ്യാർ",
      "Daily report": "ദിവസ റിപ്പോർട്ട്",
      "Sales": "വിൽപ്പന",
      "Orders": "ഓർഡറുകൾ",
      "Average order": "ശരാശരി ഓർഡർ",
      "Chai Xpress · Ajman": "ചായ് എക്സ്പ്രസ് · അജ്മാൻ",
      "Founder-operated pilot": "സ്ഥാപകൻ നടത്തുന്ന കഫേയിലെ പരീക്ഷണം",
      "20 Jun – 13 Dec 2026": "20 ജൂൺ – 13 ഡിസംബർ 2026",
      "Completed orders": "പൂർത്തിയായ ഓർഡറുകൾ",
      "Shifts closed": "അവസാനിച്ച ഷിഫ്റ്റുകൾ",
      "Active ordering days": "ഓർഡറുകൾ ലഭിച്ച ദിവസങ്ങൾ",
      "From the first order to cash-up.": "ആദ്യ ഓർഡർ മുതൽ കണക്കു തീർക്കുന്നതുവരെ.",
      "Team": "ടീം",
      "Weekly roster on each person’s phone": "ഓരോരുത്തരുടെയും ഫോണിൽ ആഴ്ചത്തെ ഡ്യൂട്ടി റോസ്റ്റർ",
      "GPS clock-in at the shop": "കടയിൽ GPS വഴി ഹാജർ",
      "Leave requests and salary advances": "അവധി അപേക്ഷകളും ശമ്പള അഡ്വാൻസും",
      "Payroll and payslips": "ശമ്പളവും പേസ്ലിപ്പുകളും",
      "Visa and health card expiry reminders": "വിസ, ഹെൽത്ത് കാർഡ് കാലാവധി ഓർമ്മപ്പെടുത്തലുകൾ",
      "See staff management": "സ്റ്റാഫ് മാനേജ്മെന്റ് കാണൂ",
      "Staff management": "സ്റ്റാഫ് മാനേജ്മെന്റ്",
      "Full staff management: rosters, attendance, leave and payroll": "സമ്പൂർണ്ണ സ്റ്റാഫ് മാനേജ്മെന്റ്: റോസ്റ്റർ, ഹാജർ, അവധി, ശമ്പളം",
      "4 dashboard logins": "4 ഡാഷ്ബോർഡ് ലോഗിനുകൾ",
      "10 dashboard logins": "10 ഡാഷ്ബോർഡ് ലോഗിനുകൾ",
      "Up to 50 dashboard logins": "50 വരെ ഡാഷ്ബോർഡ് ലോഗിനുകൾ",
      "Only need to manage your team?": "ജീവനക്കാരെ മാത്രം മാനേജ് ചെയ്താൽ മതിയോ?",
      "Rosters, attendance, leave, payroll and staff documents, without ordering. One location, up to 25 employees.": "റോസ്റ്റർ, ഹാജർ, അവധി, ശമ്പളം, ജീവനക്കാരുടെ രേഖകൾ; ഓർഡറിംഗ് ഇല്ലാതെ. ഒരു ലൊക്കേഷൻ, 25 ജീവനക്കാർ വരെ.",
      "or AED 490 a year (2 months free)": "അല്ലെങ്കിൽ വർഷം AED 490 (2 മാസം സൗജന്യം)",
      "See WhatsOrder Staff": "WhatsOrder Staff കാണൂ",
      "Can I use only the staff features?": "സ്റ്റാഫ് ഫീച്ചറുകൾ മാത്രം ഉപയോഗിക്കാമോ?",
      "Yes. WhatsOrder Staff works on its own for AED 49 a month or AED 490 a year. It covers one location and up to 25 employees. You get 14 days free, with no card needed. Starter, Growth and Personalised already include staff management, so you don't need both.": "അതെ. WhatsOrder Staff മാസം AED 49 അല്ലെങ്കിൽ വർഷം AED 490 നിരക്കിൽ തനിയെ ഉപയോഗിക്കാം. ഒരു ലൊക്കേഷനും 25 ജീവനക്കാർ വരെയും. 14 ദിവസം സൗജന്യം, കാർഡ് വേണ്ട. സ്റ്റാർട്ടർ, ഗ്രോത്ത്, പേഴ്സണലൈസ്ഡ് പ്ലാനുകളിൽ സ്റ്റാഫ് മാനേജ്മെന്റ് ഉൾപ്പെട്ടിട്ടുണ്ട്, അതിനാൽ രണ്ടും വേണ്ട.",
      "See who’s on shift.": "ഷിഫ്റ്റിൽ ആരൊക്കെയുണ്ടെന്ന് കാണൂ.",
      "Staff clock in and out from their phones. Check attendance before the next handover.": "ജീവനക്കാർ ഫോണിൽ ഹാജർ രേഖപ്പെടുത്തുന്നു. ഷിഫ്റ്റ് കൈമാറും മുമ്പ് ഹാജർ പരിശോധിക്കൂ.",
      "Morning team": "രാവിലെ ജോലിക്കെത്തിയവർ",
      "Counter": "കൗണ്ടർ",
      "Kitchen": "അടുക്കള",
      "Delivery": "ഡെലിവറി",
      "Finance": "ധനകാര്യം",
      "See what every recipe costs.": "ഓരോ വിഭവത്തിന്റെയും ചെലവ് അറിയൂ.",
      "With Growth, scan supplier bills and cost recipes. Compare ingredient costs with the selling price before you change the menu.": "ഗ്രോത്ത് പ്ലാനിൽ വിതരണക്കാരുടെ ബില്ലുകൾ സ്കാൻ ചെയ്യാം. മെനു മാറ്റും മുമ്പ് ചേരുവകളുടെ ചെലവും വിൽപ്പനവിലയും താരതമ്യം ചെയ്യൂ.",
      "Recipe costing": "വിഭവത്തിന്റെ ചെലവ്",
      "Selling price": "വിൽപ്പനവില",
      "Ingredients": "ചേരുവകൾ",
      "Food cost": "ഭക്ഷണച്ചെലവ്",
      "Illustrative example": "ഉദാഹരണം",
      "WhatsOrder AI": "WhatsOrder AI",
      "Yesterday’s sales. Today’s priorities.": "ഇന്നലത്തെ വിൽപ്പന. ഇന്നത്തെ മുൻഗണനകൾ.",
      "Try it with your own menu.": "നിങ്ങളുടെ മെനു ഉപയോഗിച്ച് പരീക്ഷിക്കൂ.",
      "With WhatsOrder you get more direct orders, more regulars and an easier close.": "WhatsOrder-ൽ കൂടുതൽ നേരിട്ടുള്ള ഓർഡറുകൾ, കൂടുതൽ സ്ഥിരം കസ്റ്റമർമാർ, എളുപ്പമുള്ള ക്ലോസിംഗ്.",
      "More direct orders": "കൂടുതൽ നേരിട്ടുള്ള ഓർഡറുകൾ",
      "Bigger orders": "വലിയ ഓർഡറുകൾ",
      "More regulars": "കൂടുതൽ സ്ഥിരം കസ്റ്റമർമാർ",
      "An easier close": "എളുപ്പമുള്ള ക്ലോസിംഗ്",
      "Your own menu link sends orders straight to WhatsApp.": "നിങ്ങളുടെ സ്വന്തം മെനു ലിങ്ക് ഓർഡറുകൾ നേരെ വാട്ട്സ്ആപ്പിലേക്ക് എത്തിക്കുന്നു.",
      "Every checkout suggests the add-on your customers usually pick.": "ഓരോ ചെക്ക്ഔട്ടിലും നിങ്ങളുടെ കസ്റ്റമർമാർ സാധാരണ എടുക്കുന്ന ആഡ്-ഓൺ നിർദേശിക്കുന്നു.",
      "Stamp cards, feedback and posters bring customers back.": "സ്റ്റാമ്പ് കാർഡുകളും ഫീഡ്ബാക്കും പോസ്റ്ററുകളും കസ്റ്റമർമാരെ തിരികെ കൊണ്ടുവരുന്നു.",
      "Close the shift with a drawer that matches.": "ഡ്രോയറിലെ കാശ് കൃത്യമായി ഷിഫ്റ്റ് ക്ലോസ് ചെയ്യൂ.",
      "Goes well with your order, at checkout": "ചെക്ക്ഔട്ടിൽ 'നിങ്ങളുടെ ഓർഡറിനൊപ്പം നന്നായി ചേരുന്നത്'",
      "Sizes and add-ons": "സൈസുകളും ആഡ്-ഓണുകളും",
      "Offers and combo deals": "ഓഫറുകളും കോമ്പോ ഡീലുകളും",
      "Group orders for offices": "ഓഫീസുകൾക്കായി ഗ്രൂപ്പ് ഓർഡറുകൾ",
      "Promo codes (Growth)": "പ്രൊമോ കോഡുകൾ (ഗ്രോത്ത്)",
      "How the suggestion works": "നിർദേശം എങ്ങനെ പ്രവർത്തിക്കുന്നു",
      "Checkout that upsells like your best waiter.": "നിങ്ങളുടെ മികച്ച വെയിറ്ററെപ്പോലെ അധികം വിൽക്കുന്ന ചെക്ക്ഔട്ട്.",
      "Most ordered with it": "ഇതിനൊപ്പം ഏറ്റവും കൂടുതൽ ഓർഡർ ചെയ്യുന്നത്",
      "One suggestion, never pushy": "ഒരു നിർദേശം മാത്രം, നിർബന്ധമില്ല",
      "Customers see one add-on that fits what is already in their cart.": "കാർട്ടിൽ ഉള്ളതിന് ചേരുന്ന ഒരു ആഡ്-ഓൺ മാത്രം കസ്റ്റമർ കാണുന്നു.",
      "Learned from your own orders": "നിങ്ങളുടെ സ്വന്തം ഓർഡറുകളിൽ നിന്ന് പഠിച്ചത്",
      "WhatsOrder counts what your customers order together. No setup and no personal data.": "നിങ്ങളുടെ കസ്റ്റമർമാർ ഒരുമിച്ച് ഓർഡർ ചെയ്യുന്നവ WhatsOrder എണ്ണുന്നു. സെറ്റപ്പ് വേണ്ട, വ്യക്തിഗത വിവരങ്ങളും വേണ്ട.",
      "Sharper as you sell": "വിൽക്കുന്തോറും കൂടുതൽ കൃത്യം",
      "Every order you take makes the next suggestion more accurate.": "നിങ്ങൾ എടുക്കുന്ന ഓരോ ഓർഡറും അടുത്ത നിർദേശം കൂടുതൽ കൃത്യമാക്കുന്നു.",
      "Get more orders": "കൂടുതൽ ഓർഡറുകൾ നേടൂ",
      "Direct WhatsApp orders": "നേരിട്ടുള്ള വാട്ട്സ്ആപ്പ് ഓർഡറുകൾ",
      "Checkout upsell": "ചെക്ക്ഔട്ട് അപ്സെൽ",
      "Group orders and offers": "ഗ്രൂപ്പ് ഓർഡറുകളും ഓഫറുകളും",
      "WhatsApp posters": "വാട്ട്സ്ആപ്പ് പോസ്റ്ററുകൾ",
      "Run your cafe": "നിങ്ങളുടെ കഫേ നടത്തൂ",
      "Order board and kitchen tickets": "ഓർഡർ ബോർഡും കിച്ചൻ ടിക്കറ്റുകളും",
      "Shift cash-up": "ഷിഫ്റ്റ് ക്യാഷ്-അപ്പ്",
      "Commission calculator": "കമ്മീഷൻ കാൽക്കുലേറ്റർ",
      "Company": "കമ്പനി",
      "Support": "സഹായം",
      "WhatsApp us": "വാട്ട്സ്ആപ്പിൽ ബന്ധപ്പെടൂ",
      "Menu": "മെനു",
      "Product": "പ്രോഡക്റ്റ്",
      "Log in": "ലോഗിൻ",
      "A business coach in your WhatsApp every morning.": "എല്ലാ രാവിലെയും നിങ്ങളുടെ വാട്ട്സ്ആപ്പിൽ ഒരു ബിസിനസ് കോച്ച്.",
      "Before you open, WhatsOrder sends you yesterday in one message and what to do about it today.": "നിങ്ങൾ കട തുറക്കുംമുമ്പ്, ഇന്നലത്തെ കാര്യങ്ങൾ ഒരു മെസേജിലും ഇന്ന് എന്ത് ചെയ്യണമെന്നും WhatsOrder അയയ്ക്കുന്നു.",
      "Yesterday in one message": "ഇന്നലെ, ഒരു മെസേജിൽ",
      "Sales, orders, payments, top sellers and your busiest hours, against the same day last week.": "വിൽപ്പന, ഓർഡറുകൾ, പേയ്മെന്റുകൾ, ടോപ് സെല്ലറുകൾ, തിരക്കുള്ള സമയം, കഴിഞ്ഞ ആഴ്ചയിലെ അതേ ദിവസവുമായി താരതമ്യം ചെയ്ത്.",
      "Today's priorities": "ഇന്നത്തെ മുൻഗണനകൾ",
      "One clear move for each quiet part of the day, so you know what to push and when.": "ദിവസത്തിലെ ഓരോ തിരക്കില്ലാത്ത സമയത്തിനും ഒരു വ്യക്തമായ നീക്കം, എന്ത് എപ്പോൾ പ്രൊമോട്ട് ചെയ്യണമെന്ന് അറിയാൻ.",
      "Numbers you can trust": "വിശ്വസിക്കാവുന്ന കണക്കുകൾ",
      "Every figure comes straight from your own orders. The AI only writes the words.": "ഓരോ കണക്കും നിങ്ങളുടെ സ്വന്തം ഓർഡറുകളിൽ നിന്ന് നേരിട്ട് വരുന്നു. AI വാക്കുകൾ മാത്രമാണ് എഴുതുന്നത്.",
      "Included in every plan, on from day one.": "എല്ലാ പ്ലാനിലും ഉൾപ്പെടുന്നു, ആദ്യ ദിവസം മുതൽ ഓൺ.",
      "Example report with sample figures": "സാമ്പിൾ കണക്കുകളുള്ള ഉദാഹരണ റിപ്പോർട്ട്",
      "Daily coach on WhatsApp": "വാട്ട്സ്ആപ്പിൽ ഡെയ്ലി കോച്ച്",
      "Pause animation": "ആനിമേഷൻ നിർത്തുക",
      "Play animation": "ആനിമേഷൻ പ്ലേ ചെയ്യുക",
      "What your customer sees": "നിങ്ങളുടെ കസ്റ്റമർ കാണുന്നത്",
      "What your counter sees": "നിങ്ങളുടെ കൗണ്ടറിൽ കാണുന്നത്",
      "Posters made from your menu": "നിങ്ങളുടെ മെനുവിൽ നിന്ന് തയ്യാറാക്കിയ പോസ്റ്ററുകൾ",
      "Pick an item and a look, then share it on WhatsApp.": "ഒരു ഐറ്റവും ഡിസൈനും തിരഞ്ഞെടുത്ത് വാട്ട്സ്ആപ്പിൽ ഷെയർ ചെയ്യൂ.",
      "Try a live cafe menu": "ഒരു ലൈവ് കഫേ മെനു പരീക്ഷിക്കൂ",
      "See it working in a real cafe.": "ഒരു യഥാർത്ഥ കഫേയിൽ ഇത് പ്രവർത്തിക്കുന്നത് കാണൂ.",
      "Every WhatsApp chat becomes a ticket your kitchen can read.": "ഓരോ വാട്ട്സ്ആപ്പ് ചാറ്റും നിങ്ങളുടെ അടുക്കളയ്ക്ക് വായിക്കാവുന്ന ടിക്കറ്റായി മാറുന്നു.",
      "No more copying orders from chats onto paper.": "ചാറ്റുകളിൽ നിന്ന് ഓർഡറുകൾ പേപ്പറിലേക്ക് പകർത്തേണ്ടതില്ല.",
      "Close the day in minutes, with a drawer that matches.": "മിനിറ്റുകൾക്കുള്ളിൽ ദിവസം ക്ലോസ് ചെയ്യൂ, ഡ്രോയറിലെ കാശ് കൃത്യം.",
      "Live at Chai Xpress, Ajman": "ചായ് എക്സ്പ്രസ്, അജ്മാനിൽ ലൈവ്",
      "From": "മുതൽ",
      "WhatsOrder gives your cafe its own menu link, turns each chat into a clean order ticket, and remembers every customer. No commission, ever.": "WhatsOrder നിങ്ങളുടെ കഫേക്ക് സ്വന്തം മെനു ലിങ്ക് നൽകുന്നു, ഓരോ ചാറ്റും വ്യക്തമായ ഓർഡർ ടിക്കറ്റാക്കുന്നു, ഓരോ ഉപഭോക്താവിനെയും ഓർക്കുന്നു. ഒരിക്കലും കമ്മീഷൻ ഇല്ല.",
      "Founding offer: AED 99 a month for your first year. First 50 restaurants.": "ഫൗണ്ടിംഗ് ഓഫർ: ആദ്യ വർഷം മാസം AED 99. ആദ്യ 50 റെസ്റ്ററന്റുകൾക്ക് മാത്രം.",
      "a month in your first year (founding offer)": "ആദ്യ വർഷം മാസം (ഫൗണ്ടിംഗ് ഓഫർ)",
      "WhatsOrder Starter, founding offer (AED 99 a month)": "WhatsOrder സ്റ്റാർട്ടർ, ഫൗണ്ടിംഗ് ഓഫർ (മാസം AED 99)",
      "After the founding year, Starter is AED 149 a month.": "ഫൗണ്ടിംഗ് വർഷത്തിന് ശേഷം സ്റ്റാർട്ടർ മാസം AED 149.",
      "Marketing posters made from your menu (Growth)": "നിങ്ങളുടെ മെനുവിൽ നിന്ന് മാർക്കറ്റിംഗ് പോസ്റ്ററുകൾ (ഗ്രോത്ത്)",
      "From AED 99 flat / month": "മാസം AED 99 ഫ്ലാറ്റ് മുതൽ",
      "Simple flat plans. Free for the first 14 days.": "ലളിതമായ ഫ്ലാറ്റ് പ്ലാനുകൾ. ആദ്യ 14 ദിവസം സൗജന്യം.",
      "One flat monthly price, never a percentage of your sales. Founding restaurants pay AED 99 a month for their first year.": "ഒരു ഫ്ലാറ്റ് മാസ വില, വിൽപ്പനയുടെ ശതമാനം ഒരിക്കലുമില്ല. ഫൗണ്ടിംഗ് റെസ്റ്ററന്റുകൾ ആദ്യ വർഷം മാസം AED 99 നൽകുന്നു.",
      "Founding offer · first 50 restaurants": "ഫൗണ്ടിംഗ് ഓഫർ · ആദ്യ 50 റെസ്റ്ററന്റുകൾ",
      "Per month, first year": "മാസം, ആദ്യ വർഷം",
      "Per month, from year two": "മാസം, രണ്ടാം വർഷം മുതൽ",
      "Starter includes": "സ്റ്റാർട്ടറിൽ ഉൾപ്പെടുന്നത്",
      "Starter": "സ്റ്റാർട്ടർ",
      "For a single cafe starting direct orders": "നേരിട്ടുള്ള ഓർഡറുകൾ തുടങ്ങുന്ന ഒരു കഫേക്ക്",
      "/ month": "/ മാസം",
      "or AED 1,490 a year": "അല്ലെങ്കിൽ വർഷം AED 1,490",
      "Founding offer: AED 99 a month in your first year": "ഫൗണ്ടിംഗ് ഓഫർ: ആദ്യ വർഷം മാസം AED 99",
      "Everything listed above": "മുകളിൽ പറഞ്ഞതെല്ലാം",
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
      "100 AI images a month": "മാസം 100 AI ചിത്രങ്ങൾ",
      "Personalised": "പേഴ്സണലൈസ്ഡ്",
      "For groups, cloud kitchens and several branches": "ഗ്രൂപ്പുകൾക്കും ക്ലൗഡ് കിച്ചണുകൾക്കും ഒന്നിലധികം ബ്രാഞ്ചുകൾക്കും",
      "Priced for the branches you run": "നിങ്ങളുടെ ബ്രാഞ്ചുകൾക്കനുസരിച്ചുള്ള വില",
      "Everything in Growth": "ഗ്രോത്തിലുള്ളതെല്ലാം",
      "Custom pricing for more branches": "കൂടുതൽ ബ്രാഞ്ചുകൾക്ക് പ്രത്യേക വില",
      "300 or more AI images a month": "മാസം 300-ഓ അതിലധികമോ AI ചിത്രങ്ങൾ",
      "Setup done for you": "സെറ്റപ്പ് ഞങ്ങൾ ചെയ്തുതരും",
      "Priority support on WhatsApp": "WhatsApp-ൽ മുൻഗണനാ പിന്തുണ",
      "Talk to us on WhatsApp": "WhatsApp-ൽ ഞങ്ങളോട് സംസാരിക്കൂ",
      "Your 14-day free trial includes every Growth feature. No card needed.": "നിങ്ങളുടെ 14 ദിവസത്തെ സൗജന്യ ട്രയലിൽ എല്ലാ ഗ്രോത്ത് ഫീച്ചറുകളും ഉൾപ്പെടുന്നു. കാർഡ് വേണ്ട.",
      "Build your menu, share your link and take real orders for 14 days at no cost, with every Growth feature switched on. If you carry on, pick a plan. Ask us to confirm eligibility before your first payment. Founding restaurants on Starter pay AED 99 a month, for their first year, then AED 149 a month. If not, you stop. There is no commission either way.": "മെനു തയ്യാറാക്കി ലിങ്ക് പങ്കിട്ട് 14 ദിവസം ചെലവില്ലാതെ യഥാർത്ഥ ഓർഡറുകൾ എടുക്കൂ, എല്ലാ ഗ്രോത്ത് ഫീച്ചറുകളും ഓണാക്കി. തുടരണമെങ്കിൽ ഒരു പ്ലാൻ തിരഞ്ഞെടുക്കൂ. ആദ്യ പണമടയ്ക്കലിന് മുമ്പ് ഓഫർ ലഭിക്കുമോ എന്ന് ഞങ്ങളോട് ചോദിക്കുക. സ്റ്റാർട്ടറിലെ ഫൗണ്ടിംഗ് റെസ്റ്ററന്റുകൾ ആദ്യ വർഷം മാസം AED 99, പിന്നീട് മാസം AED 149. വേണ്ടെങ്കിൽ നിർത്താം. രണ്ടായാലും കമ്മീഷൻ ഇല്ല.",
      "How it works": "എങ്ങനെ പ്രവർത്തിക്കുന്നു",
      "Features": "ഫീച്ചറുകൾ",
      "Pricing": "വില",
      "FAQ": "ചോദ്യങ്ങൾ",
      "Live demo": "ലൈവ് ഡെമോ",
      "Start free trial": "സൗജന്യ ട്രയൽ തുടങ്ങൂ",
      "Start free": "സൗജന്യ ട്രയൽ",
      "Language": "ഭാഷ",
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
      "Message us on WhatsApp. WhatsOrder is built in the UAE by people who run a cafe themselves.": "വാട്ട്സ്ആപ്പിൽ മെസേജ് ചെയ്യൂ. സ്വന്തമായി കഫേ നടത്തുന്നവർ യുഎഇയിൽ നിർമിച്ചതാണ് WhatsOrder.",
      "Put your menu on WhatsApp today.": "നിങ്ങളുടെ മെനു ഇന്നു തന്നെ വാട്ട്സ്ആപ്പിലാക്കൂ.",
      "Start your 14-day free trial, or message us and we'll set it up with you.": "14 ദിവസത്തെ സൗജന്യ ട്രയൽ തുടങ്ങൂ, അല്ലെങ്കിൽ മെസേജ് ചെയ്യൂ; ഞങ്ങൾ കൂടെ സെറ്റ് ചെയ്തുതരാം.",
      "Message us on WhatsApp": "വാട്ട്സ്ആപ്പിൽ മെസേജ് ചെയ്യൂ",
      "Prefer email?": "ഇമെയിൽ ആണോ ഇഷ്ടം?",
      "Commission-free WhatsApp ordering for cafes and small restaurants. Built in UAE.": "കഫേകൾക്കും ചെറുകിട റെസ്റ്ററന്റുകൾക്കും കമ്മീഷനില്ലാത്ത വാട്ട്സ്ആപ്പ് ഓർഡറിംഗ്. യുഎഇയിൽ നിർമിച്ചത്.",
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

  // ===== motion: everything below starts from the finished, visible state =====
  var reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)');

  // a sequence inside one feature panel, played when the panel is shown
  function playSeq(root){
    if(!root || reduceMotion.matches || document.documentElement.classList.contains('wo-still')) return;
    var items = Array.prototype.slice.call(root.querySelectorAll('[data-q]'));
    if(!items.length) return;
    items.sort(function(a, b){ return a.getAttribute('data-q') - b.getAttribute('data-q'); });
    clearTimeout(root.__seqT); (root.__seqTs || []).forEach(clearTimeout);
    root.classList.add('seq-armed');
    items.forEach(function(el){ el.classList.remove('on'); });
    root.__seqTs = items.map(function(el, i){ return setTimeout(function(){ el.classList.add('on'); }, 250 + i * 420); });
    root.__seqT = setTimeout(function(){ root.classList.remove('seq-armed'); }, 600 + items.length * 420);
  }

  // hero: an order arriving on WhatsApp and turning into a ticket, on a loop with a pause control
  (function(){
    var panel = document.querySelector('.stagepanel');
    if(!panel || !('IntersectionObserver' in window) || reduceMotion.matches) return;
    var steps = Array.prototype.slice.call(panel.querySelectorAll('[data-s]'));
    steps.sort(function(a, b){ return a.getAttribute('data-s') - b.getAttribute('data-s'); });
    var typing = panel.querySelector('.typing');
    var total = panel.querySelector('[data-count]');
    var btn = panel.querySelector('.motion-toggle');
    var timers = [], visible = false, paused = false, running = false;
    function at(ms, fn){ timers.push(setTimeout(fn, ms)); }
    function stop(){
      timers.forEach(clearTimeout); timers = []; running = false;
      panel.classList.remove('is-playing');
      steps.forEach(function(s){ s.classList.add('on'); });
      if(typing) typing.classList.remove('show');
      if(total) total.textContent = 'AED ' + total.getAttribute('data-count');
    }
    function countUp(el){
      var to = +el.getAttribute('data-count'), t0 = performance.now();
      (function f(now){
        var k = Math.min(1, (now - t0) / 600);
        el.textContent = 'AED ' + Math.round(to * (1 - Math.pow(1 - k, 3)));
        if(k < 1 && running) requestAnimationFrame(f);
      })(t0);
    }
    function cycle(){
      timers.forEach(clearTimeout); timers = []; running = true;
      panel.classList.add('is-playing');
      steps.forEach(function(s){ s.classList.remove('on'); });
      var t = 500;
      steps.forEach(function(s){
        var incoming = s.classList.contains('bubble') && !s.classList.contains('out');
        if(incoming && typing){
          at(t, function(){ typing.classList.add('show'); });
          t += 950;
          at(t, function(){ typing.classList.remove('show'); });
        }
        at(t, function(){ s.classList.add('on'); if(total && s.contains(total)) countUp(total); });
        t += s.classList.contains('bubble') ? 650 : 360;
      });
      at(t + 4200, cycle);
    }
    function start(){ if(visible && !paused && !running) { running = true; at(1200, cycle); } }
    if(btn){
      btn.hidden = false;
      btn.addEventListener('click', function(){
        paused = !paused;
        btn.setAttribute('aria-pressed', paused ? 'true' : 'false');
        btn.querySelector('.m-pause').hidden = paused;
        btn.querySelector('.m-play').hidden = !paused;
        document.documentElement.classList.toggle('wo-still', paused);
        if(paused) stop(); else start();
      });
    }
    new IntersectionObserver(function(entries){
      visible = entries[0].isIntersecting;
      if(visible) start(); else stop();
    }, { threshold: 0.35 }).observe(panel);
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
        if(panel){ panel.classList.toggle('on', on); if(on && sw.__seen) playSeq(panel); }
      });
      if(focus) tab.focus();
    }
    window.__woSelectTab = function(id){ var t = document.getElementById(id); if(t) select(t, false); };
    sw.querySelectorAll('.sw-btn').forEach(function(b){
      b.addEventListener('click', function(){
        var cur = tabs.findIndex(function(t){ return t.getAttribute('aria-selected') === 'true'; });
        var rtl = document.documentElement.dir === 'rtl';
        var step = +b.getAttribute('data-step') * (rtl ? -1 : 1);
        select(tabs[(cur + step + tabs.length) % tabs.length], false);
      });
    });
    // swipe between cards on touch screens
    var x0 = null, y0 = null;
    sw.addEventListener('touchstart', function(e){ var t = e.touches[0]; x0 = t.clientX; y0 = t.clientY; }, { passive: true });
    sw.addEventListener('touchend', function(e){
      if(x0 === null) return;
      var t = e.changedTouches[0], dx = t.clientX - x0, dy = t.clientY - y0; x0 = null;
      if(Math.abs(dx) < 50 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
      var cur = tabs.findIndex(function(tb){ return tb.getAttribute('aria-selected') === 'true'; });
      var rtl = document.documentElement.dir === 'rtl';
      var step = (dx < 0 ? 1 : -1) * (rtl ? -1 : 1);
      select(tabs[(cur + step + tabs.length) % tabs.length], false);
    }, { passive: true });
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
    if('IntersectionObserver' in window){
      var seen = new IntersectionObserver(function(entries){
        if(!entries[0].isIntersecting) return;
        sw.__seen = true; seen.disconnect();
        playSeq(sw.querySelector('.panel.on'));
      }, { threshold: 0.4 });
      seen.observe(sw);
    }
  })();

  // links that open a feature tab (menu, footer, cards)
  document.querySelectorAll('a[data-tab]').forEach(function(a){
    a.addEventListener('click', function(){ if(window.__woSelectTab) window.__woSelectTab(a.getAttribute('data-tab')); });
  });

  // daily coach message: one sequence when it scrolls into view
  (function(){
    var c = document.querySelector('.coach-phone');
    if(!c || !('IntersectionObserver' in window)) return;
    var io = new IntersectionObserver(function(entries){
      if(!entries[0].isIntersecting) return;
      io.disconnect(); playSeq(c);
    }, { threshold: 0.5 });
    io.observe(c);
  })();

  // upsell diagram: one sequence when it scrolls into view
  (function(){
    var pair = document.querySelector('.pairing');
    if(!pair || !('IntersectionObserver' in window)) return;
    var io = new IntersectionObserver(function(entries){
      if(!entries[0].isIntersecting) return;
      io.disconnect(); playSeq(pair);
    }, { threshold: 0.5 });
    io.observe(pair);
  })();

  // site menu for phones and tablets
  (function(){
    var btn = document.querySelector('.menu-btn');
    var menu = document.getElementById('siteMenu');
    if(!btn || !menu) return;
    btn.hidden = false;
    function set(open){
      btn.setAttribute('aria-expanded', open ? 'true' : 'false');
      menu.hidden = !open;
      document.body.classList.toggle('menu-open', open);
    }
    btn.addEventListener('click', function(){ set(menu.hidden); });
    menu.addEventListener('click', function(e){ if(e.target.closest('a')) set(false); });
    document.addEventListener('keydown', function(e){ if(e.key === 'Escape' && !menu.hidden){ set(false); btn.focus(); } });
    window.addEventListener('resize', function(){ if(window.innerWidth > 1200 && !menu.hidden) set(false); });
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
