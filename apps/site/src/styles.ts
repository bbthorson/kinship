export const SITE_CSS = `@font-face {
  font-family: 'Literata';
  font-style: normal;
  font-weight: 200 900;
  font-display: swap;
  src: url('/fonts/literata-latin.woff2') format('woff2');
}

@font-face {
  font-family: 'Literata';
  font-style: italic;
  font-weight: 200 900;
  font-display: swap;
  src: url('/fonts/literata-latin-italic.woff2') format('woff2');
}

@font-face {
  font-family: 'Figtree';
  font-style: normal;
  font-weight: 300 900;
  font-display: swap;
  src: url('/fonts/figtree-latin.woff2') format('woff2');
}

:root {
  color-scheme: light;
  --bg: #ffffff;
  --paper: #fbfaf7;
  --surface: #efede6;
  --ink: #10261b;
  --ink-muted: #3a5446;
  --dark: #15392a;
  --on-dark: #f1efe8;
  --on-dark-muted: #cbe0d3;
  --accent: #2f6b4f;
  --accent-hover: #23523c;
  --accent-dark-bg: #8ccba9;
  --figure: #b94a3b;
  --figure-soft: #f6e7e4;
  --garden-sky: #e6f0e6;
  --garden-far: #cfe4d1;
  --garden-near: #b2d4bb;
  --garden-ground: #93c3a3;
  --rule: #d7dfd8;
  --field-border: #627a6d;
  --font-serif: 'Literata', Georgia, Cambria, 'Times New Roman', serif;
  --font-sans: 'Figtree', system-ui, -apple-system, 'Segoe UI', sans-serif;
  --radius-sm: 0.5rem;
  --radius-md: 0.875rem;
  --radius-lg: 1.125rem;
  --max-width: 68rem;
  --prose-width: 62ch;
}

*,
*::before,
*::after {
  box-sizing: border-box;
}

html {
  scroll-behavior: smooth;
  font-size: 100%;
}

@media (prefers-reduced-motion: reduce) {
  html {
    scroll-behavior: auto;
  }
}

body {
  margin: 0;
  background: var(--bg);
  color: var(--ink);
  font-family: var(--font-sans);
  font-size: 1.0625rem;
  font-size-adjust: from-font;
  line-height: 1.62;
  text-align: start;
  -webkit-font-smoothing: antialiased;
}

h1,
h2,
h3 {
  font-family: var(--font-serif);
  font-size-adjust: from-font;
  font-weight: 500;
  line-height: 1.18;
  letter-spacing: -0.018em;
  text-wrap: balance;
  margin: 0;
}

p {
  margin: 0;
  text-wrap: pretty;
  overflow-wrap: break-word;
}

a {
  color: var(--accent);
  text-underline-offset: 0.18em;
  text-decoration-thickness: 0.08em;
}

a:hover {
  color: var(--accent-hover);
}

:where(a:any-link, button, input, summary, [tabindex='-1']):focus-visible {
  outline: 3px solid var(--accent);
  outline-offset: 3px;
}

.section-dark :where(a:any-link, button):focus-visible {
  outline-color: var(--accent-dark-bg);
}

.visually-hidden:where(:not(:focus-within, :active)) {
  position: absolute !important;
  clip-path: inset(50%) !important;
  overflow: hidden !important;
  width: 1px !important;
  height: 1px !important;
  margin: -1px !important;
  padding: 0 !important;
  border: 0 !important;
  white-space: nowrap !important;
}

.skip-link:focus-visible {
  position: fixed;
  top: 0.75rem;
  left: 0.75rem;
  z-index: 100;
  background: var(--dark);
  color: var(--on-dark);
  padding: 0.65rem 1rem;
  border-radius: var(--radius-sm);
  text-decoration: none;
  font-weight: 600;
}

.container {
  width: min(100% - 2.5rem, var(--max-width));
  margin-inline: auto;
}

@media (max-width: 480px) {
  .container {
    width: min(100% - 1.75rem, var(--max-width));
  }
}

/* Header */
.site-header {
  border-bottom: 1px solid var(--rule);
  background: var(--bg);
}

.header-inner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 0.75rem 1.5rem;
  padding-block: 1rem;
}

.brand-link {
  display: inline-flex;
  align-items: center;
  gap: 0.55rem;
  text-decoration: none;
  color: var(--ink);
  min-block-size: 40px;
}

.brand-link:hover {
  color: var(--accent);
}

.wordmark {
  font-family: var(--font-serif);
  font-size-adjust: from-font;
  font-size: 1.25rem;
  font-weight: 600;
  letter-spacing: -0.02em;
}

.site-nav ul {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.25rem 1.25rem;
  list-style: none;
  margin: 0;
  padding: 0;
}

.site-nav a {
  display: inline-flex;
  align-items: center;
  min-block-size: 40px;
  text-decoration: none;
  color: var(--ink-muted);
  font-size: 0.95rem;
  font-weight: 500;
}

.site-nav a:hover {
  color: var(--ink);
  text-decoration: underline;
}

/* Buttons */
.btn-row {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  gap: 0.875rem 1.25rem;
}

.btn {
  display: inline-flex;
  align-items: center;
  justify-content: center;
  min-block-size: 48px;
  padding: 0.72rem 1.4rem;
  border-radius: 999px;
  font-family: var(--font-sans);
  font-size: 1rem;
  font-weight: 600;
  line-height: 1.2;
  text-decoration: none;
  border: 1.5px solid transparent;
  cursor: pointer;
  transition: background-color 140ms ease, border-color 140ms ease, color 140ms ease;
}

.btn-primary {
  background: var(--accent);
  color: #ffffff;
}

.btn-primary:hover {
  background: var(--accent-hover);
  color: #ffffff;
}

.btn-primary:disabled {
  opacity: 0.7;
  cursor: wait;
}

.btn-secondary {
  background: transparent;
  color: var(--ink);
  border-color: var(--field-border);
}

.btn-secondary:hover {
  background: var(--garden-sky);
  color: var(--ink);
  border-color: var(--accent);
}

/* Opening / Hero */
.hero {
  padding-block: clamp(3rem, 2rem + 4.2vw, 5.25rem) clamp(3rem, 2rem + 3.5vw, 4.75rem);
  background: linear-gradient(180deg, var(--bg) 0%, var(--paper) 100%);
}

.hero-copy {
  max-width: 44rem;
  margin-inline: auto;
  text-align: center;
}

.hero-eyebrow {
  display: inline-flex;
  align-items: center;
  gap: 0.45rem;
  font-size: 0.9rem;
  font-weight: 500;
  color: var(--ink-muted);
  margin-bottom: 1.15rem;
}

.hero h1 {
  font-size: clamp(2.2rem, 1.35rem + 3.3vw, 3.85rem);
  font-weight: 500;
  letter-spacing: -0.025em;
  line-height: 1.1;
  margin-bottom: 1.35rem;
}

.hero-lead {
  font-size: clamp(1.0625rem, 1rem + 0.35vw, 1.25rem);
  line-height: 1.58;
  color: var(--ink-muted);
  max-width: 40rem;
  margin-inline: auto;
  margin-bottom: 2rem;
}

.hero-actions {
  justify-content: center;
}

.hero-status {
  font-size: 0.9375rem;
  color: var(--ink-muted);
}

/* Plate 1 */
.plate-figure {
  margin: clamp(2.5rem, 2rem + 2.5vw, 4rem) auto 0;
  max-width: 58rem;
  background: var(--paper);
  border: 1px solid var(--rule);
  border-radius: var(--radius-lg);
  padding: clamp(0.875rem, 0.5rem + 1.5vw, 1.5rem);
  box-shadow: 0 18px 46px -28px rgba(16, 38, 27, 0.28);
}

.plate-frame {
  border-radius: var(--radius-md);
  overflow: hidden;
  border: 1px solid rgba(16, 38, 27, 0.08);
  background: var(--garden-sky);
}

.plate-svg {
  display: block;
  width: 100%;
  height: auto;
}

.plate-group,
.plate-bg {
  transition: opacity 180ms ease;
}

.plate-pin {
  cursor: pointer;
}

.plate-svg[data-active='a'] .plate-bg,
.plate-svg[data-active='b'] .plate-bg,
.plate-svg[data-active='c'] .plate-bg,
.plate-svg[data-active='d'] .plate-bg {
  opacity: 0.38;
}

.plate-svg[data-active='a'] .plate-group:not([data-callout='a']),
.plate-svg[data-active='b'] .plate-group:not([data-callout='b']),
.plate-svg[data-active='c'] .plate-group:not([data-callout='c']),
.plate-svg[data-active='d'] .plate-group:not([data-callout='d']) {
  opacity: 0.28;
}

.plate-svg[data-active='a'] .plate-group[data-callout='a'] .plate-pin circle:last-of-type,
.plate-svg[data-active='b'] .plate-group[data-callout='b'] .plate-pin circle:last-of-type,
.plate-svg[data-active='c'] .plate-group[data-callout='c'] .plate-pin circle:last-of-type,
.plate-svg[data-active='d'] .plate-group[data-callout='d'] .plate-pin circle:last-of-type {
  stroke: #10261b;
  stroke-width: 2.5;
}

.plate-caption {
  margin-top: 1.25rem;
  padding-top: 1.15rem;
  border-top: 1px solid var(--rule);
}

.plate-title {
  font-family: var(--font-serif);
  font-size-adjust: from-font;
  font-size: 1rem;
  font-weight: 500;
  color: var(--ink);
  margin-bottom: 1rem;
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.35rem 1rem;
}

.plate-hint {
  font-family: var(--font-sans);
  font-size: 0.875rem;
  font-weight: 400;
  color: var(--ink-muted);
}

.plate-legend {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 0.75rem;
  list-style: none;
  margin: 0;
  padding: 0;
}

@media (max-width: 640px) {
  .plate-legend {
    grid-template-columns: 1fr;
  }
}

.legend-btn {
  display: flex;
  align-items: flex-start;
  gap: 0.7rem;
  width: 100%;
  text-align: start;
  background: var(--bg);
  color: var(--ink);
  border: 1px solid var(--rule);
  border-radius: var(--radius-sm);
  padding: 0.75rem 0.85rem;
  min-block-size: 48px;
  font: inherit;
  font-size: 0.9375rem;
  line-height: 1.48;
  cursor: pointer;
  transition: border-color 140ms ease, background-color 140ms ease;
}

.legend-btn:hover {
  border-color: var(--accent);
  background: var(--garden-sky);
}

.legend-btn[aria-pressed='true'] {
  border-color: var(--figure);
  background: var(--figure-soft);
  box-shadow: inset 0 0 0 1px var(--figure);
}

.callout-letter {
  flex: none;
  display: inline-grid;
  place-items: center;
  width: 1.55rem;
  height: 1.55rem;
  margin-top: 0.1rem;
  border-radius: 50%;
  background: var(--figure);
  color: #ffffff;
  font-family: var(--font-serif);
  font-style: italic;
  font-size: 0.9rem;
  font-weight: 600;
  line-height: 1;
}

/* Citation superscript links */
.cite-ref {
  font-size: 0.78em;
  line-height: 0;
  vertical-align: super;
  margin-inline-start: 0.12em;
}

.cite-ref a {
  text-decoration: none;
  font-weight: 600;
  color: var(--figure);
  padding: 0.1em 0.18em;
  border-radius: 3px;
}

.cite-ref a:hover {
  background: var(--figure-soft);
  text-decoration: underline;
}

/* Headline stat band */
.stat-band {
  padding-block: clamp(3.25rem, 2.5rem + 3vw, 5rem);
  border-block: 1px solid var(--rule);
  background: var(--bg);
}

.stat-layout {
  display: grid;
  grid-template-columns: minmax(0, auto) minmax(0, 1fr);
  gap: 1.5rem clamp(2rem, 1.5rem + 3vw, 4.5rem);
  align-items: center;
  max-width: 58rem;
  margin-inline: auto;
}

.stat-figure {
  font-family: var(--font-serif);
  font-size-adjust: from-font;
  font-size: clamp(3.5rem, 2.4rem + 4.8vw, 6.25rem);
  font-weight: 500;
  line-height: 0.95;
  letter-spacing: -0.04em;
  color: var(--figure);
  font-variant-numeric: tabular-nums;
}

.stat-body h2 {
  font-size: clamp(1.45rem, 1.15rem + 1.25vw, 2.05rem);
  margin-bottom: 0.85rem;
}

.stat-body p {
  max-width: var(--prose-width);
  color: var(--ink-muted);
}

@media (max-width: 720px) {
  .stat-layout {
    grid-template-columns: 1fr;
    gap: 1rem;
  }
}

/* Findings */
.findings-section {
  padding-block: clamp(3.5rem, 2.5rem + 4vw, 6rem);
  background: var(--paper);
}

.section-header {
  max-width: 44rem;
  margin-bottom: clamp(2.5rem, 2rem + 2vw, 3.75rem);
}

.section-kicker {
  font-size: 0.875rem;
  font-weight: 600;
  letter-spacing: 0.04em;
  text-transform: uppercase;
  color: var(--accent);
  margin-bottom: 0.65rem;
}

.section-header h2 {
  font-size: clamp(1.75rem, 1.3rem + 1.8vw, 2.6rem);
}

.finding {
  padding-block: clamp(2.25rem, 1.8rem + 2vw, 3.5rem);
  border-top: 1px solid var(--rule);
}

.finding:last-child {
  padding-bottom: 0;
}

.finding-grid {
  display: grid;
  grid-template-columns: minmax(0, 1.15fr) minmax(0, 0.85fr);
  gap: 2rem clamp(2rem, 1.5rem + 3vw, 4rem);
  align-items: center;
}

@media (max-width: 820px) {
  .finding-grid {
    grid-template-columns: 1fr;
  }
}

.finding-num {
  display: inline-block;
  font-family: var(--font-serif);
  font-size: 0.95rem;
  font-weight: 600;
  color: var(--figure);
  font-variant-numeric: tabular-nums;
  margin-bottom: 0.55rem;
}

.finding h3 {
  font-size: clamp(1.4rem, 1.15rem + 1vw, 1.85rem);
  margin-bottom: 0.9rem;
}

.finding-text p {
  max-width: var(--prose-width);
  color: var(--ink-muted);
}

.finding-text p + p {
  margin-top: 0.95rem;
}

.in-kinship {
  padding-inline-start: 1rem;
  border-inline-start: 3px solid var(--accent);
  color: var(--ink);
}

/* Ring table & visual */
.rings-visual {
  display: flex;
  flex-direction: column;
  align-items: center;
  justify-content: center;
  background: var(--bg);
  border: 1px solid var(--rule);
  border-radius: var(--radius-md);
  padding: 1.5rem;
}

.rings-svg {
  width: min(100%, 260px);
  height: auto;
}

.ring-table-wrap {
  margin-top: 1.5rem;
  overflow-x: auto;
}

.ring-table {
  width: 100%;
  border-collapse: collapse;
  font-size: 0.95rem;
  background: var(--bg);
  border: 1px solid var(--rule);
  border-radius: var(--radius-sm);
}

.ring-table caption {
  text-align: start;
  font-size: 0.875rem;
  color: var(--ink-muted);
  margin-bottom: 0.5rem;
}

.ring-table th,
.ring-table td {
  text-align: start;
  padding: 0.7rem 0.95rem;
  border-bottom: 1px solid var(--rule);
  font-variant-numeric: tabular-nums;
}

.ring-table th {
  font-weight: 600;
  color: var(--ink);
  text-wrap: balance;
}

.ring-table thead th {
  background: var(--garden-sky);
  font-size: 0.875rem;
}

.ring-table tbody tr:last-child th,
.ring-table tbody tr:last-child td {
  border-bottom: 0;
}

/* Season specimen triptych */
.triptych {
  display: grid;
  grid-template-columns: repeat(3, minmax(0, 1fr));
  gap: 1rem;
  margin-top: 2rem;
}

@media (max-width: 640px) {
  .triptych {
    grid-template-columns: 1fr;
    max-width: 20rem;
    margin-inline: auto;
  }
}

.specimen-card {
  margin: 0;
  background: var(--garden-sky);
  border: 1px solid var(--rule);
  border-radius: var(--radius-md);
  padding: 1.25rem 1rem 1rem;
  display: flex;
  flex-direction: column;
  align-items: center;
}

.specimen-svg {
  display: block;
  width: min(100%, 172px);
  height: auto;
}

.specimen-card figcaption {
  margin-top: 0.65rem;
  padding-top: 0.6rem;
  width: 100%;
  border-top: 1px solid rgba(16, 38, 27, 0.14);
  text-align: center;
  font-weight: 600;
  font-size: 0.95rem;
  color: var(--ink);
}

/* Experiment bar chart */
.chart-card {
  margin: 0;
  background: var(--bg);
  border: 1px solid var(--rule);
  border-radius: var(--radius-md);
  padding: clamp(1.25rem, 1rem + 1.2vw, 1.85rem);
}

.chart-title {
  font-family: var(--font-serif);
  font-size: 1.05rem;
  font-weight: 500;
  color: var(--ink);
  margin-bottom: 1.25rem;
}

.chart-list {
  list-style: none;
  margin: 0;
  padding: 0;
  display: grid;
  gap: 1.25rem;
}

.chart-meta {
  display: flex;
  flex-wrap: wrap;
  justify-content: space-between;
  gap: 0.25rem 0.75rem;
  font-size: 0.9375rem;
  margin-bottom: 0.45rem;
}

.chart-label {
  font-weight: 600;
  color: var(--ink);
}

.chart-sample {
  color: var(--ink-muted);
  font-variant-numeric: tabular-nums;
}

.chart-track {
  position: relative;
  height: 1.65rem;
  border-radius: 0.35rem;
  background-color: var(--surface);
  background-image: linear-gradient(
    to right,
    transparent calc(25% - 0.5px),
    rgba(16, 38, 27, 0.14) calc(25% - 0.5px),
    rgba(16, 38, 27, 0.14) calc(25% + 0.5px),
    transparent calc(25% + 0.5px),
    transparent calc(50% - 0.5px),
    rgba(16, 38, 27, 0.14) calc(50% - 0.5px),
    rgba(16, 38, 27, 0.14) calc(50% + 0.5px),
    transparent calc(50% + 0.5px),
    transparent calc(75% - 0.5px),
    rgba(16, 38, 27, 0.14) calc(75% - 0.5px),
    rgba(16, 38, 27, 0.14) calc(75% + 0.5px),
    transparent calc(75% + 0.5px)
  );
  border: 1px solid var(--rule);
  overflow: hidden;
}

.chart-fill {
  position: relative;
  z-index: 1;
  height: 100%;
  background: var(--figure);
  border-inline-end: 2px solid var(--figure);
}

.chart-fill-exp1 {
  width: 28%;
}

.chart-fill-exp2 {
  width: 37%;
}

.chart-value {
  margin-top: 0.35rem;
  font-size: 0.9375rem;
  font-weight: 600;
  color: var(--figure);
  font-variant-numeric: tabular-nums;
}

.chart-scale {
  position: relative;
  height: 1.5rem;
  margin-top: 1rem;
  padding-top: 0.45rem;
  border-top: 1px solid var(--rule);
  font-size: 0.8125rem;
  color: var(--ink-muted);
  font-variant-numeric: tabular-nums;
}

.chart-scale span {
  position: absolute;
  top: 0.45rem;
  line-height: 1;
}

.chart-scale span:nth-child(1) { left: 0; }
.chart-scale span:nth-child(2) { left: 25%; transform: translateX(-50%); }
.chart-scale span:nth-child(3) { left: 50%; transform: translateX(-50%); }
.chart-scale span:nth-child(4) { left: 75%; transform: translateX(-50%); }
.chart-scale span:nth-child(5) { right: 0; }

/* Dark evergreen band */
.section-dark {
  background: var(--dark);
  color: var(--on-dark);
  padding-block: clamp(3.75rem, 2.75rem + 4vw, 6.25rem);
}

.dark-intro {
  max-width: 44rem;
  margin-bottom: clamp(2.25rem, 1.75rem + 2vw, 3.5rem);
}

.dark-intro .section-kicker {
  color: var(--accent-dark-bg);
}

.dark-intro h2 {
  font-size: clamp(1.75rem, 1.3rem + 1.8vw, 2.6rem);
  color: var(--on-dark);
  margin-bottom: 1rem;
}

.dark-intro p {
  font-size: 1.1rem;
  color: var(--on-dark-muted);
  max-width: var(--prose-width);
}

.pillars {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1.75rem 2.75rem;
  list-style: none;
  margin: 0;
  padding: 0;
}

@media (max-width: 720px) {
  .pillars {
    grid-template-columns: 1fr;
    gap: 1.5rem;
  }
}

.pillars li {
  padding-block-start: 1.25rem;
  border-block-start: 1px solid rgba(140, 203, 169, 0.4);
}

.pillars h3 {
  font-size: 1.2rem;
  color: var(--on-dark);
  margin-block-end: 0.5rem;
}

.pillars p {
  color: var(--on-dark-muted);
  font-size: 0.98rem;
}

/* Waitlist band */
.waitlist-section {
  background: var(--garden-sky);
  padding-block: clamp(3.5rem, 2.5rem + 3.5vw, 5.5rem);
}

.waitlist-card {
  max-width: 42rem;
  margin-inline: auto;
  background: var(--paper);
  border: 1px solid var(--garden-near);
  border-radius: var(--radius-lg);
  padding: clamp(1.75rem, 1.25rem + 2.2vw, 3rem);
  box-shadow: 0 18px 40px -28px rgba(16, 38, 27, 0.3);
}

.waitlist-head {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  margin-bottom: 0.85rem;
}

.waitlist-card h2 {
  font-size: clamp(1.45rem, 1.2rem + 1vw, 1.95rem);
}

.waitlist-lead {
  color: var(--ink-muted);
  margin-bottom: 1.5rem;
  max-width: 52ch;
}

.waitlist-form {
  display: grid;
  gap: 0.75rem;
}

.field-group {
  display: grid;
  gap: 0.4rem;
}

.field-group label {
  font-weight: 600;
  font-size: 0.95rem;
  color: var(--ink);
}

.field-hint {
  font-size: 0.875rem;
  color: var(--ink-muted);
}

.input-row {
  display: flex;
  flex-wrap: wrap;
  gap: 0.75rem;
  align-items: flex-start;
}

.input-row input[type='email'] {
  flex: 1 1 15rem;
  min-inline-size: 0;
  min-block-size: 48px;
  padding: 0.7rem 0.95rem;
  border: 1.5px solid var(--field-border);
  border-radius: var(--radius-sm);
  background: var(--bg);
  color: var(--ink);
  font: inherit;
  font-size: max(1rem, 1em);
}

.input-row input[type='email']:is(:user-invalid, .user-invalid-fallback) {
  border-color: var(--figure);
  background: #fff9f8;
}

.input-row input[type='email']:is(:user-invalid, .user-invalid-fallback):focus-visible {
  outline-color: var(--figure);
  outline-offset: 2px;
}

.error-msg {
  display: none;
  font-size: 0.9rem;
  font-weight: 500;
  color: var(--figure);
}

.input-row input[type='email']:is(:user-invalid, .user-invalid-fallback) ~ .error-msg,
.field-group:has(input:is(:user-invalid, .user-invalid-fallback)) .error-msg {
  display: block;
}

.honeypot {
  position: absolute;
  left: -9999px;
  width: 1px;
  height: 1px;
  overflow: hidden;
}

.form-status {
  min-block-size: 1.4em;
  font-size: 0.95rem;
  font-weight: 500;
  color: var(--accent);
}

.form-status[data-state='error'] {
  color: var(--figure);
}

.waitlist-links {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 1.25rem;
  margin-top: 1.15rem;
  padding-top: 1rem;
  border-top: 1px solid var(--rule);
  font-size: 0.92rem;
  color: var(--ink-muted);
}

/* Limits */
.limits-section {
  padding-block: clamp(3.5rem, 2.5rem + 3.5vw, 5.5rem);
  background: var(--bg);
}

.limits-grid {
  display: grid;
  grid-template-columns: repeat(2, minmax(0, 1fr));
  gap: 1.75rem 2.75rem;
  list-style: none;
  margin: 0;
  padding: 0;
}

@media (max-width: 720px) {
  .limits-grid {
    grid-template-columns: 1fr;
    gap: 1.5rem;
  }
}

.limits-grid li {
  padding-top: 1.15rem;
  border-top: 1.5px solid var(--rule);
}

.limits-grid h3 {
  font-size: 1.15rem;
  margin-bottom: 0.45rem;
}

.limits-grid p {
  color: var(--ink-muted);
  font-size: 0.97rem;
}

/* References */
.references-section {
  padding-block: clamp(3rem, 2.25rem + 3vw, 4.75rem);
  background: var(--paper);
  border-top: 1px solid var(--rule);
}

.references-section h2 {
  font-size: clamp(1.45rem, 1.2rem + 1vw, 1.85rem);
  margin-bottom: 1.5rem;
}

.ref-list {
  margin: 0;
  padding-inline-start: 1.6rem;
  display: grid;
  gap: 0.85rem;
  max-width: 58rem;
  font-size: 0.9375rem;
  color: var(--ink-muted);
}

.ref-list li {
  padding: 0.35rem 0.55rem;
  border-radius: var(--radius-sm);
  overflow-wrap: break-word;
  transition: background-color 200ms ease;
}

.ref-list li:target {
  background: var(--garden-sky);
  color: var(--ink);
  outline: 1px solid var(--accent);
}

.ref-list cite {
  font-style: italic;
}

/* Privacy / prose page */
.prose-page {
  padding-block: clamp(3rem, 2rem + 4vw, 5rem);
  background: var(--paper);
}

.prose-shell {
  max-width: 44rem;
  margin-inline: auto;
}

.prose-shell h1 {
  font-size: clamp(2rem, 1.4rem + 2.2vw, 3rem);
  margin-bottom: 0.75rem;
}

.prose-updated {
  font-size: 0.9375rem;
  color: var(--ink-muted);
  margin-bottom: 2.25rem;
}

.prose-shell section {
  padding-block: 1.75rem;
  border-top: 1px solid var(--rule);
}

.prose-shell h2 {
  font-size: 1.45rem;
  margin-bottom: 0.85rem;
}

.prose-shell p + p,
.prose-shell ul {
  margin-top: 0.85rem;
}

.prose-shell ul {
  padding-inline-start: 1.35rem;
  display: grid;
  gap: 0.5rem;
  color: var(--ink-muted);
}

.prose-shell li strong {
  color: var(--ink);
}

/* Error page */
.not-found {
  padding-block: clamp(4rem, 3rem + 6vw, 7rem);
  text-align: center;
}

.not-found h1 {
  font-size: clamp(1.9rem, 1.3rem + 2vw, 2.75rem);
  margin-block: 1rem 0.75rem;
}

.not-found p {
  color: var(--ink-muted);
  max-width: 34rem;
  margin: 0 auto 1.75rem;
}

/* Footer */
.site-footer {
  border-top: 1px solid var(--rule);
  background: var(--bg);
  padding-block: 2.25rem;
}

.footer-inner {
  display: flex;
  flex-wrap: wrap;
  align-items: center;
  justify-content: space-between;
  gap: 1rem 2rem;
}

.footer-brand {
  display: flex;
  align-items: center;
  gap: 0.75rem;
  font-size: 0.95rem;
  color: var(--ink-muted);
}

.footer-brand strong {
  color: var(--ink);
}

.footer-links {
  display: flex;
  flex-wrap: wrap;
  gap: 0.5rem 1.35rem;
  font-size: 0.9375rem;
}

/* Decorative scroll-driven entrance (progressively enhanced) */
@media (prefers-reduced-motion: no-preference) {
  @supports ((animation-timeline: view()) and (animation-range: entry)) {
    @keyframes reveal-up {
      from {
        opacity: 0;
        transform: translateY(18px);
      }
      to {
        opacity: 1;
        transform: translateY(0);
      }
    }

    .reveal {
      animation: reveal-up auto linear backwards;
      animation-timeline: view();
      animation-range: entry 0% entry 35%;
    }
  }
}

/* Forced Colors Mode support */
@media (forced-colors: active) {
  .chart-fill {
    background: Highlight;
    border-color: CanvasText;
  }

  .legend-btn[aria-pressed='true'] {
    outline: 3px solid Highlight;
    outline-offset: -3px;
  }

  .callout-letter {
    border: 1px solid CanvasText;
  }

  .specimen-card,
  .plate-figure,
  .waitlist-card,
  .chart-card,
  .rings-visual {
    border: 1px solid CanvasText;
  }
}
`;
