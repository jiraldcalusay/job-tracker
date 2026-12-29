/**
 * Builds the file to upload to the Chrome Web Store and Microsoft Edge Add-ons:
 * dist/jobsave-<version>.zip, the extension/ folder with manifest.json at its root.
 * Plain Node, no packages. Run: npm run package
 *
 * Refuses to build when cloud-config.js holds a secret key (only the public "publishable" or
 * "anon" key belongs there), and warns when it's empty (no sign-in in that build).
 *
 * Writing with AI (cloud-config.js `ai`) ships as it's set, unless the writing server isn't
 * deployed: then it refuses, since every cover letter would fail. `npm run package -- --no-ai`
 * builds with writing off in the zip alone; extension/ keeps its own setting.
 *
 * The Feedback form ships either way: without its server (supabase/feedback.sql) it offers an email
 * instead, so that is only a note here.
 *
 * The pages links.js leads to (the website, the tip page, the privacy policy) have to be online: one
 * that answers 404 would be a dead button for everyone until the next version, so it refuses then too.
 */
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { zip } from './zip.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const SRC = path.join(ROOT, 'extension');
const OUT = path.join(ROOT, 'dist');
const SKIP = /(^|\/)(\.|Thumbs\.db$|desktop\.ini$)/i; /* hidden and system files */

const manifest = JSON.parse(fs.readFileSync(path.join(SRC, 'manifest.json'), 'utf8'));

/* the account settings ship to everyone: make sure no secret is among them */
const config = fs.readFileSync(path.join(SRC, 'cloud-config.js'), 'utf8');
const role = (jwt) => {
  try { return JSON.parse(Buffer.from(jwt.split('.')[1], 'base64url').toString()).role; } catch (e) { return ''; }
};
const jwts = config.match(/eyJ[\w-]+\.[\w-]+\.[\w-]+/g) || [];
if (/sb_secret_/.test(config) || jwts.some((t) => role(t) === 'service_role')) {
  console.error('extension/cloud-config.js holds a secret key. Use the publishable (or anon) key; never ship a secret one.');
  process.exit(1);
}
const url = (/url:\s*'(https:\/\/[^']+)'/.exec(config) || [])[1] || '';
if (!url) console.warn('Note: extension/cloud-config.js is empty, so this build has no sign-in.');

/* writing with AI: off in the zip with --no-ai, else only with its server there */
const AI_ON = /(\bai:\s*)true\b/;
const shipped = process.argv.includes('--no-ai') ? config.replace(AI_ON, '$1false') : config;
const writing = Boolean(url) && AI_ON.test(shipped);
let refused = false;
if (writing) {
  let found = null;
  try {
    found = (await fetch(url + '/functions/v1/jobsave-ai', { signal: AbortSignal.timeout(10000) })).status !== 404;
  } catch (e) {
    console.warn("Note: couldn't check the writing server (" + e.message + '). This build has writing on.');
  }
  if (found === false) {
    console.error('Writing is on (ai: true in extension/cloud-config.js), but the writing server isn\'t deployed:\n' +
      'jobsave-ai answers 404. Deploy it first (README, "Writing with AI"), or build with writing off:\n' +
      '  npm run package -- --no-ai');
    /* not process.exit(): on Windows it trips over fetch's handles still closing */
    process.exitCode = 1;
    refused = true;
  }
}

/* feedback: a "check" keeps and sends nothing, it only says whether the form's server is ready */
if (url && !refused) {
  const key = (/anonKey:\s*'([^']+)'/.exec(config) || [])[1] || '';
  try {
    const res = await fetch(url + '/rest/v1/rpc/send_feedback', {
      method: 'POST',
      headers: { apikey: key, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_kind: 'check', p_message: '' }),
      signal: AbortSignal.timeout(10000),
    });
    const ready = res.ok && (await res.json()).ok === true;
    if (!ready) console.warn('Note: feedback by email isn\'t set up yet (README, "Feedback by email"). Until it is, the Feedback form offers to write an email instead.');
  } catch (e) {
    console.warn("Note: couldn't check whether feedback by email is set up (" + e.message + ').');
  }
}

const links = fs.readFileSync(path.join(SRC, 'links.js'), 'utf8');
for (const [, name, address] of refused ? [] : links.matchAll(/^ *(\w+): *'(https:[^']+)'/gm)) {
  try {
    const { status } = await fetch(address, { method: 'HEAD', signal: AbortSignal.timeout(10000) });
    if (status !== 404) continue;
    console.error('extension/links.js: ' + name + ' leads to ' + address + ', and there\'s no such page (404).\n' +
      'Put it online first (push docs/), or leave that address blank.');
    process.exitCode = 1;
    refused = true;
  } catch (e) {
    console.warn("Note: couldn't check " + address + ' (' + e.message + ').');
  }
}

function list(dir, base = '') {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const rel = base ? base + '/' + d.name : d.name;
    if (SKIP.test(rel)) return [];
    return d.isDirectory() ? list(path.join(dir, d.name), rel) : [rel];
  }).sort();
}

if (!refused) {
  const names = list(SRC);
  const archive = zip(names.map((name) => ({
    name,
    data: name === 'cloud-config.js' ? Buffer.from(shipped, 'utf8') : fs.readFileSync(path.join(SRC, name)),
  })));
  fs.mkdirSync(OUT, { recursive: true });
  const file = path.join(OUT, 'jobsave-' + manifest.version + '.zip');
  fs.writeFileSync(file, archive);
  console.log(path.relative(ROOT, file) + ': ' + names.length + ' files, ' + Math.round(archive.length / 1024) + ' kB (version ' +
    manifest.version + ', writing ' + (writing ? 'on' : 'off') + ')');
}
