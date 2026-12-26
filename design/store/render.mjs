// Draws the Chrome Web Store images into store/images/ with headless Chrome:
//   screenshot-1 … screenshot-5 (1280 x 800): the real extension with made-up jobs, under a caption;
//   small-tile.png (440 x 280) and marquee.png (1400 x 560): the optional promo tiles;
//   store-icon-128.png: a copy of extension/icons/icon128.png (run npm run build:extension first).
//
//   node design/store/render.mjs ["path to chrome.exe"]
//
// The extension is loaded from a temporary copy into a throwaway profile (Extensions.loadUnpacked over
// --remote-debugging-pipe), so the jobs in your own browser are never read or touched. The pages are
// drawn at 125% (1024 x 544 CSS pixels), so the store's smaller previews stay readable.
import http from 'node:http';
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', '..');
const OUT = path.join(ROOT, 'store', 'images');
const CHROME = process.argv[2] || process.env.CHROME || 'C:/Program Files/Google/Chrome/Application/chrome.exe';
const TYPES = { '.html': 'text/html; charset=utf-8', '.css': 'text/css', '.js': 'text/javascript', '.svg': 'image/svg+xml', '.png': 'image/png', '.woff2': 'font/woff2' };
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/* The screenshots: what each shows, under which caption. */
const SHOTS = [
  { file: 'screenshot-1.png', raw: 'apply', title: 'Click Apply, and Jobsave saves the job' },
  { file: 'screenshot-2.png', raw: 'list', title: 'Every job you apply to, in one list' },
  { file: 'screenshot-3.png', raw: 'board', title: 'Drag jobs along, from Applied to Offer' },
  { file: 'screenshot-4.png', raw: 'stats', title: 'See how your search is going' },
  { file: 'screenshot-5.png', raw: 'export', title: 'Download Excel or CSV, or copy into Google Sheets' },
];

/* The day the pictures show, so they come out the same whenever they're drawn: what is due a follow-up, and
   the weeks under Stats, count from today. */
const TODAY = '2026-12-11T10:00:00';
const CLOCK = `(() => { const Real = Date; const ahead = new Real('${TODAY}').getTime() - Real.now();
  globalThis.Date = class extends Real { constructor(...a) { if (a.length) super(...a); else super(Real.now() + ahead); } static now() { return Real.now() + ahead; } }; })()`;

/* The mouse pointer drawn into a capture (the same one as on posting.html); its tip is at 2, 1.5. */
const POINTER = '<svg viewBox="0 0 20 24" width="20" height="24" aria-hidden="true"><path d="M2 1.5v17.2l4.3-4.1 2.9 6.6 3-1.3-2.9-6.5h6.2z" fill="#111" stroke="#fff" stroke-width="1.4" stroke-linejoin="round"/></svg>';

/* Made-up jobs (company, title, source, salary, status, applied, interview, work setup, favorite, notes). */
const JOBS = [
  ['Northwind Analytics', 'AI Engineer', 'Jobstreet', '₱90,000 – ₱120,000', 'Waiting for response', '2026-12-11', '', 'Hybrid'],
  ['Adventure Works', 'DevOps Engineer', 'Workday', '₱95,000 – ₱115,000', 'Applying', '2026-12-11', '', 'Hybrid'],
  ['Globex', 'Data Engineer', 'Indeed', '₱70,000 – ₱85,000', 'Interview scheduled', '2026-12-10', '2026-12-16', 'Remote', false, 'Second interview with the team lead'],
  ['Initech', 'QA Lead', 'LinkedIn', '', 'Applied', '2026-12-10', '', 'On-site'],
  ['Vandelay Industries', 'Operations Analyst', 'Kalibrr', '₱45,000 – ₱55,000', 'Applied', '2026-12-09', '', 'On-site'],
  ['Hooli', 'Frontend Developer', 'LinkedIn', '₱80,000 – ₱95,000', 'Interviewed', '2026-12-03', '2026-12-09', 'Remote', false, 'Take-home test sent back'],
  ['Umbrella Health', 'Machine Learning Engineer', 'Jobstreet', '₱110,000 – ₱140,000', 'Offer', '2026-12-01', '2026-12-07', 'Hybrid', true, 'Offer letter by Dec 15'],
  ['Fabrikam', 'Product Analyst', 'Jobstreet', '₱55,000 – ₱70,000', 'Waiting for response', '2026-11-28', '', 'Hybrid'],
  ['Contoso', 'Backend Developer', 'Indeed', '₱65,000 – ₱80,000', 'Rejected', '2026-11-27', '', 'On-site'],
  ['Wide World Importers', 'Data Analyst', 'OnlineJobs.ph', '₱40,000 – ₱50,000', 'Waiting for response', '2026-11-24', '', 'Remote'],
  ['Litware', 'Business Analyst', 'Glassdoor', '', 'Withdrawn', '2026-11-25', '', 'On-site'],
  ['Tailspin Toys', 'UX Designer', 'LinkedIn', '', 'To apply', '', '', 'Remote', true],
  /* the weeks before, for Stats */
  ['Proseware', 'Data Engineer', 'Jobstreet', '₱75,000 – ₱90,000', 'Interviewed', '2026-11-18', '2026-11-26', 'Hybrid'],
  ['Trey Research', 'Research Analyst', 'LinkedIn', '', 'Rejected', '2026-11-18', '', 'Remote'],
  ['Relecloud', 'Cloud Engineer', 'Indeed', '₱85,000 – ₱100,000', 'Rejected', '2026-11-16', '', 'Remote'],
  ['Woodgrove Bank', 'Systems Analyst', 'Jobstreet', '₱60,000 – ₱72,000', 'Rejected', '2026-11-12', '2026-11-19', 'On-site'],
  ['Coho Winery', 'Digital Marketer', 'Jobstreet', '', 'Rejected', '2026-11-11', '', 'On-site'],
  ['Lamna Healthcare', 'Data Analyst', 'Indeed', '₱50,000 – ₱62,000', 'Rejected', '2026-11-10', '', 'Hybrid'],
  ['Alpine Ski House', 'Web Developer', 'LinkedIn', '', 'Withdrawn', '2026-11-04', '', 'Remote'],
  ['Consolidated Messenger', 'Support Engineer', 'Jobstreet', '₱45,000 – ₱55,000', 'Rejected', '2026-11-03', '', 'On-site'],
  ['Munson’s Pickles', 'Operations Analyst', 'Jobstreet', '', 'Rejected', '2026-10-28', '', 'On-site'],
  ['VanArsdel', 'Junior Data Engineer', 'Indeed', '₱48,000 – ₱58,000', 'Rejected', '2026-10-27', '2026-11-05', 'Hybrid'],
  ['Tailwind Traders', 'Business Analyst', 'Jobstreet', '₱52,000 – ₱64,000', 'Rejected', '2026-10-26', '', 'Hybrid'],
  ['Fourth Coffee', 'IT Support', 'Indeed', '', 'Rejected', '2026-10-20', '', 'On-site'],
  ['Blue Yonder Airlines', 'QA Analyst', 'LinkedIn', '₱55,000 – ₱66,000', 'Rejected', '2026-10-14', '', 'Hybrid'],
  ['City Power & Light', 'Data Analyst', 'Jobstreet', '', 'Rejected', '2026-10-13', '', 'On-site'],
];

function storage() {
  const out = {};
  JOBS.forEach(([company, title, source, salary, status, applied, interview, workSetup, favorite, notes], i) => {
    const id = 'store-' + String(i + 1).padStart(2, '0');
    /* nine in the morning, so before TODAY's ten: a later one would be highlighted as new */
    const at = new Date(Date.parse((applied || '2026-12-11') + 'T09:00:00') - i * 60000).toISOString();
    /* answered applications have when it came, for Stats' usual days to a reply */
    const reply = { Rejected: 9, Interviewed: 5, 'Interview scheduled': 4, Offer: 4 }[status];
    const later = (days) => new Date(Date.parse(at) + days * 86400000).toISOString();
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, '-');
    out['job:' + id] = {
      id, company, title, source, link: 'https://jobs.example.com/' + slug + '-' + (4100 + i), salary, dateApplied: applied, status,
      contactPerson: '', contactEmail: '', interviewDate: interview, notes: notes || '', workSetup, location: 'Metro Manila', workType: 'Full-time',
      key: '', createdAt: at, updatedAt: at, sheet: 'main', ...(favorite ? { favorite: true } : {}),
      ...(reply ? { history: [{ status: 'Waiting for response', at }, { status, at: later(reply + (i % 3)) }] } : {}),
    };
  });
  out.sheets = { list: [{ id: 'main', name: 'Job hunt' }, { id: 'freelance', name: 'Freelance' }, { id: 'abroad', name: 'Abroad' }], active: 'main', updatedAt: '2026-12-01T00:00:00.000Z' };
  out.freshJobs = { at: new Date(TODAY).toISOString(), ids: [] }; /* none of them highlighted as new */
  return out;
}

/* ------------------------------------------------------------------ a browser to draw in */

const work = fs.mkdtempSync(path.join(os.tmpdir(), 'jobsave-store-'));
const ext = path.join(work, 'extension');
const raw = path.join(work, 'raw');
fs.cpSync(path.join(ROOT, 'extension'), ext, { recursive: true });
/* as the store has it: writing with AI switched off (npm run package -- --no-ai), so the card has no
   Cover letter button. Take this out once writing is released. */
const cloudConfig = path.join(ext, 'cloud-config.js');
fs.writeFileSync(cloudConfig, fs.readFileSync(cloudConfig, 'utf8').replace(/(\bai:\s*)true\b/, '$1false'));
fs.mkdirSync(raw);
fs.mkdirSync(OUT, { recursive: true });

/* the repository over http (the fonts load as on the landing page), and the raw captures under /raw/ */
const server = http.createServer((req, res) => {
  const p = decodeURIComponent(new URL(req.url, 'http://x').pathname);
  const file = p.startsWith('/raw/') ? path.join(raw, p.slice(5)) : path.join(ROOT, p);
  if (!file.startsWith(ROOT) && !file.startsWith(raw)) { res.writeHead(403); res.end(); return; }
  fs.readFile(file, (err, data) => {
    if (err) { res.writeHead(404); res.end(); return; }
    res.writeHead(200, { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' });
    res.end(data);
  });
}).listen(0, '127.0.0.1');
await new Promise((r) => server.once('listening', r));
const HOST = 'http://127.0.0.1:' + server.address().port;

const proc = spawn(CHROME, ['--headless=new', '--remote-debugging-pipe', '--enable-unsafe-extension-debugging', '--hide-scrollbars',
  '--force-color-profile=srgb', '--user-data-dir=' + path.join(work, 'profile'), '--no-first-run', '--no-default-browser-check',
  '--window-size=1400,900', 'about:blank'], { stdio: ['ignore', 'ignore', 'ignore', 'pipe', 'pipe'] });
const toChrome = proc.stdio[3];
const fromChrome = proc.stdio[4];
fromChrome.setEncoding('utf8');
let buffer = '';
let seq = 0;
const pending = new Map();
fromChrome.on('data', (d) => {
  buffer += d;
  let i;
  while ((i = buffer.indexOf('\0')) >= 0) {
    const msg = JSON.parse(buffer.slice(0, i));
    buffer = buffer.slice(i + 1);
    const p = msg.id && pending.get(msg.id);
    if (!p) continue;
    pending.delete(msg.id);
    if (msg.error) p.reject(new Error(p.method + ': ' + msg.error.message)); else p.resolve(msg.result);
  }
});
const send = (method, params = {}, sessionId) => new Promise((resolve, reject) => {
  const id = ++seq;
  pending.set(id, { resolve, reject, method });
  toChrome.write(JSON.stringify({ id, method, params, sessionId }) + '\0');
});

/** A tab of the given size; scale 1.25 draws the page at 125%. */
async function open(url, { width, height, scale = 1 }) {
  const { targetId } = await send('Target.createTarget', { url: 'about:blank' });
  const { sessionId } = await send('Target.attachToTarget', { targetId, flatten: true });
  const s = (m, p) => send(m, p, sessionId);
  await s('Page.enable');
  await s('Runtime.enable');
  await s('Emulation.setDeviceMetricsOverride', { width, height, deviceScaleFactor: scale, mobile: false });
  await s('Emulation.setEmulatedMedia', { features: [{ name: 'prefers-color-scheme', value: 'light' }] });
  await s('Page.addScriptToEvaluateOnNewDocument', { source: CLOCK });
  await s('Page.navigate', { url });
  await s('Page.bringToFront'); /* a tab behind another draws no frames */
  await sleep(1200);
  const tab = {
    async eval(expression) {
      const r = await s('Runtime.evaluate', { expression, awaitPromise: true, returnByValue: true });
      if (r.exceptionDetails) throw new Error(r.exceptionDetails.exception?.description || r.exceptionDetails.text);
      return r.result.value;
    },
    async ready() { await tab.eval('document.fonts.ready.then(() => true)'); await sleep(300); },
    async reload() { await s('Page.reload'); await sleep(1500); await tab.ready(); },
    async shot(file) {
      const { data } = await s('Page.captureScreenshot', { format: 'png' });
      fs.writeFileSync(file, Buffer.from(data, 'base64'));
    },
    async click(selector) {
      const box = await tab.eval(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
        return { x: r.left + Math.min(24, r.width / 2), y: r.top + r.height / 2 }; })()`);
      await s('Input.dispatchMouseEvent', { type: 'mouseMoved', x: box.x, y: box.y });
      await s('Input.dispatchMouseEvent', { type: 'mousePressed', x: box.x, y: box.y, button: 'left', buttons: 1, clickCount: 1 });
      await s('Input.dispatchMouseEvent', { type: 'mouseReleased', x: box.x, y: box.y, button: 'left', buttons: 0, clickCount: 1 });
      await sleep(400);
    },
    async away() { await s('Input.dispatchMouseEvent', { type: 'mouseMoved', x: 2, y: 2 }); await sleep(200); },
    /* Moves the mouse onto an element and draws a pointer there: a capture has no mouse pointer of its own. */
    async hover(selector) {
      const at = await tab.eval(`(() => { const r = document.querySelector(${JSON.stringify(selector)}).getBoundingClientRect();
        return { x: Math.round(r.left + r.width * 0.7), y: Math.round(r.top + r.height * 0.55) }; })()`);
      await s('Input.dispatchMouseEvent', { type: 'mouseMoved', x: at.x, y: at.y });
      await tab.eval(`(() => { const p = document.createElement('div'); p.id = 'store-pointer';
        p.style.cssText = 'position:fixed;z-index:2147483647;pointer-events:none;left:${at.x - 2}px;top:${at.y - 1.5}px';
        p.innerHTML = ${JSON.stringify(POINTER)}; document.body.append(p); return true; })()`);
      await sleep(250);
    },
    async unhover() { await tab.eval(`document.getElementById('store-pointer')?.remove(), true`); await tab.away(); },
    async key(key, code, vk) {
      await s('Input.dispatchKeyEvent', { type: 'rawKeyDown', key, code, windowsVirtualKeyCode: vk });
      await s('Input.dispatchKeyEvent', { type: 'keyUp', key, code, windowsVirtualKeyCode: vk });
      await sleep(250);
    },
    close: () => send('Target.closeTarget', { targetId }),
  };
  return tab;
}

let failed = false;
try {
  const { id } = await send('Extensions.loadUnpacked', { path: ext });
  const PAGE = { width: 1024, height: 544, scale: 1.25 };

  /* the Jobsave page with the made-up jobs */
  const app = await open('chrome-extension://' + id + '/app.html', PAGE);
  await app.eval(`Promise.all([chrome.storage.local.set(${JSON.stringify(storage())}),
    chrome.storage.sync.set({ theme: 'light', cardStyle: 'full', cardMode: 'light' })]).then(() => true)`);
  await app.reload();
  await app.away();
  await app.shot(path.join(raw, 'list.png'));

  /* the board, the pointer on a card */
  await app.click('#views [data-view="board"]');
  await app.eval('document.activeElement.blur(), true'); /* no focus ring left on a button */
  await app.hover('.job-card[data-id="store-03"] .card-open');
  await app.shot(path.join(raw, 'board.png'));
  await app.unhover();

  await app.click('#views [data-view="stats"]');
  await app.eval('document.activeElement.blur(), true');
  await app.away();
  await app.shot(path.join(raw, 'stats.png'));
  await app.click('#views [data-view="table"]');
  await app.eval('document.activeElement.blur(), true');

  await app.click('#exportBtn');
  await app.away();
  await app.shot(path.join(raw, 'export.png'));
  await app.key('Escape', 'Escape', 27);

  /* the card, as background.js draws it after Apply, on a made-up job site */
  const card = await app.eval(`chrome.runtime.sendMessage({ type: 'test-card' }).then((res) => {
    res.view.preview = { title: 'AI Engineer', company: 'Northwind Analytics', link: '', hue: jtHueOf('Northwind Analytics') };
    res.view.line = 'AI Engineer — Northwind Analytics';
    res.view.sheet = 'Job hunt';
    res.view.mode = 'light';
    return res;
  })`);
  const posting = await open(HOST + '/design/store/posting.html', PAGE);
  await posting.ready();
  const toast = fs.readFileSync(path.join(ROOT, 'extension', 'toast.js'), 'utf8');
  await posting.eval(toast + `\n;jobTrackerToast(${JSON.stringify(card.view)}, ${JSON.stringify(card.font)}, false); true`);
  await sleep(900);
  await posting.shot(path.join(raw, 'apply.png'));

  /* each capture under its caption */
  for (const shot of SHOTS) {
    const frame = await open(HOST + '/design/store/frame.html?img=/raw/' + shot.raw + '.png&title=' + encodeURIComponent(shot.title), { width: 1280, height: 800 });
    await frame.ready();
    await frame.shot(path.join(OUT, shot.file));
    await frame.close();
  }

  for (const [file, page, width, height] of [['small-tile.png', 'tile.html', 440, 280], ['marquee.png', 'marquee.html', 1400, 560]]) {
    const tile = await open(HOST + '/design/store/' + page, { width, height });
    await tile.ready();
    await tile.shot(path.join(OUT, file));
    await tile.close();
  }
  fs.copyFileSync(path.join(ROOT, 'extension', 'icons', 'icon128.png'), path.join(OUT, 'store-icon-128.png'));
  console.log('Wrote ' + [...SHOTS.map((s) => s.file), 'small-tile.png', 'marquee.png', 'store-icon-128.png'].map((f) => path.relative(ROOT, path.join(OUT, f))).join(', '));
} catch (e) {
  failed = true;
  console.error(e.message);
} finally {
  try { await send('Browser.close'); } catch (e) { /* already gone */ }
  await new Promise((r) => { if (proc.exitCode !== null) r(); else { proc.once('exit', r); setTimeout(() => { proc.kill(); r(); }, 3000); } });
  server.close();
  try { fs.rmSync(work, { recursive: true, force: true, maxRetries: 5, retryDelay: 200 }); } catch (e) { /* a file still held */ }
}
process.exit(failed ? 1 : 0);
