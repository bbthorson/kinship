import { DEFAULT_SITE_CONFIG, type SiteConfig } from './config';
import { renderMarkSvg, renderPlateOneSvg, renderRingsSvg, renderSeasonSpecimenSvg } from './garden-svg';

export const WAITLIST_SUCCESS_MESSAGE = "You're on the list. We'll send a short note when a build is ready to try.";

function escapeHtml(text: string): string {
  return text
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;')
    .replaceAll("'", '&#39;');
}

function renderDocument(opts: {
  title: string;
  description: string;
  canonicalPath: string;
  assetVersion: string;
  skipTarget: string;
  body: string;
  config: SiteConfig;
  includeScript?: boolean;
}): string {
  const v = encodeURIComponent(opts.assetVersion);
  const { config } = opts;
  const mark = renderMarkSvg(26);
  const footerMark = renderMarkSvg(22);
  const scriptTag = opts.includeScript ? `<script src="/app.js?v=${v}" defer></script>` : '';
  const robotsTag = config.robotsNoIndex ? '\n  <meta name="robots" content="noindex">' : '';
  const ogUrl = `${config.siteUrl}${opts.canonicalPath}`;
  const ogImageUrl = `${config.siteUrl}/og-image.png?v=${v}`;
  const ogImageAlt = `${config.brandName}: Friendship, studied and put into practice, beside a botanical garden illustration.`;

  return `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1.0">${robotsTag}
  <title>${escapeHtml(opts.title)}</title>
  <meta name="description" content="${escapeHtml(opts.description)}">
  <meta property="og:title" content="${escapeHtml(opts.title)}">
  <meta property="og:description" content="${escapeHtml(opts.description)}">
  <meta property="og:type" content="website">
  <meta property="og:url" content="${escapeHtml(ogUrl)}">
  <meta property="og:image" content="${escapeHtml(ogImageUrl)}">
  <meta property="og:image:width" content="1200">
  <meta property="og:image:height" content="630">
  <meta property="og:image:alt" content="${escapeHtml(ogImageAlt)}">
  <meta name="twitter:card" content="summary_large_image">
  <meta name="twitter:title" content="${escapeHtml(opts.title)}">
  <meta name="twitter:description" content="${escapeHtml(opts.description)}">
  <meta name="twitter:image" content="${escapeHtml(ogImageUrl)}">
  <meta name="twitter:image:alt" content="${escapeHtml(ogImageAlt)}">
  <link rel="icon" href="/favicon.svg" type="image/svg+xml">
  <link rel="preload" href="/fonts/literata-latin.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="preload" href="/fonts/figtree-latin.woff2" as="font" type="font/woff2" crossorigin>
  <link rel="stylesheet" href="/styles.css?v=${v}">
  ${scriptTag}
</head>
<body>
  <header class="site-header">
    <a href="#${opts.skipTarget}" class="skip-link visually-hidden">Skip to content</a>
    <div class="container header-inner">
      <a href="/" class="brand-link">
        ${mark}
        <span class="wordmark">${escapeHtml(config.brandName)}</span>
      </a>
      <nav class="site-nav" aria-label="Primary">
        <ul>
          <li><a href="/#research">Research</a></li>
          <li><a href="/#the-app">The app</a></li>
          <li><a href="/#waitlist">Early access</a></li>
          <li><a href="${escapeHtml(config.repoUrl)}">GitHub</a></li>
        </ul>
      </nav>
    </div>
  </header>
  <main>
    ${opts.body}
  </main>
  <footer class="site-footer">
    <div class="container footer-inner">
      <div class="footer-brand">
        ${footerMark}
        <p><strong>${escapeHtml(config.tagline)}.</strong> ${escapeHtml(config.brandName)} is in development for Android, with iOS to follow.</p>
      </div>
      <div class="footer-links">
        <a href="/privacy">Privacy</a>
        <a href="${escapeHtml(config.repoUrl)}">GitHub</a>
        <a href="/#references">References</a>
      </div>
    </div>
  </footer>
</body>
</html>`;
}

function cite(n: number): string {
  return `<sup class="cite-ref"><a href="#ref-${n}" aria-label="Reference ${n}">[${n}]</a></sup>`;
}

export function renderLandingPage(opts: { joined?: boolean; error?: string; assetVersion: string; config?: SiteConfig }): string {
  const config = opts.config ?? DEFAULT_SITE_CONFIG;
  const brand = escapeHtml(config.brandName);
  const statusText = opts.joined ? WAITLIST_SUCCESS_MESSAGE : opts.error ? opts.error : '';
  const statusState = opts.joined ? 'ok' : opts.error ? 'error' : '';

  const body = `
    <section class="hero">
      <div class="container">
        <div class="hero-copy">
          <p class="hero-eyebrow">${renderMarkSvg(18)}<span>A contacts app, grown gently</span></p>
          <h1 id="main-content" tabindex="-1">Friendship, studied and put into practice</h1>
          <p class="hero-lead">Plenty of apps are built to keep you scrolling. ${brand} is a contacts app built on research into how friendships last. It helps you notice who's gone quiet, then sends you off to talk to them.</p>
          <div class="btn-row hero-actions">
            <a href="#research" class="btn btn-primary">Read the research</a>
            <a href="#waitlist" class="btn btn-secondary">Join the waitlist</a>
            <span class="hero-status">In development for Android, with iOS to follow</span>
          </div>
        </div>

        <figure class="plate-figure">
          <div class="plate-frame">
            ${renderPlateOneSvg()}
          </div>
          <figcaption class="plate-caption">
            <p class="plate-title">
              <span><strong>Plate 1.</strong> A friendship, as it grows in ${brand}</span>
              <span class="plate-hint">Choose a note to highlight it on the plate</span>
            </p>
            <ul class="plate-legend" aria-label="Plate 1 notes">
              <li>
                <button type="button" class="legend-btn" data-legend="a" aria-pressed="false">
                  <span class="callout-letter" aria-hidden="true">a</span>
                  <span><strong>The flower</strong> is what you share. Everyone from work grows the same kind, and so does everyone from rugby.</span>
                </button>
              </li>
              <li>
                <button type="button" class="legend-btn" data-legend="b" aria-pressed="false">
                  <span class="callout-letter" aria-hidden="true">b</span>
                  <span><strong>Its height</strong> is history. It grows with the days you've talked, and never shrinks.</span>
                </button>
              </li>
              <li>
                <button type="button" class="legend-btn" data-legend="c" aria-pressed="false">
                  <span class="callout-letter" aria-hidden="true">c</span>
                  <span><strong>Its bloom</strong> is how recently you talked. After a long gap the plant rests, and a call brings it back.</span>
                </button>
              </li>
              <li>
                <button type="button" class="legend-btn" data-legend="d" aria-pressed="false">
                  <span class="callout-letter" aria-hidden="true">d</span>
                  <span><strong>Where it stands</strong> is closeness. Your closest people are at the front.</span>
                </button>
              </li>
            </ul>
          </figcaption>
        </figure>
      </div>
    </section>

    <section id="research" class="stat-band">
      <div class="container">
        <div class="stat-layout reveal">
          <p class="stat-figure" aria-hidden="true">50%</p>
          <div class="stat-body">
            <h2>50% higher odds of survival for people with stronger social relationships</h2>
            <p>That's the average across 148 studies and 308,849 people, over an average follow-up of 7.5 years.${cite(1)} It's a link, not proof that friendship lengthens a life. The authors found it comparable to well-established risks for early death.</p>
          </div>
        </div>
      </div>
    </section>

    <section class="findings-section">
      <div class="container">
        <div class="section-header">
          <p class="section-kicker">The evidence</p>
          <h2>Three findings behind the app</h2>
        </div>

        <article class="finding reveal">
          <div class="finding-grid">
            <div class="finding-text">
              <span class="finding-num">Finding 01</span>
              <h3>Your attention is a budget, not a hard cap</h3>
              <p>Popular summaries say human brains can hold 150 friends. A 2021 re-analysis found primate brain data can't support any single number—95% estimates span 4 to 520.${cite(2)} What does hold up in real phone logs is the shape of attention: people keep a steady share of their finite time for a handful of close ties, even as individual names rotate in and out.${cite(3)} Across many human groups, those layers roughly triple in size: 3 to 5, then 9 to 15, then 30 to 45.${cite(4)}${cite(5)}</p>
              <p class="in-kinship"><strong>In ${brand}:</strong> rings of 5, 15, and 50 aren't a score—they're a practical budget that asks who gets your limited weeks. You can adjust the usual gap for any label or person, or mark a friendship as never fading.</p>
              <div class="ring-table-wrap">
                <table class="ring-table">
                  <caption>Ring sizes in ${brand} compared with group sizes found in research</caption>
                  <thead>
                    <tr>
                      <th scope="col">Ring</th>
                      <th scope="col">Up to, in ${brand}</th>
                      <th scope="col">Groups found</th>
                    </tr>
                  </thead>
                  <tbody>
                    <tr>
                      <th scope="row">Closest</th>
                      <td>5</td>
                      <td>3 to 5</td>
                    </tr>
                    <tr>
                      <th scope="row">Close friends</th>
                      <td>15</td>
                      <td>9 to 15</td>
                    </tr>
                    <tr>
                      <th scope="row">Friends</th>
                      <td>50</td>
                      <td>30 to 45</td>
                    </tr>
                  </tbody>
                </table>
              </div>
            </div>
            <div class="rings-visual">
              ${renderRingsSvg()}
            </div>
          </div>
        </article>

        <article class="finding reveal">
          <div class="finding-text">
            <span class="finding-num">Finding 02</span>
            <h3>Friendships drift unevenly—and resting ties keep their value</h3>
            <p>Across 277 studies and more than 177,000 people, friendship circles shrink from young adulthood onward—especially around moves, new jobs, and parenthood—while family circles stay steady.${cite(6)} In a smaller 18-month study of 25 students leaving school, keeping up contact buffered decline most for women, while shared activities mattered most for men.${cite(7)} The upside: quiet ties aren't gone. In a field study of reconnected work contacts, dormant ties delivered both the trust of close colleagues and fresh perspective.${cite(8)}</p>
            <p class="in-kinship"><strong>In ${brand}:</strong> a plant goes from bloom to green to resting as time passes, and you can log calls, messages, or time spent together. Nothing dies, and nothing you've grown is lost.</p>
          </div>
          <div class="triptych">
            <figure class="specimen-card">
              ${renderSeasonSpecimenSvg('bloom')}
              <figcaption>Talked lately</figcaption>
            </figure>
            <figure class="specimen-card">
              ${renderSeasonSpecimenSvg('green')}
              <figcaption>A while ago</figcaption>
            </figure>
            <figure class="specimen-card">
              ${renderSeasonSpecimenSvg('rest')}
              <figcaption>Long quiet</figcaption>
            </figure>
          </div>
        </article>

        <article class="finding reveal">
          <div class="finding-grid">
            <div class="finding-text">
              <span class="finding-num">Finding 03</span>
              <h3>We hold back, and it's more welcome than we think</h3>
              <p>In two experiments, people picked an old friend they wanted to reconnect with, had their details at hand, and were given time to send a message. Only 28% and 37% sent it—though warming up with a quick note to a current friend made reaching out easier.${cite(9)} Yet other experiments found people underestimated how much an unexpected hello would be appreciated—especially when it came out of the blue${cite(10)}—and voice calls often felt warmer and more connecting than people expected compared with text.${cite(11)}</p>
              <p class="in-kinship"><strong>In ${brand}:</strong> home suggests a person or two, with Call right beside Message and a note on what to ask next time. The distance between meaning to and doing it is one tap.</p>
            </div>
            <figure class="chart-card">
              <figcaption class="chart-title">People asked to write to an old friend</figcaption>
              <ul class="chart-list">
                <li>
                  <div class="chart-meta">
                    <span class="chart-label">First experiment</span>
                    <span class="chart-sample">453 people</span>
                  </div>
                  <div class="chart-track" aria-hidden="true">
                    <div class="chart-fill chart-fill-exp1"></div>
                  </div>
                  <p class="chart-value">28% sent it</p>
                </li>
                <li>
                  <div class="chart-meta">
                    <span class="chart-label">Second experiment</span>
                    <span class="chart-sample">604 people</span>
                  </div>
                  <div class="chart-track" aria-hidden="true">
                    <div class="chart-fill chart-fill-exp2"></div>
                  </div>
                  <p class="chart-value">37% sent it</p>
                </li>
              </ul>
              <div class="chart-scale" aria-hidden="true">
                <span>0%</span>
                <span>25%</span>
                <span>50%</span>
                <span>75%</span>
                <span>100%</span>
              </div>
            </figure>
          </div>
        </article>
      </div>
    </section>

    <section id="the-app" class="section-dark">
      <div class="container">
        <div class="dark-intro reveal">
          <p class="section-kicker">How it works</p>
          <h2>A contacts app you're meant to put down</h2>
          <p>There's no feed to keep up with, and there are no likes and no followers. ${brand} suggests someone, opens the calling or messaging app you already use, and gets out of the way.</p>
        </div>
        <ul class="pillars reveal">
          <li>
            <h3>It replaces your contacts app.</h3>
            <p>Add, edit and merge the contacts already on your phone, from all your accounts.</p>
          </li>
          <li>
            <h3>It remembers what you'd forget.</h3>
            <p>Birthdays, when you last talked, and what to ask next time.</p>
          </li>
          <li>
            <h3>It's private.</h3>
            <p>No account needed. Your rings, talks and notes are encrypted on your phone, and ${brand} never reads your messages or call log.</p>
          </li>
          <li>
            <h3>It's free for you.</h3>
            <p>No personal subscription, no ads, and no lock-in—your contacts stay yours. Later, paid tools for clubs and groups will fund the work.</p>
          </li>
        </ul>
      </div>
    </section>

    <section id="waitlist" class="waitlist-section">
      <div class="container">
        <div class="waitlist-card reveal">
          <div class="waitlist-head">
            ${renderMarkSvg(28)}
            <h2>Hear when it's ready to try</h2>
          </div>
          <p class="waitlist-lead">${brand} is in development for Android first, with iOS to follow. Leave an email and we'll send a short note when there's a build to try. Nothing else.</p>
          <form id="waitlist-form" class="waitlist-form" action="/api/waitlist" method="POST">
            <div class="field-group">
              <label for="waitlist-email">Email address</label>
              <span id="waitlist-hint" class="field-hint">We only store your address to tell you when ${brand} is ready to try.</span>
              <div class="input-row">
                <input
                  type="email"
                  id="waitlist-email"
                  name="email"
                  autocomplete="email"
                  inputmode="email"
                  autocorrect="off"
                  autocapitalize="none"
                  spellcheck="false"
                  enterkeyhint="done"
                  required
                  aria-invalid="false"
                  aria-describedby="waitlist-hint"
                  data-error="waitlist-email-error"
                  placeholder="you@example.com"
                >
                <button id="waitlist-submit" type="submit" class="btn btn-primary">Notify me</button>
              </div>
              <span id="waitlist-email-error" class="error-msg">Please enter a valid email address.</span>
            </div>
            <div class="honeypot" aria-hidden="true">
              <label for="waitlist-website">Website</label>
              <input type="text" id="waitlist-website" name="website" tabindex="-1" autocomplete="off">
            </div>
            <p id="waitlist-status" class="form-status" role="status" data-state="${escapeHtml(statusState)}">${escapeHtml(statusText)}</p>
          </form>
          <div class="waitlist-links">
            <span>Follow the work on <a href="${escapeHtml(config.repoUrl)}">GitHub</a></span>
            <a href="/privacy">Read the privacy notes</a>
          </div>
        </div>
      </div>
    </section>

    <section class="limits-section">
      <div class="container">
        <div class="section-header">
          <p class="section-kicker">Honest limits</p>
          <h2>What the research doesn't settle</h2>
        </div>
        <ul class="limits-grid reveal">
          <li>
            <h3>There's no magic number of friends.</h3>
            <p>Estimates from primate brain size span 4 to 520 (or 2 to 336 under a second model), so there's no hard ceiling.${cite(2)} Our rings are there to help you choose. They don't measure you.</p>
          </li>
          <li>
            <h3>How often to talk is our guess.</h3>
            <p>${brand} starts with a week, a month, and three months for the first three rings. Those gaps are our design defaults, not clinical rules—and you can change them per label or per person.</p>
          </li>
          <li>
            <h3>Sample sizes and contexts vary.</h3>
            <p>The 18-month decay study followed 25 students at one stage of life,${cite(7)} the dormant-ties study examined work projects rather than casual friendships,${cite(8)} and several studies rely on Western samples.</p>
          </li>
          <li>
            <h3>${brand} itself hasn't been studied.</h3>
            <p>It's built on research about friendship. Nobody has tested yet whether the app strengthens one.</p>
          </li>
        </ul>
      </div>
    </section>

    <section id="references" class="references-section">
      <div class="container">
        <h2>References</h2>
        <ol class="ref-list">
          <li id="ref-1">Holt-Lunstad J, Smith TB, Layton JB (2010). Social relationships and mortality risk: a meta-analytic review. <cite>PLoS Medicine</cite> 7, e1000316. <a href="https://doi.org/10.1371/journal.pmed.1000316">doi.org/10.1371/journal.pmed.1000316</a></li>
          <li id="ref-2">Lindenfors P, Wartel A, Lind J (2021). 'Dunbar's number' deconstructed. <cite>Biology Letters</cite> 17, 20210158. <a href="https://doi.org/10.1098/rsbl.2021.0158">doi.org/10.1098/rsbl.2021.0158</a></li>
          <li id="ref-3">Saramäki J, Leicht EA, López E, Roberts SGB, Reed-Tsochas F, Dunbar RIM (2014). Persistence of social signatures in human communication. <cite>Proceedings of the National Academy of Sciences</cite> 111(3), 942–947. <a href="https://doi.org/10.1073/pnas.1308540110">doi.org/10.1073/pnas.1308540110</a></li>
          <li id="ref-4">Zhou W-X, Sornette D, Hill RA, Dunbar RIM (2005). Discrete hierarchical organization of social group sizes. <cite>Proceedings of the Royal Society B</cite> 272, 439–444. <a href="https://doi.org/10.1098/rspb.2004.2970">doi.org/10.1098/rspb.2004.2970</a></li>
          <li id="ref-5">Dunbar RIM (2020). Structure and function in human and primate social networks: implications for diffusion, network stability and health. <cite>Proceedings of the Royal Society A</cite> 476, 20200446. <a href="https://doi.org/10.1098/rspa.2020.0446">doi.org/10.1098/rspa.2020.0446</a></li>
          <li id="ref-6">Wrzus C, Hänel M, Wagner J, Neyer FJ (2013). Social network changes and life events across the life span: a meta-analysis. <cite>Psychological Bulletin</cite> 139(1), 53–80. <a href="https://doi.org/10.1037/a0028601">doi.org/10.1037/a0028601</a></li>
          <li id="ref-7">Roberts SGB, Dunbar RIM (2015). Managing relationship decay: network, gender, and contextual effects. <cite>Human Nature</cite> 26, 426–450. <a href="https://doi.org/10.1007/s12110-015-9242-7">doi.org/10.1007/s12110-015-9242-7</a></li>
          <li id="ref-8">Levin DZ, Walter J, Murnighan JK (2011). Dormant ties: the value of reconnecting. <cite>Organization Science</cite> 22(4), 923–939. <a href="https://doi.org/10.1287/orsc.1100.0576">doi.org/10.1287/orsc.1100.0576</a></li>
          <li id="ref-9">Aknin LB, Sandstrom GM (2024). People are surprisingly hesitant to reach out to old friends. <cite>Communications Psychology</cite> 2, 34. <a href="https://doi.org/10.1038/s44271-024-00075-8">doi.org/10.1038/s44271-024-00075-8</a></li>
          <li id="ref-10">Liu PJ, Rim S, Min L, Min KE (2023). The surprise of reaching out: Appreciated more than we think. <cite>Journal of Personality and Social Psychology</cite> 124, 754–771. <a href="https://doi.org/10.1037/pspi0000402">doi.org/10.1037/pspi0000402</a></li>
          <li id="ref-11">Kumar A, Epley N (2021). It's surprisingly nice to hear you: Misunderstanding the impact of communication media can lead to suboptimal choices of how to connect with others. <cite>Journal of Experimental Psychology: General</cite> 150(3), 595–607. <a href="https://doi.org/10.1037/xge0000962">doi.org/10.1037/xge0000962</a></li>
        </ol>
      </div>
    </section>
  `;

  return renderDocument({
    title: `${config.brandName} — ${config.tagline}`,
    description: 'A contacts app built on research into how friendships last. Free for individuals; in development for Android, with iOS to follow.',
    canonicalPath: '/',
    assetVersion: opts.assetVersion,
    skipTarget: 'main-content',
    body,
    config,
    includeScript: true,
  });
}

export function renderPrivacyPage(opts: { assetVersion: string; config?: SiteConfig }): string {
  const config = opts.config ?? DEFAULT_SITE_CONFIG;
  const brand = escapeHtml(config.brandName);
  const repoLabel = escapeHtml(config.repoUrl.replace(/^https?:\/\//, ''));
  const removalNote = config.contactEmail
    ? `To have your email removed from the waitlist, write to <a href="mailto:${escapeHtml(config.contactEmail)}">${escapeHtml(config.contactEmail)}</a>. Never post your email address in a public issue.`
    : `To have your email removed from the waitlist, contact the maintainer listed on <a href="${escapeHtml(config.repoUrl)}">${repoLabel}</a> (or open an issue asking how to send a removal request privately—never post your email address publicly).`;

  const body = `
    <div class="prose-page">
      <div class="container">
        <article class="prose-shell">
          <h1 id="main-content" tabindex="-1">Privacy</h1>
          <p class="prose-updated">Draft privacy notes · Last updated December 27, 2026</p>

          <section>
            <h2>This website</h2>
            <p>This site sets no cookies, runs no analytics or ad trackers, and makes no third-party requests. Its fonts are served directly from this domain.</p>
            <p>If you leave your email on the early-access waitlist, we store only your email address and the time you signed up in a Cloudflare D1 database so we can send a note when a build is ready to try. We don't sell or share that list.</p>
            <p>${removalNote}</p>
          </section>

          <section>
            <h2>The Android app</h2>
            <ul>
              <li><strong>Your contacts stay on your phone.</strong> ${brand} reads and edits the contacts already in Android's contacts database. It doesn't move them to our servers, and uninstalling ${brand} leaves your contacts intact.</li>
              <li><strong>Everything ${brand} adds is encrypted on device.</strong> Your rings, private labels, logged talks, and notes live in an encrypted SQLite database (SQLCipher) whose key stays in Android's Keystore.</li>
              <li><strong>Backups stay yours.</strong> Encrypted backup files use XChaCha20-Poly1305 with a recovery code generated on your phone. We never see your backup files or recovery code and can't recover a lost code.</li>
              <li><strong>No call log or message reading.</strong> ${brand} never asks for permission to read your call log, messages, or notifications.</li>
            </ul>
          </section>

          <section>
            <h2>Optional Bluesky sign-in</h2>
            <p>You don't need an account to use ${brand}. If you choose to sign in with an AT Protocol account (such as Bluesky), this domain serves the public metadata file at <a href="/oauth-client-metadata.json"><code>/oauth-client-metadata.json</code></a> that identifies the app during sign-in.</p>
            <ul>
              <li><strong>One permission.</strong> ${brand} asks only for <code>app.bsky.contact.getMatches</code> so it can read matches Bluesky's Find Friends has already made. It can't post, follow, or change anything on your account.</li>
              <li><strong>No contact uploads.</strong> To find people you know, ${brand} reads your Find Friends matches and your public Bluesky follow list, compares names on your phone, and asks you to confirm each link. It never uploads your phone contacts to Bluesky.</li>
              <li><strong>Public Bluesky lookups.</strong> Linking someone by handle, checking whether they accept Germ messages, or loading up to two of their newest posts (when enabled in Settings) queries Bluesky's public API without sending your sign-in.</li>
            </ul>
          </section>

          <section>
            <h2>Open source</h2>
            <p>${brand} is being built in the open at <a href="${escapeHtml(config.repoUrl)}">${repoLabel}</a>. You can inspect how the app, backup encryption, and this website handle your data directly.</p>
          </section>
        </article>
      </div>
    </div>
  `;

  return renderDocument({
    title: `Privacy — ${config.brandName}`,
    description: `How the ${config.brandName} website, Android app, and optional Bluesky sign-in handle your data.`,
    canonicalPath: '/privacy',
    assetVersion: opts.assetVersion,
    skipTarget: 'main-content',
    body,
    config,
    includeScript: false,
  });
}

export function renderNotFoundPage(opts: { assetVersion: string; config?: SiteConfig }): string {
  const config = opts.config ?? DEFAULT_SITE_CONFIG;
  const brand = escapeHtml(config.brandName);
  const body = `
    <div class="not-found">
      <div class="container">
        ${renderMarkSvg(42)}
        <h1 id="main-content" tabindex="-1">Page not found</h1>
        <p>That address isn't part of ${brand}. Head back to the main page to read the research or join the early-access waitlist.</p>
        <a href="/" class="btn btn-primary">Back to ${brand}</a>
      </div>
    </div>
  `;

  return renderDocument({
    title: `Page not found — ${config.brandName}`,
    description: 'The requested page could not be found.',
    canonicalPath: '/',
    assetVersion: opts.assetVersion,
    skipTarget: 'main-content',
    body,
    config,
    includeScript: false,
  });
}
