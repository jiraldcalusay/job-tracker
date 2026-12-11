// Draws docs/assets/og-image.png (1200 x 630) from og-image.html with headless Chrome, in light mode.
//   node design/og-image/render.mjs ["path to chrome.exe"]
// The page is served over http, as the landing page is, so the fonts load the same way.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.join(ROOT, 'docs', 'assets', 'og-image.png');
const CHROME = process.argv[2] || process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };

const server = http.createServer((req, res) => {
  const file = path.join(ROOT, decodeURIComponent(new URL(req.url, 'http://x').pathname));
  if (!file.startsWith(ROOT)) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));

const profile = fs.mkdtempSync(path.join(os.tmpdir(), 'og-'));
const url = 'http://127.0.0.1:' + server.address().port + '/design/og-image/og-image.html';
const chrome = spawn(CHROME, ['--headless=new', '--hide-scrollbars', '--force-device-scale-factor=1', '--window-size=1200,630',
  '--force-color-profile=srgb', '--blink-settings=preferredColorScheme=1', '--user-data-dir=' + profile, '--no-first-run',
  '--virtual-time-budget=3000', '--screenshot=' + OUT, url], { stdio: 'inherit' });
const code = await new Promise((r) => chrome.on('exit', r));
server.close();
fs.rmSync(profile, { recursive: true, force: true });
if (code !== 0 || !fs.existsSync(OUT)) { console.error('Chrome did not draw the image (exit ' + code + ').'); process.exit(1); }
console.log('Wrote ' + path.relative(ROOT, OUT));
