/**
 * Jobsave extension: the job list.
 *
 * Jobs live in chrome.storage.local, one entry per job ("job:<id>"), so the
 * background (adding from job sites) and the Jobsave page (editing) never
 * overwrite each other's changes. Uses job.js (jobKey_) for spotting duplicates.
 */
var JT_PREFIX = 'job:';
/* set by "Reload Jobsave" so the reloaded extension opens the page again */
var JT_REOPEN_KEY = 'reopenTracker';
/* Chrome reads these again only when the extension is reloaded (its pages are read on every visit).
   JT_FILES_KEY holds their fingerprint from the last load, so the page can tell they've changed. */
var JT_LOADED_FILES = ['manifest.json', 'background.js', 'content.js', 'extractor.js', 'job.js', 'store.js', 'cloud-config.js', 'cloud.js', 'toast.js'];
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

/** The color of each status, on the Jobsave page and the card shown on job sites. */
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

/** Settings (chrome.storage.sync). */
var JT_SETTINGS = { autoOnApply: true, defaultStatus: 'Waiting for response',
  theme: 'system', /* Settings > Theme: see theme.js */
  cardStyle: 'full', /* the card after Apply: 'full' (title and company), 'minimal' (one line) or 'hidden' */
  cardMode: 'system' /* the card's look: 'system' (like the computer), 'light' or 'dark' */ };

/*
 * Showing the card on any site (company career sites an application moves on to) needs access to
 * all sites, which is optional (manifest.json): asked for the first time a card couldn't be drawn
 * without it, or from Settings. JT_SITE_ASK_KEY (chrome.storage.local) remembers that ask:
 * { at, answered: '' (not yet) | 'yes' | 'no' }.
 */
var JT_ALL_SITES = ['*://*/*'];
var JT_SITE_ASK_KEY = 'siteAccessAsk';

function jtHasAllSites() {
  return chrome.permissions.contains({ origins: JT_ALL_SITES }).catch(function () { return false; });
}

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
  if (fields.favorite === true) job.favorite = true; /* from Import CSV */
  var description = jtDescriptionOf(fields.description);
  if (description) job.description = description;
  var writing = jtWritingOf(fields.writing);
  if (writing) job.writing = writing;
  return job;
}

/*
 * Two details a job has only when there is something in them, so jobs saved before need no
 * migration: `description`, the posting's text (saved on Apply since 1.20.0, or pasted in Job
 * details), and `writing`, what was written for it (Job details > Cover letter and the rest):
 * { letter, prep, followUp, thankYou: { text, at }, answers: [{ q, a, at }] }. Both are capped so
 * a job stays well under the account's 100 kB a job (supabase/schema.sql).
 */
var JT_DESCRIPTION_MAX = 12000;
var JT_WRITING = {
  letter: { label: 'Cover letter', max: 6000 },
  prep: { label: 'Interview prep', max: 12000 },
  followUp: { label: 'Follow-up email', max: 4000 },
  thankYou: { label: 'Thank-you email', max: 4000 },
};
var JT_ANSWERS_MAX = 8;

function jtDescriptionOf(value) {
  return String(value == null ? '' : value).trim().slice(0, JT_DESCRIPTION_MAX);
}

/** `writing` as it's kept, or null when there's nothing in it. */
function jtWritingOf(value) {
  if (!value || typeof value !== 'object') return null;
  var out = {};
  var at = function (x) { return typeof x === 'string' ? x.slice(0, 40) : ''; };
  Object.keys(JT_WRITING).forEach(function (kind) {
    var item = value[kind];
    var text = item && String(item.text == null ? '' : item.text).trim().slice(0, JT_WRITING[kind].max);
    if (text) out[kind] = { text: text, at: at(item.at) };
  });
  var answers = (Array.isArray(value.answers) ? value.answers : []).map(function (x) {
    return x && { q: String(x.q == null ? '' : x.q).trim().slice(0, 300), a: String(x.a == null ? '' : x.a).trim().slice(0, 2500), at: at(x.at) };
  }).filter(function (x) { return x && x.a; }).slice(0, JT_ANSWERS_MAX);
  if (answers.length) out.answers = answers;
  return Object.keys(out).length ? out : null;
}

/**
 * What identifies a job's posting (jobKey_), from its link. Saved jobs are compared by this too, not
 * by the `key` stored with them, so jobs saved before a site's links were understood still match.
 */
var jtKeys = new Map(); /* link: key, as whole lists are compared */
function jtKeyOf(job) {
  if (!job.link) return '';
  if (!jtKeys.has(job.link)) {
    if (jtKeys.size > 5000) jtKeys.clear();
    jtKeys.set(job.link, jobKey_(job.link));
  }
  return jtKeys.get(job.link);
}

/**
 * New jobs for a sheet, from their fields: the jobs, and their entries to store. `createdAt` is
 * spaced by a millisecond so a batch keeps its order.
 */
function jtNewJobs(list, sheet) {
  var now = Date.now();
  var entries = {};
  var jobs = list.map(function (fields, i) {
    var job = jtShape(fields);
    job.id = crypto.randomUUID();
    job.createdAt = job.updatedAt = new Date(now - i).toISOString();
    job.key = jtKeyOf(job);
    job.sheet = sheet;
    entries[JT_PREFIX + job.id] = job;
    return job;
  });
  return { jobs: jobs, entries: entries };
}

/** Add jobs to a sheet (by default the one open on the Jobsave page). */
async function jtAddJobs(list, sheet) {
  if (!sheet) sheet = (await jtSheets()).active;
  var made = jtNewJobs(list, sheet);
  await chrome.storage.local.set(made.entries);
  return made.jobs;
}

async function jtAddJob(fields, sheet) {
  return (await jtAddJobs([fields], sheet))[0];
}

/*
 * Sheets: up to JT_MAX_SHEETS separate lists of jobs, chosen at the bottom left of the Jobsave page.
 * JT_SHEETS_KEY (chrome.storage.local) holds { list: [{ id, name }], active: id, updatedAt }. The
 * active sheet is the one open on the page, and jobs saved from job sites go into it. A job's
 * `sheet` is its sheet's id; one without (saved before sheets), or whose sheet is gone, is in the
 * first sheet, so older jobs need no migration. `updatedAt` is when the list last changed (added,
 * renamed, deleted; not another sheet opened): signed in, the newer list wins (cloud.js), so the
 * account's other computers show the same sheets, while each keeps its own open one.
 */
var JT_SHEETS_KEY = 'sheets';
var JT_MAX_SHEETS = 3;

/** The stored sheets, checked: never none, never more than the most, and an active one that exists. */
function jtSheetsFrom(value) {
  var list = value && Array.isArray(value.list) ? value.list.filter(function (s) {
    return s && typeof s.id === 'string' && s.id && typeof s.name === 'string';
  }).slice(0, JT_MAX_SHEETS).map(function (s) { return { id: s.id, name: s.name }; }) : [];
  if (!list.length) list = [{ id: 'main', name: 'Sheet 1' }];
  var want = value && value.active;
  return {
    list: list,
    active: list.some(function (s) { return s.id === want; }) ? want : list[0].id,
    updatedAt: value && typeof value.updatedAt === 'string' ? value.updatedAt : '',
  };
}

/** A list of sheets as text (ids and names, in order), to tell whether two lists are the same. */
function jtSheetsText(list) {
  return JSON.stringify(list.map(function (s) { return [s.id, s.name]; }));
}

async function jtSheets() {
  return jtSheetsFrom((await chrome.storage.local.get(JT_SHEETS_KEY))[JT_SHEETS_KEY]);
}

/**
 * Keep the sheets. A change to the list gets the time; only opening another sheet keeps the time
 * it had. `updatedAt`: the time of a list that came from the account.
 */
async function jtSaveSheets(sheets, updatedAt) {
  var next = jtSheetsFrom(sheets);
  if (updatedAt) next.updatedAt = updatedAt;
  else {
    var before = await jtSheets();
    next.updatedAt = jtSheetsText(before.list) === jtSheetsText(next.list) ? before.updatedAt : new Date().toISOString();
  }
  var entry = {};
  entry[JT_SHEETS_KEY] = next;
  await chrome.storage.local.set(entry);
}

/** The id of the sheet a job is in. */
function jtSheetOf(job, sheets) {
  var id = job && job.sheet;
  return sheets.list.some(function (s) { return s.id === id; }) ? id : sheets.list[0].id;
}

/**
 * Delete a sheet (never the last one) and its jobs, those in its trash too, for good; the Jobsave
 * page asks first. If it was open, `to` opens instead. Returns { sheet, jobs } (the jobs deleted),
 * or null when there was nothing to delete.
 */
async function jtDeleteSheet(id, to) {
  var sheets = await jtSheets();
  var sheet = sheets.list.find(function (s) { return s.id === id; });
  var rest = sheets.list.filter(function (s) { return s.id !== id; });
  if (!sheet || !rest.length) return null;
  if (!rest.some(function (s) { return s.id === to; })) to = rest[0].id;
  var jobs = (await jtListJobs()).filter(function (j) { return jtSheetOf(j, sheets) === id; });
  /* in this order, so the page never shows them in another sheet: another sheet opens, the jobs
     go, then the sheet */
  if (sheets.active === id) await jtSaveSheets({ list: sheets.list, active: to });
  if (jobs.length) await chrome.storage.local.remove(jobs.map(function (j) { return JT_PREFIX + j.id; }));
  var now = await jtSheets();
  await jtSaveSheets({ list: now.list.filter(function (s) { return s.id !== id; }), active: now.active === id ? to : now.active });
  return { sheet: sheet, jobs: jobs };
}

/**
 * Duplicate a sheet: a new sheet called `name` right after it, with a copy of each of its jobs (not
 * those in its trash), and opened. One write, so the Jobsave page never shows the new sheet empty,
 * or its jobs in another sheet. Returns { sheet, jobs } (the new sheet and the copies), or null
 * when there's no room for another sheet.
 */
async function jtCopySheet(id, name) {
  var sheets = await jtSheets();
  var at = sheets.list.findIndex(function (s) { return s.id === id; });
  if (at < 0 || sheets.list.length >= JT_MAX_SHEETS) return null;
  var sheet = { id: crypto.randomUUID(), name: name };
  var list = sheets.list.slice();
  list.splice(at + 1, 0, sheet);
  var jobs = (await jtListJobs()).filter(function (j) { return !j.trashedAt && jtSheetOf(j, sheets) === id; });
  var made = jtNewJobs(jobs, sheet.id);
  made.entries[JT_SHEETS_KEY] = jtSheetsFrom({ list: list, active: sheet.id, updatedAt: new Date().toISOString() });
  await chrome.storage.local.set(made.entries);
  return { sheet: sheet, jobs: made.jobs };
}

/** Move jobs to another sheet; returns them, moved. */
async function jtMoveJobs(ids, sheet) {
  var found = await chrome.storage.local.get(ids.map(function (id) { return JT_PREFIX + id; }));
  var now = new Date().toISOString();
  Object.keys(found).forEach(function (k) {
    found[k].sheet = sheet;
    found[k].updatedAt = now; /* so an account copy takes the change */
  });
  if (Object.keys(found).length) await chrome.storage.local.set(found);
  return Object.keys(found).map(function (k) { return found[k]; });
}

async function jtUpdateJob(id, patch) {
  var job = await jtGetJob(id);
  if (!job) throw new Error('That job was deleted.');
  Object.keys(patch).forEach(function (k) {
    /* the details a job has only when there's something in them (see jtShape) */
    var v = k === 'writing' ? jtWritingOf(patch[k]) : k === 'description' ? jtDescriptionOf(patch[k]) : null;
    if (k === 'writing' || k === 'description') {
      if (v) job[k] = v;
      else delete job[k];
      return;
    }
    job[k] = String(patch[k] == null ? '' : patch[k]).trim();
  });
  job.key = jtKeyOf(job);
  job.updatedAt = new Date().toISOString();
  var entry = {};
  entry[JT_PREFIX + id] = job;
  await chrome.storage.local.set(entry);
  return job;
}

/** Mark jobs as favorites, or not: a favorite has `favorite: true`, other jobs have no such field. */
async function jtSetFavorite(ids, on) {
  var found = await chrome.storage.local.get(ids.map(function (id) { return JT_PREFIX + id; }));
  var now = new Date().toISOString();
  Object.keys(found).forEach(function (k) {
    if (on) found[k].favorite = true;
    else delete found[k].favorite;
    found[k].updatedAt = now;
  });
  if (Object.keys(found).length) await chrome.storage.local.set(found);
}

/**
 * Move jobs to the trash, or back out of it (restore). A job in the trash has `trashedAt`, when it
 * went there; other jobs have no such field, so jobs saved before the trash need no migration.
 * The Jobsave page lists them under the filter's Trash; they're kept until deleted forever.
 */
async function jtSetTrashed(ids, on) {
  var found = await chrome.storage.local.get(ids.map(function (id) { return JT_PREFIX + id; }));
  var now = new Date().toISOString();
  Object.keys(found).forEach(function (k) {
    if (on) found[k].trashedAt = now;
    else delete found[k].trashedAt;
    found[k].updatedAt = now; /* so an account copy takes the change */
  });
  if (Object.keys(found).length) await chrome.storage.local.set(found);
  return Object.keys(found).map(function (k) { return found[k]; });
}

/** Delete jobs for good (Delete forever, or undoing an add); returns them so they can be put back (Undo). */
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

/**
 * The saved job with the same posting: matched by job ID, so different links to one job match.
 * Jobs in the trash don't count: applying again saves the job anew.
 */
function jtFindDuplicate(jobs, job) {
  jobs = jobs.filter(function (j) { return !j.trashedAt; });
  var key = jtKeyOf(job);
  var i;
  if (key) for (i = 0; i < jobs.length; i++) if (jtKeyOf(jobs[i]) === key) return jobs[i];
  /* without a job ID on one side (a link to Indeed's home page, or no link at all), the same title
     at the same company is the same job */
  var role = jtRoleOf(job);
  if (role) for (i = 0; i < jobs.length; i++) if ((!key || !jtKeyOf(jobs[i])) && jtRoleOf(jobs[i]) === role) return jobs[i];
  return null;
}

/** Title and company, as letters and digits: "" unless it has both. */
function jtRoleOf(job) {
  var title = normKey_(job.title);
  var company = normKey_(job.company);
  return title && company ? title + '|' + company : '';
}
