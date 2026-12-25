// Draws the website's share images (1200 x 630, docs/assets) with headless Chrome, in light mode:
// og-image.png from og-image.html (the landing page) and og-template.png from og-template.html (the template).
//   node design/og-image/render.mjs [og-image | og-template] ["path to chrome.exe"]    (both without a name)
// The page is served over http, as the landing page is, so the fonts load the same way.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const NAMES = ['og-image', 'og-template'];
const args = process.argv.slice(2);
const wanted = NAMES.filter((name) => args.includes(name));
const CHROME = args.find((a) => !NAMES.includes(a)) || process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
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

for (const name of wanted.length ? wanted : NAMES) {
  const out = path.join(ROOT, 'docs', 'assets', name + '.png');
  const work = fs.mkdtempSync(path.join(os.tmpdir(), 'og-'));
  const drawn = path.join(work, name + '.png'); /* copied over once it's there, so a failed run doesn't pass for a new picture */
  const url = 'http://127.0.0.1:' + server.address().port + '/design/og-image/' + name + '.html';
  const chrome = spawn(CHROME, ['--headless=new', '--hide-scrollbars', '--force-device-scale-factor=1', '--window-size=1200,630',
    '--force-color-profile=srgb', '--blink-settings=preferredColorScheme=1', '--user-data-dir=' + path.join(work, 'profile'), '--no-first-run',
    '--virtual-time-budget=3000', '--screenshot=' + drawn, url], { stdio: 'inherit' });
  const code = await new Promise((r) => chrome.on('exit', r));
  if (code === 0 && fs.existsSync(drawn)) {
    fs.copyFileSync(drawn, out);
    console.log('Wrote ' + path.relative(ROOT, out));
  } else {
    console.error('Chrome did not draw ' + name + ' (exit ' + code + ').');
    process.exitCode = 1;
  }
  fs.rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 });
}
server.close();
