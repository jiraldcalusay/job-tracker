/**
 * Builds the file to upload to the Chrome Web Store and Microsoft Edge Add-ons:
 * dist/jobsave-<version>.zip, the extension/ folder with manifest.json at its root.
 * Plain Node (zlib), no packages. Run: npm run package
 *
 * Refuses to build when cloud-config.js holds a secret key (only the public "publishable" or
 * "anon" key belongs there), and warns when it's empty (no sign-in in that build).
 */
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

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
if (!/url:\s*'https:\/\/[^']+'/.test(config)) console.warn('Note: extension/cloud-config.js is empty, so this build has no sign-in.');

function list(dir, base = '') {
  return fs.readdirSync(dir, { withFileTypes: true }).flatMap((d) => {
    const rel = base ? base + '/' + d.name : d.name;
    if (SKIP.test(rel)) return [];
    return d.isDirectory() ? list(path.join(dir, d.name), rel) : [rel];
  }).sort();
}

/** A zip file (deflate where it helps), with a fixed date so the same files give the same zip. */
function zip(files) {
  const DATE = (0 << 9) | (1 << 5) | 1; /* 1980-01-01, the earliest a zip can say */
  const parts = [];
  const central = [];
  let offset = 0;
  for (const { name, data } of files) {
    const fileName = Buffer.from(name, 'utf8');
    const packed = zlib.deflateRawSync(data, { level: 9 });
    const deflate = packed.length < data.length;
    const body = deflate ? packed : data;
    const crc = zlib.crc32(data);
    const local = Buffer.alloc(30);
    local.writeUInt32LE(0x04034b50, 0);
    local.writeUInt16LE(20, 4); /* version needed */
    local.writeUInt16LE(0x0800, 6); /* names are UTF-8 */
    local.writeUInt16LE(deflate ? 8 : 0, 8);
    local.writeUInt16LE(0, 10); /* time */
    local.writeUInt16LE(DATE, 12);
    local.writeUInt32LE(crc, 14);
    local.writeUInt32LE(body.length, 18);
    local.writeUInt32LE(data.length, 22);
    local.writeUInt16LE(fileName.length, 26);
    local.writeUInt16LE(0, 28);
    parts.push(local, fileName, body);
    const entry = Buffer.alloc(46);
    entry.writeUInt32LE(0x02014b50, 0);
    entry.writeUInt16LE(20, 4); /* made by */
    entry.writeUInt16LE(20, 6);
    entry.writeUInt16LE(0x0800, 8);
    entry.writeUInt16LE(deflate ? 8 : 0, 10);
    entry.writeUInt16LE(0, 12);
    entry.writeUInt16LE(DATE, 14);
    entry.writeUInt32LE(crc, 16);
    entry.writeUInt32LE(body.length, 20);
    entry.writeUInt32LE(data.length, 24);
    entry.writeUInt16LE(fileName.length, 28);
    entry.writeUInt32LE(offset, 42); /* extra, comment, disk, attributes: 0 */
    central.push(entry, fileName);
    offset += local.length + fileName.length + body.length;
  }
  const dir = Buffer.concat(central);
  const end = Buffer.alloc(22);
  end.writeUInt32LE(0x06054b50, 0);
  end.writeUInt16LE(files.length, 8);
  end.writeUInt16LE(files.length, 10);
  end.writeUInt32LE(dir.length, 12);
  end.writeUInt32LE(offset, 16);
  return Buffer.concat([...parts, dir, end]);
}

const names = list(SRC);
const archive = zip(names.map((name) => ({ name, data: fs.readFileSync(path.join(SRC, name)) })));
fs.mkdirSync(OUT, { recursive: true });
const file = path.join(OUT, 'jobsave-' + manifest.version + '.zip');
fs.writeFileSync(file, archive);
console.log(path.relative(ROOT, file) + ': ' + names.length + ' files, ' + Math.round(archive.length / 1024) + ' kB (version ' + manifest.version + ')');
