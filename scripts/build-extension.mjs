// Prepares extension/ for "Load unpacked":  npm run build:extension
//  - copies the page reader (src/Bookmarklet.js) to extension/extractor.js
//  - copies the clean-up rules (src/Job.js) to extension/job.js
//  - copies the Geist fonts to extension/fonts
//  - builds the SVG monogram and transparent blue JT toolbar icons
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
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

function png(size, paint) {
  const stride = size * 4 + 1;
  const raw = Buffer.alloc(stride * size);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) raw.set(paint(x, y, size), y * stride + 1 + x * 4);
  }
  const chunk = (type, data) => {
    const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
    const len = Buffer.alloc(4);
    len.writeUInt32BE(data.length);
    const crc = Buffer.alloc(4);
    crc.writeUInt32BE(zlib.crc32(body) >>> 0);
    return Buffer.concat([len, body, crc]);
  };
  const head = Buffer.alloc(13);
  head.writeUInt32BE(size, 0);
  head.writeUInt32BE(size, 4);
  head[8] = 8; // bit depth
  head[9] = 6; // RGBA
  return Buffer.concat([Buffer.from([137, 80, 78, 71, 13, 10, 26, 10]), chunk('IHDR', head), chunk('IDAT', zlib.deflateSync(raw)), chunk('IEND', Buffer.alloc(0))]);
}

/** Anti-aliased icon pixel: 5x5 samples per pixel. */
function iconPixel(x, y, size) {
  const S = 5;
  let covered = 0;
  for (let i = 0; i < S; i++) {
    for (let j = 0; j < S; j++) {
      const px = (x + (i + 0.5) / S) * 32 / size;
      const py = (y + (j + 0.5) / S) * 32 / size;
      if (brand.contains(px, py)) covered++;
    }
  }
  if (!covered) return [0, 0, 0, 0];
  return [...brand.rgb, Math.round((covered / (S * S)) * 255)];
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

export function build() {
  fs.writeFileSync(path.join(EXT, 'extractor.js'), extractorSource());
  fs.writeFileSync(path.join(EXT, 'job.js'), jobSource());
  copyFonts();
  fs.mkdirSync(path.join(EXT, 'icons'), { recursive: true });
  fs.writeFileSync(path.join(EXT, 'icons', 'monogram.svg'),
    '<!-- Generated from src/Brand.js by npm run build:extension. -->\n' +
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="${brand.viewBox}" fill="${brand.color}"><path d="${brand.path}"/></svg>\n`);
  for (const size of [16, 32, 48, 128]) fs.writeFileSync(path.join(EXT, 'icons', `icon${size}.png`), png(size, iconPixel));
  fs.writeFileSync(path.join(EXT, 'icons', 'monogram.png'), png(512, iconPixel));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  build();
  console.log('extension/ is ready. In Chrome or Edge: Extensions > turn on Developer mode > Load unpacked > choose the extension folder.');
}
