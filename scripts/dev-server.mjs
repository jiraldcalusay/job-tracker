/**
 * Local preview of the Job Tracker web app:  npm run dev
 *
 * Runs the real src/ code with the test suite's Apps Script stand-ins. Rows go
 * to an in-memory PRACTICE copy of the "Job Updates" table (seeded with sample
 * rows, viewable at /sheet/edit). It resets when you stop the server; your real
 * Google Sheet is never touched. Pasted links are fetched for real, the way
 * UrlFetchApp does once deployed. The Track job button on this page points
 * here, so you can try it on live job pages before deploying.
 *
 * Edits to src/ are picked up on the next page load or action.
 */
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { loadApp, FakeSheets, HEADERS } from '../test/harness.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC_FILES = ['Job.js', 'Bookmarklet.js', 'Code.js'].map((f) => path.join(ROOT, 'src', f));
const PUBLIC_FUNCTIONS = new Set(['getSetup', 'fetchJob', 'prepareJob', 'addJob', 'undoAdd']);
const FIRST_PORT = Number(process.env.PORT) || 3456;

let base = '';
let fake = null;
let app = null;
let loadedAt = 0;

/** Like UrlFetchApp.fetch for a web page: follows redirects, returns the final status, headers and body. */
function fetchPage(url) {
  let out;
  try {
    out = execFileSync('curl', ['-sS', '-L', '--compressed', '--max-time', '20', '--proto', '=http,https', '--proto-redir', '=http,https',
      '-A', 'Mozilla/5.0 (compatible; JobTracker/1.0)', '-H', 'Accept: text/html,application/xhtml+xml;q=0.9,*/*;q=0.8',
      '-H', 'Accept-Language: en-US,en;q=0.9', '-D', '-', url], { encoding: 'utf8', maxBuffer: 32 * 1024 * 1024, windowsHide: true });
  } catch (e) {
    throw new Error(String(e.stderr || e.message).trim().split('\n')[0] || 'Address unavailable: ' + url);
  }
  let rest = out;
  let code = 0;
  let headers = {};
  while (/^HTTP\/[\d.]+ \d{3}/.test(rest)) {
    const end = rest.indexOf('\r\n\r\n');
    if (end < 0) break;
    const lines = rest.slice(0, end).split('\r\n');
    code = Number(lines[0].split(' ')[1]);
    headers = {};
    for (const line of lines.slice(1)) {
      const i = line.indexOf(':');
      if (i > 0) headers[line.slice(0, i).trim()] = line.slice(i + 1).trim();
    }
    rest = rest.slice(end + 4);
  }
  return { code, html: rest, headers };
}

/** (Re)load src/ when it changes; the practice sheet keeps its rows. */
function current() {
  const changed = Math.max(...SRC_FILES.map((f) => fs.statSync(f).mtimeMs));
  if (!app || changed > loadedAt) {
    app = loadApp({ fake, fetchPage, appUrl: base + '/' }).app;
    loadedAt = changed;
  }
  return app;
}

const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** google.script.run, answered by this server. */
const SHIM = `<script>
window.google = { script: { run: (function () {
  function make(ok, fail) {
    return new Proxy({}, { get: function (_, fn) {
      if (fn === 'withSuccessHandler') return function (f) { return make(f, fail); };
      if (fn === 'withFailureHandler') return function (f) { return make(ok, f); };
      return function () {
        fetch('/run/' + fn, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify([].slice.call(arguments)) })
          .then(function (r) { return r.json(); })
          .then(function (res) { if (res.ok) { if (ok) ok(res.result); } else if (fail) fail(new Error(res.error)); })
          .catch(function (e) { if (fail) fail(e); });
      };
    } });
  }
  return make(null, null);
})() } };
document.addEventListener('DOMContentLoaded', function () {
  var bm = document.getElementById('bm');
  if (bm) bm.textContent = 'Track job (local)';
});
</script>`;

const BANNER = `<div style="background:#fff4d9;color:#6b4a00;font:13px/1.45 system-ui,sans-serif;padding:8px 16px;text-align:center;border-bottom:1px solid #eedca8">
Local preview: rows go to a <a href="/sheet/edit" target="_blank" style="color:inherit;font-weight:600">practice copy of your sheet</a>, not Google Sheets. It resets when the server stops.</div>`;

function appPage(query) {
  const html = current().doGet({ parameter: query }).getContent();
  return html.replace('</head>', SHIM + '\n</head>').replace('<body>', '<body>\n' + BANNER);
}

/** The practice sheet, drawn like a spreadsheet. */
function sheetPage() {
  const t = fake.table;
  const grid = fake.sheet.grid;
  const width = HEADERS.length;
  const rows = Math.max(grid.length, t ? t.endRow : 0) + 4;
  const letters = Array.from({ length: width }, (_, i) => String.fromCharCode(65 + i));
  let body = '';
  for (let r = 0; r < rows; r++) {
    const inTable = t && r >= t.startRow && r < t.endRow;
    const cls = [inTable ? 'in' : '', inTable && r === t.startRow ? 'head' : '', inTable && r === t.endRow - 1 ? 'last' : ''].join(' ').trim();
    body += `<tr id="r${r + 1}" class="${cls}"><th>${r + 1}</th>`;
    for (let c = 0; c < width; c++) {
      const cell = grid[r] && grid[r][c];
      const text = fake.text(r, c);
      body += '<td>' + (cell && cell.link ? `<a href="${esc(cell.link)}" target="_blank" rel="noopener">${esc(text)}</a>` : esc(text)) + '</td>';
    }
    body += '</tr>';
  }
  return `<!doctype html><html><head><meta charset="utf-8"><title>Practice sheet - Job Tracker</title>
<style>
  body { margin: 0; font: 13px/1.4 Arial, sans-serif; color: #202124; background: #fff; }
  header { padding: 12px 16px; border-bottom: 1px solid #e0e0e0; display: flex; gap: 12px; align-items: baseline; flex-wrap: wrap; }
  header b { font-size: 16px; } header span { color: #5f6368; }
  .wrap { overflow: auto; }
  table { border-collapse: collapse; }
  th, td { border: 1px solid #e2e3e3; padding: 5px 8px; white-space: nowrap; max-width: 320px; overflow: hidden; text-overflow: ellipsis; text-align: left; }
  tr > th { background: #f8f9fa; color: #5f6368; font-weight: normal; text-align: center; min-width: 34px; }
  thead th { background: #f8f9fa; color: #5f6368; font-weight: normal; text-align: center; }
  tr.in td { border-left-color: #c7d6f5; border-right-color: #c7d6f5; }
  tr.in td:first-of-type { box-shadow: inset 2px 0 0 #2563eb; }
  tr.in td:last-child { box-shadow: inset -2px 0 0 #2563eb; }
  tr.head td { background: #2563eb; color: #fff; font-weight: bold; }
  tr.in:not(.head):nth-child(odd) td { background: #f2f6fe; }
  tr.last td { border-bottom: 2px solid #2563eb; }
  tr.hit td { background: #fff3c4 !important; }
  a { color: #1155cc; }
</style></head><body>
<header><b>Practice sheet</b><span>Table "${esc(t ? t.name : '')}" &middot; rows 1&ndash;${t ? t.endRow : 0} &middot; in memory only, resets when the dev server stops</span><a href="/">&larr; Job Tracker</a></header>
<div class="wrap"><table><thead><tr><th></th>${letters.map((l) => `<th>${l}</th>`).join('')}</tr></thead><tbody>${body}</tbody></table></div>
<script>
  var m = /range=[A-Z]+(\\d+)/.exec(location.hash);
  var row = m && document.getElementById('r' + m[1]);
  if (row) { row.classList.add('hit'); row.scrollIntoView({ block: 'center' }); }
</script>
</body></html>`;
}

function send(res, code, type, text) {
  res.writeHead(code, { 'Content-Type': type + '; charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(text);
}

function readBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    req.on('data', (chunk) => { data += chunk; if (data.length > 1e6) req.destroy(); });
    req.on('end', () => resolve(data));
    req.on('error', reject);
  });
}

const server = http.createServer(async (req, res) => {
  const url = new URL(req.url, base);
  try {
    if (req.method === 'GET' && url.pathname === '/') return send(res, 200, 'text/html', appPage(Object.fromEntries(url.searchParams)));
    if (req.method === 'GET' && url.pathname === '/sheet/edit') return send(res, 200, 'text/html', sheetPage());
    if (req.method === 'POST' && url.pathname === '/') {
      /* doPost, the browser extension's API: only this server's pages and browser extensions may call it */
      const origin = req.headers.origin;
      if (origin && ![base, base.replace('localhost', '127.0.0.1')].includes(origin) && !/^(chrome|moz)-extension:\/\//.test(origin)) {
        return send(res, 403, 'application/json', JSON.stringify({ error: 'Forbidden' }));
      }
      const contents = await readBody(req);
      const out = current().doPost({ postData: { contents, type: req.headers['content-type'] || '' }, parameter: {} });
      let action = '?';
      try { action = JSON.parse(contents).action; } catch (e) { /* logged as ? */ }
      const reply = JSON.parse(out.getContent());
      console.log(`[${new Date().toLocaleTimeString()}] extension ${action}: ${reply.error ? 'error: ' + reply.error : reply.status || 'ok'}`);
      return send(res, 200, 'application/json', out.getContent());
    }
    if (req.method === 'POST' && url.pathname.startsWith('/run/')) {
      /* only this page may call in: other websites can't send JSON here without a CORS preflight */
      const origin = req.headers.origin;
      const ownOrigins = [base, base.replace('localhost', '127.0.0.1')];
      if (!String(req.headers['content-type'] || '').startsWith('application/json') || (origin && !ownOrigins.includes(origin))) {
        return send(res, 403, 'application/json', JSON.stringify({ ok: false, error: 'Forbidden' }));
      }
      const fn = url.pathname.slice('/run/'.length);
      if (!PUBLIC_FUNCTIONS.has(fn)) return send(res, 404, 'application/json', JSON.stringify({ ok: false, error: 'Script function not found: ' + fn }));
      const args = JSON.parse((await readBody(req)) || '[]');
      let out;
      try {
        const result = current()[fn](...args);
        out = { ok: true, result: result === undefined ? null : result };
      } catch (e) {
        out = { ok: false, error: e.message };
      }
      console.log(`[${new Date().toLocaleTimeString()}] ${fn}: ${out.ok ? (out.result && out.result.status) || 'ok' : 'error: ' + out.error}`);
      return send(res, 200, 'application/json', JSON.stringify(out));
    }
    if (url.pathname === '/favicon.ico') { res.writeHead(204); return res.end(); }
    return send(res, 404, 'text/plain', 'Not found');
  } catch (e) {
    console.error(e);
    return send(res, 500, 'text/plain', String((e && e.stack) || e));
  }
});

/** Listen on `port`, or the next free one. Each attempt's handlers are removed when it ends. */
function listen(port, triesLeft) {
  const onError = (e) => {
    server.off('listening', onListening);
    if (e.code === 'EADDRINUSE' && triesLeft > 0) {
      console.log(`Port ${port} is busy, trying ${port + 1}`);
      listen(port + 1, triesLeft - 1);
    } else {
      throw e;
    }
  };
  const onListening = () => {
    server.off('error', onError);
    base = `http://localhost:${port}`;
    fake = new FakeSheets({ url: base + '/sheet/edit' });
    current();
    console.log(`Job Tracker (local preview): ${base}`);
    console.log(`Practice sheet:              ${base}/sheet/edit`);
    console.log('Rows are kept in memory and reset when you stop this server (Ctrl+C).');
  };
  server.once('error', onError);
  server.once('listening', onListening);
  server.listen(port, '127.0.0.1');
}

listen(FIRST_PORT, 10);
