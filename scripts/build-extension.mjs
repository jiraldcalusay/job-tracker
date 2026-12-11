// Prepares extension/ for "Load unpacked":  npm run build:extension
//  - copies the page reader (src/Bookmarklet.js) to extension/extractor.js
//  - copies the clean-up rules (src/Job.js) to extension/job.js
//  - copies the Geist fonts to extension/fonts
//  - draws the logo's files from src/Brand.js: the J for the pages, the toolbar icons and the app icon
//  - copies the fonts and draws the icons for the landing page (docs/assets, published with GitHub Pages)
import fs from 'node:fs';
import path from 'node:path';
import sharp from 'sharp';
import { fileURLToPath } from 'node:url';
import brand from '../src/Brand.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const EXT = path.join(ROOT, 'extension');
const generated = (from) => '/* Generated from src/' + from + ' by `npm run build:extension`. Edit that file, not this one. */\n' +
  fs.readFileSync(path.join(ROOT, 'src', from), 'utf8');

export function extractorSource() {
  return generated('Bookmarklet.js');
}

export function jobSource() {
  return generated('Job.js');
}

/** Geist Sans / Geist Mono (SIL Open Font License), bundled so pages work offline. */
function copyFonts() {
  const from = path.join(ROOT, 'node_modules', 'geist');
  const to = path.join(EXT, 'fonts');
  if (!fs.existsSync(from)) {
    if (fs.existsSync(path.join(to, 'Geist-Variable.woff2'))) return;
    throw new Error('Run npm install first (the Geist font comes from the "geist" package).');
  }
  fs.mkdirSync(to, { recursive: true });
  fs.copyFileSync(path.join(from, 'dist', 'fonts', 'geist-sans', 'Geist-Variable.woff2'), path.join(to, 'Geist-Variable.woff2'));
  fs.copyFileSync(path.join(from, 'dist', 'fonts', 'geist-mono', 'GeistMono-Variable.woff2'), path.join(to, 'GeistMono-Variable.woff2'));
  fs.copyFileSync(path.join(from, 'LICENSE.txt'), path.join(to, 'OFL.txt'));
}

const num = (v) => +v.toFixed(3);
const svgText = (size, viewBox, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg"${size ? ` width="${size}" height="${size}"` : ''} viewBox="${viewBox.map(num).join(' ')}">${body}</svg>`;

/**
 * The J alone, nearly as tall as the square: the toolbar, the right-click menu, the pages' tab icon.
 * Fitted to whole pixels at 16 and 32 px: 54 grid units across makes the stem (x 33.5 to 47) 4 px wide
 * at 16 px with its left edge on pixel 9, and the top 0.19 px down leaves a clear row under the bookmark.
 */
export function bareIcon(size) {
  const k = 16 / 54;
  return svgText(size, [33.5 - 9 / k, brand.ink[1] - 0.19 / k, 54, 54], `<path fill="${brand.color}" d="${brand.path}"/>`);
}

/** The app icon: the J in light blue on a rounded blue square. `margin` is the clear share on each side. */
export function tileIcon(size, margin = 0, radius = 14) {
  const [x, y, w, h] = brand.ink;
  const k = 0.625;
  const s = 64 / (1 - 2 * margin);
  const o = (64 - s) / 2;
  return svgText(size, [o, o, s, s],
    `<rect width="64" height="64"${radius ? ` rx="${radius}"` : ''} fill="${brand.tile}"/>` +
    `<path fill="${brand.onTile}" transform="translate(${num(32 - k * (x + w / 2))} ${num(32 - k * (y + h / 2))}) scale(${k})" d="${brand.path}"/>`);
}

/** The logo's files, from src/Brand.js. Each PNG is drawn at its own size (no scaling of a smaller one). */
async function buildIcons(iconDir) {
  fs.mkdirSync(iconDir, { recursive: true });
  /* the J in its box in the logo, for the pages' CSS masks (base.css) */
  fs.writeFileSync(path.join(iconDir, 'mark.svg'),
    '<!-- Generated from src/Brand.js by npm run build:extension. -->\n' +
    svgText(0, brand.box, `<path fill="${brand.color}" d="${brand.path}"/>`) + '\n');
  const png = (svg, file) => sharp(Buffer.from(svg)).png().toFile(path.join(iconDir, file));
  await png(bareIcon(16), 'icon16.png');
  await png(bareIcon(32), 'icon32.png');
  await png(tileIcon(48), 'icon48.png');
  await png(tileIcon(128, 0.125), 'icon128.png'); /* the Web Store's 96 px icon with 16 px clear around it */
  await png(tileIcon(512), 'logo-512.png'); /* for listings and Google's sign-in screen; not used by the extension */
}

/** The landing page's fonts and icons (docs/index.html), from the same sources as the extension's. */
async function buildSite(dir) {
  fs.mkdirSync(path.join(dir, 'fonts'), { recursive: true });
  for (const file of ['Geist-Variable.woff2', 'GeistMono-Variable.woff2', 'OFL.txt']) {
    fs.copyFileSync(path.join(EXT, 'fonts', file), path.join(dir, 'fonts', file));
  }
  fs.writeFileSync(path.join(dir, 'favicon.svg'), '<!-- Generated from src/Brand.js by npm run build:extension. -->\n' + tileIcon(0) + '\n');
  const png = (svg, file) => sharp(Buffer.from(svg)).png().toFile(path.join(dir, file));
  await png(tileIcon(32), 'favicon-32.png');
  await png(tileIcon(180, 0, 0), 'apple-touch-icon.png'); /* square: iPhones and iPads round the corners themselves */
}

export async function build() {
  fs.writeFileSync(path.join(EXT, 'extractor.js'), extractorSource());
  fs.writeFileSync(path.join(EXT, 'job.js'), jobSource());
  copyFonts();
  await buildIcons(path.join(EXT, 'icons'));
  await buildSite(path.join(ROOT, 'docs', 'assets'));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  await build();
  console.log('extension/ is ready. In Chrome or Edge: Extensions > turn on Developer mode > Load unpacked > choose the extension folder.');
}
