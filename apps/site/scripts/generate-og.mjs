import { execFileSync } from 'node:child_process';
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { dirname, join, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

const here = dirname(fileURLToPath(import.meta.url));
const siteDir = resolve(here, '..');
const repoRoot = resolve(siteDir, '../..');
const outPath = join(siteDir, 'src/og-image.png');
const tmp = mkdtempSync(join(tmpdir(), 'kinship-og-'));

// Bundle garden-svg.ts (and @kinship/garden) with esbuild so the OG card reuses the exact site artwork.
const bundledSvgPath = join(tmp, 'garden-svg.mjs');
execFileSync(join(repoRoot, 'node_modules/.bin/esbuild'), [
  join(siteDir, 'src/garden-svg.ts'),
  '--bundle',
  '--format=esm',
  '--platform=node',
  `--outfile=${bundledSvgPath}`,
], { stdio: 'inherit' });
const { renderMarkSvg, renderOgGardenSvg } = await import(bundledSvgPath);

const literataB64 = readFileSync(join(repoRoot, 'node_modules/@fontsource-variable/literata/files/literata-latin-wght-normal.woff2')).toString('base64');
const figtreeB64 = readFileSync(join(repoRoot, 'node_modules/@fontsource-variable/figtree/files/figtree-latin-wght-normal.woff2')).toString('base64');

const html = `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8">
<style>
  @font-face {
    font-family: 'Literata';
    font-style: normal;
    font-weight: 200 900;
    src: url(data:font/woff2;base64,${literataB64}) format('woff2');
  }
  @font-face {
    font-family: 'Figtree';
    font-style: normal;
    font-weight: 300 900;
    src: url(data:font/woff2;base64,${figtreeB64}) format('woff2');
  }
  * { box-sizing: border-box; }
  html, body {
    margin: 0;
    padding: 0;
    width: 1200px;
    height: 630px;
    overflow: hidden;
    background: #FBFAF7;
    color: #10261B;
    font-family: 'Figtree', system-ui, sans-serif;
  }
  .card {
    display: grid;
    grid-template-columns: 620px 580px;
    width: 1200px;
    height: 630px;
  }
  .copy {
    padding: 68px 56px 64px 72px;
    display: flex;
    flex-direction: column;
    justify-content: space-between;
    border-right: 1px solid #D7DFD8;
  }
  .brand {
    display: flex;
    align-items: center;
    gap: 14px;
    font-family: 'Literata', Georgia, serif;
    font-size: 32px;
    font-weight: 600;
    letter-spacing: -0.02em;
    color: #10261B;
  }
  .headline {
    font-family: 'Literata', Georgia, serif;
    font-size: 56px;
    font-weight: 500;
    line-height: 1.08;
    letter-spacing: -0.025em;
    color: #10261B;
    margin: 0 0 22px;
  }
  .lead {
    font-size: 24px;
    line-height: 1.45;
    color: #3A5446;
    margin: 0;
    max-width: 24ch;
  }
  .footer {
    display: flex;
    align-items: center;
    gap: 12px;
    font-size: 20px;
    color: #2F6B4F;
    font-weight: 600;
  }
  .dot {
    width: 8px;
    height: 8px;
    border-radius: 50%;
    background: #B94A3B;
  }
  .garden {
    width: 580px;
    height: 630px;
    overflow: hidden;
  }
</style>
</head>
<body>
  <div class="card">
    <div class="copy">
      <div class="brand">
        ${renderMarkSvg(42)}
        <span>Kinship</span>
      </div>
      <div>
        <h1 class="headline">Friendship, studied and put into practice</h1>
        <p class="lead">A contacts app built on research into how friendships last.</p>
      </div>
      <div class="footer">
        <span>Your contacts, closer</span>
        <span class="dot"></span>
        <span style="color:#3A5446;font-weight:500;">Android, in development</span>
      </div>
    </div>
    <div class="garden">
      ${renderOgGardenSvg()}
    </div>
  </div>
</body>
</html>`;

try {
  const htmlPath = join(tmp, 'og.html');
  writeFileSync(htmlPath, html, 'utf8');
  execFileSync(
    'google-chrome',
    [
      '--headless=new',
      '--disable-gpu',
      '--no-sandbox',
      '--hide-scrollbars',
      '--window-size=1200,630',
      `--screenshot=${outPath}`,
      `file://${htmlPath}`,
    ],
    { stdio: 'inherit' },
  );
  const size = readFileSync(outPath).byteLength;
  console.log(`Generated ${outPath} (${size} bytes)`);
} finally {
  rmSync(tmp, { recursive: true, force: true });
}
