/**
 * Job Tracker extension: the job list.
 *
 * Jobs live in chrome.storage.local, one entry per job ("job:<id>"), so the
 * background (adding from job sites) and the Job Tracker page (editing) never
 * overwrite each other's changes. Uses job.js (jobKey_) for spotting duplicates.
 */
var JT_PREFIX = 'job:';
/* set by "Reload Job Tracker" so the reloaded extension opens the page again */
var JT_REOPEN_KEY = 'reopenTracker';
/* Chrome reads these again only when the extension is reloaded (its pages are read on every visit).
   JT_FILES_KEY holds their fingerprint from the last load, so the page can tell they've changed. */
var JT_LOADED_FILES = ['manifest.json', 'background.js', 'content.js', 'extractor.js', 'job.js', 'store.js'];
var JT_FILES_KEY = 'loadedFiles';

/** A short fingerprint (FNV-1a) of JT_LOADED_FILES as they are on disk now. */
async function jtFilesFingerprint() {
  var texts = await Promise.all(JT_LOADED_FILES.map(function (f) {
    return fetch(chrome.runtime.getURL(f)).then(function (res) { return res.text(); });
  }));
  var all = texts.join('|');
  var hash = 2166136261;
  for (var i = 0; i < all.length; i++) hash = Math.imul(hash ^ all.charCodeAt(i), 16777619);
  return all.length + ':' + (hash >>> 0).toString(16);
}

/** The columns, in the same order and with the same names as the "Job Updates" sheet; Work Setup came later, so it's last. */
var JT_FIELDS = [
  { key: 'company', label: 'Company' },
  { key: 'title', label: 'Job Title' },
  { key: 'source', label: 'Source' },
  { key: 'link', label: 'Job Posting Link', type: 'link' },
  { key: 'salary', label: 'Salary Range' },
  { key: 'dateApplied', label: 'Date Applied', type: 'date' },
  { key: 'status', label: 'Status', type: 'status' },
  { key: 'contactPerson', label: 'Contact Person' },
  { key: 'contactEmail', label: 'Contact Email', type: 'email' },
  { key: 'interviewDate', label: 'Interview Date', type: 'date' },
  { key: 'notes', label: 'Notes', type: 'long' },
  { key: 'workSetup', label: 'Work Setup', type: 'choice', options: ['On-site', 'Remote', 'Hybrid'] },
];

var JT_STATUSES = ['To apply', 'Applying', 'Applied', 'Waiting for response', 'Interview scheduled', 'Interviewed', 'Offer', 'Rejected', 'Withdrawn'];

/** The color of each status, on the Job Tracker page and the card shown on job sites. */
var JT_TONES = { 'to apply': 'gray', applying: 'pink', applied: 'cyan', 'waiting for response': 'amber', 'interview scheduled': 'blue',
  interviewed: 'indigo', offer: 'offer', hired: 'offer', rejected: 'red', withdrawn: 'gray', 'no response': 'gray' };
function jtToneOf(status) {
  return JT_TONES[String(status || '').trim().toLowerCase()] || 'gray';
}

/** The color of a company's initials badge, from its name; never a green, as the theme is blue. */
function jtHueOf(name) {
  var n = 0;
  Array.from(String(name || '')).forEach(function (ch) { n = (n * 31 + ch.charCodeAt(0)) % 3600; });
  var hue = n % 360;
  return hue >= 55 && hue < 195 ? hue + 140 : hue; /* olive to teal become blue to pink */
}

/** Settings (chrome.storage.sync). appUrl etc. are the optional Google Sheets connection. */
var JT_SETTINGS = { autoOnApply: true, defaultStatus: 'Waiting for response', appUrl: '', sheetSync: false, tableName: '', sheetName: '', sheetUrl: '' };

function jtSettings() {
  return chrome.storage.sync.get(JT_SETTINGS);
}

/* raise JT_SETUP_RULES when titles or locations are read better, so blank Work Setups are read again, once */
var JT_SETUP_RULES = 2;
var JT_SETUP_RULES_KEY = 'workSetupRules';

/**
 * Jobs saved before Work Setup was a column get it from what was saved with them: the site's
 * location ("Makati City (Hybrid)") or the title ("Developer (Remote)"). Blank ones are read again
 * after JT_SETUP_RULES is raised; a chosen setup is never changed. Safe to run again.
 */
async function jtMigrate() {
  var all = await chrome.storage.local.get(null);
  var reread = (all[JT_SETUP_RULES_KEY] || 1) < JT_SETUP_RULES;
  var changed = {};
  Object.keys(all).forEach(function (k) {
    var job = all[k];
    if (k.indexOf(JT_PREFIX) !== 0 || !job || job.workSetup) return;
    if (job.workSetup !== undefined && !reread) return;
    var setup = workSetup_(job.location) || titleWorkSetup_(job.title);
    if (job.workSetup === setup) return;
    job.workSetup = setup;
    changed[k] = job;
  });
  if (reread) changed[JT_SETUP_RULES_KEY] = JT_SETUP_RULES;
  if (Object.keys(changed).length) await chrome.storage.local.set(changed);
}

/** All jobs, newest first. */
async function jtListJobs() {
  var all = await chrome.storage.local.get(null);
  return Object.keys(all)
    .filter(function (k) { return k.indexOf(JT_PREFIX) === 0; })
    .map(function (k) { return all[k]; })
    .sort(jtNewestFirst);
}

function jtNewestFirst(a, b) {
  return String(b.createdAt || '').localeCompare(String(a.createdAt || ''));
}

async function jtGetJob(id) {
  var r = await chrome.storage.local.get(JT_PREFIX + id);
  return r[JT_PREFIX + id] || null;
}

/** A job with every column present (as text), plus the extra details we keep. */
function jtShape(fields) {
  fields = fields || {};
  var job = {};
  JT_FIELDS.forEach(function (f) { job[f.key] = String(fields[f.key] == null ? '' : fields[f.key]).trim(); });
  job.location = String(fields.location || '').trim();
  job.workType = String(fields.workType || '').trim();
  return job;
}

function jtKeyOf(job) {
  return job.link ? jobKey_(job.link) : '';
}

/** Add jobs. `createdAt` is spaced by a millisecond so a batch keeps its order. */
async function jtAddJobs(list) {
  var now = Date.now();
  var entries = {};
  var added = list.map(function (fields, i) {
    var job = jtShape(fields);
    job.id = crypto.randomUUID();
    job.createdAt = job.updatedAt = new Date(now - i).toISOString();
    job.key = jtKeyOf(job);
    entries[JT_PREFIX + job.id] = job;
    return job;
  });
  await chrome.storage.local.set(entries);
  return added;
}

async function jtAddJob(fields) {
  return (await jtAddJobs([fields]))[0];
}

async function jtUpdateJob(id, patch) {
  var job = await jtGetJob(id);
  if (!job) throw new Error('That job was deleted.');
  Object.keys(patch).forEach(function (k) { job[k] = String(patch[k] == null ? '' : patch[k]).trim(); });
  job.key = jtKeyOf(job);
  job.updatedAt = new Date().toISOString();
  var entry = {};
  entry[JT_PREFIX + id] = job;
  await chrome.storage.local.set(entry);
  return job;
}

/** Delete jobs; returns them so they can be put back (Undo). */
async function jtDeleteJobs(ids) {
  var keys = ids.map(function (id) { return JT_PREFIX + id; });
  var found = await chrome.storage.local.get(keys);
  await chrome.storage.local.remove(keys);
  return keys.map(function (k) { return found[k]; }).filter(Boolean);
}

async function jtRestoreJobs(jobs) {
  var entries = {};
  jobs.forEach(function (job) { entries[JT_PREFIX + job.id] = job; });
  await chrome.storage.local.set(entries);
}

/** The saved job with the same posting (matched by job ID, so different links to one job match). */
function jtFindDuplicate(jobs, link) {
  var key = link ? jobKey_(link) : '';
  if (!key) return null;
  for (var i = 0; i < jobs.length; i++) if (jobs[i].key === key) return jobs[i];
  return null;
}
