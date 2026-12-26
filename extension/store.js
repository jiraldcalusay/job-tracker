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
var JT_LOADED_FILES = ['manifest.json', 'background.js', 'content.js', 'extractor.js', 'job.js', 'store.js', 'remind.js', 'cloud-config.js', 'cloud.js', 'toast.js'];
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

/*
 * Stages: where a job stands, in five steps, each with the statuses that belong to it. The board has
 * a column for each and Stats counts them. The first is a job not applied to yet (Save for later).
 */
var JT_STAGES = [
  { key: 'saved', label: 'To apply', statuses: ['To apply', 'Applying'] },
  { key: 'applied', label: 'Applied', statuses: ['Applied', 'Waiting for response'] },
  { key: 'interview', label: 'Interview', statuses: ['Interview scheduled', 'Interviewed'] },
  { key: 'offer', label: 'Offer', statuses: ['Offer'] },
  { key: 'closed', label: 'Closed', statuses: ['Rejected', 'Withdrawn'] },
];
/* statuses from an imported list, by the words in them; the first that fits */
var JT_STAGE_WORDS = [
  ['closed', /reject|declin|withdr|unsuccessful|not selected|not hired|no offer|no response|no reply|ghost|closed|cancel|expired|failed/],
  ['offer', /offer|hired|accepted/],
  ['interview', /interview|screening|assessment|exam|\btest/],
  ['saved', /to apply|applying|wish|saved?\b|interested|bookmark|draft|later/],
];

/** The stage a status belongs to (its key); a job without a status goes by whether it has a date applied. */
function jtStageOf(job) {
  var s = String(job.status || '').trim().toLowerCase();
  if (!s) return job.dateApplied ? 'applied' : 'saved';
  var usual = JT_STAGES.find(function (stage) {
    return stage.statuses.some(function (x) { return x.toLowerCase() === s; });
  });
  if (usual) return usual.key;
  var like = JT_STAGE_WORDS.find(function (x) { return x[1].test(s); });
  return like ? like[0] : 'applied';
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
  cardMode: 'system', /* the card's look: 'system' (like the computer), 'light' or 'dark' */
  /* Settings > Reminders (remind.js): notifications about interviews and unanswered applications, and
     how many days without a reply count as unanswered */
  remindInterviews: true, remindFollowUps: true, followUpDays: 14 };

/*
 * Showing the card on any site (company career sites an application moves on to) needs access to
 * all sites, which is optional (manifest.json): asked for the first time a card couldn't be drawn
 * without it, or from Settings. JT_SITE_ASK_KEY (chrome.storage.local) remembers that ask:
 * { at, answered: '' (not yet) | 'yes' | 'no' }.
 */
var JT_ALL_SITES = ['*://*/*'];
var JT_SITE_ASK_KEY = 'siteAccessAsk';

/* chrome.storage.session: the address of the page "Report it" was clicked for (the card that found no
   job details), until the Jobsave page puts it in the feedback form (feedback.js) */
var JT_REPORT_KEY = 'reportPage';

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
  var history = jtHistoryOf(fields.history);
  if (history) job.history = history;
  return job;
}

/*
 * Three details a job has only when there is something in them, so jobs saved before need no
 * migration: `description`, the posting's text (saved on Apply since 1.20.0, or pasted in Job
 * details), `writing`, what was written for it (Job details > Cover letter and the rest):
 * { letter, prep, followUp, thankYou: { text, at }, answers: [{ q, a, at }] }, and `history`
 * (below). They are capped so a job stays well under the account's 100 kB a job (supabase/schema.sql).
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

/*
 * `history` (since 1.21.0): when a job's status changed and when its application was followed up,
 * oldest first: [{ status, at } or { followUp: true, at }]. The first status is the one the job was
 * saved with, so a job whose status never changed has none. Job details shows it, and Stats counts
 * with it.
 */
var JT_HISTORY_MAX = 40;
/* a status changed again this soon, or this soon after saving the job, was a slip: only the later one is kept */
var JT_SLIP_MS = 5 * 60000;

/** `history` as it's kept, or null when there's nothing in it. */
function jtHistoryOf(value) {
  var list = (Array.isArray(value) ? value : []).map(function (x) {
    if (!x || isNaN(Date.parse(x.at))) return null;
    var at = new Date(x.at).toISOString();
    if (x.followUp === true) return { followUp: true, at: at };
    return typeof x.status === 'string' ? { status: x.status.trim().slice(0, 100), at: at } : null;
  }).filter(Boolean);
  if (list.length > JT_HISTORY_MAX) list = [list[0]].concat(list.slice(1 - JT_HISTORY_MAX));
  return list.length ? list : null;
}

function jtSameStatus(a, b) {
  return String(a || '').trim().toLowerCase() === String(b || '').trim().toLowerCase();
}

/** Note in a job's history that its status, `from` until now, changed at `at` (ISO time). */
function jtNoteStatus(job, from, at) {
  if (jtSameStatus(from, job.status)) return;
  var list = jtHistoryOf(job.history) || [];
  var statuses = function () { return list.filter(function (x) { return !x.followUp; }); };
  if (!statuses().length) list.unshift({ status: String(from || ''), at: job.createdAt || at }); /* the one it was saved with */
  var last = statuses().pop();
  if (Date.parse(at) - Date.parse(last.at) < JT_SLIP_MS) {
    if (statuses().length === 1) last.status = job.status;
    else list.splice(list.indexOf(last), 1);
    last = statuses().pop();
  }
  if (!jtSameStatus(last.status, job.status)) list.push({ status: job.status, at: at });
  /* back to the status it was saved with, and nothing else happened: no history again */
  if (list.length === 1 && !list[0].followUp) delete job.history;
  else job.history = jtHistoryOf(list);
}

/**
 * What changes with a job's status: the status, and for a job saved for later that is now applied to,
 * the day (`today`) as its date applied, unless it has one. (Rejected, or an interview, comes some time
 * after applying, and withdrawn may be without: those don't say when.)
 */
function jtStatusPatch(job, status, today) {
  var patch = { status: status };
  var sent = !!String(status || '').trim() && jtStageOf({ status: status }) === 'applied';
  if (sent && jtStageOf(job) === 'saved' && !job.dateApplied) patch.dateApplied = today;
  return patch;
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

/*
 * Changing a saved job is reading it, changing it and writing it back whole, so on a page changes take
 * turns: of two at once (boxes in Job details saving as they close) each would undo the other's.
 */
var jtTurn = Promise.resolve();
function jtInTurn(change) {
  var mine = jtTurn.then(change);
  jtTurn = mine.catch(function () {});
  return mine;
}

function jtUpdateJob(id, patch) {
  return jtInTurn(async function () {
    var job = await jtGetJob(id);
    if (!job) throw new Error('That job was deleted.');
    var from = job.status;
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
    jtNoteStatus(job, from, job.updatedAt);
    var entry = {};
    entry[JT_PREFIX + id] = job;
    await chrome.storage.local.set(entry);
    return job;
  });
}

/**
 * Change several jobs at once: `change(job, now)` changes each one, or returns false to leave it as it
 * was. The time goes in `updatedAt`, so an account copy takes the change. Returns the changed ones as
 * they were and as they are: { before, after }.
 */
function jtChangeJobs(ids, change) {
  return jtInTurn(async function () {
    var found = await chrome.storage.local.get(ids.map(function (id) { return JT_PREFIX + id; }));
    var now = new Date().toISOString();
    var entries = {};
    var done = { before: [], after: [] };
    Object.keys(found).forEach(function (k) {
      var was = JSON.parse(JSON.stringify(found[k]));
      if (change(found[k], now) === false) return;
      found[k].updatedAt = now;
      entries[k] = found[k];
      done.before.push(was);
      done.after.push(found[k]);
    });
    if (done.after.length) await chrome.storage.local.set(entries);
    return done;
  });
}

/** Give jobs a status (the selection bar, the board); see jtStatusPatch. Returns those it changed, as they were (for jtPutBack). */
async function jtSetStatus(ids, status, today) {
  return (await jtChangeJobs(ids, function (job, now) {
    if (jtSameStatus(job.status, status)) return false;
    var from = job.status;
    Object.assign(job, jtStatusPatch(job, status, today));
    jtNoteStatus(job, from, now);
  })).before;
}

/** Note that the jobs' applications were followed up just now: the wait for a reply starts again. Returns them as they were. */
async function jtFollowedUp(ids) {
  return (await jtChangeJobs(ids, function (job, now) {
    job.history = jtHistoryOf((jtHistoryOf(job.history) || []).concat({ followUp: true, at: now }));
  })).before;
}

/**
 * Undo a change of status or a follow-up: those details as they were (`before`, whole jobs, or just
 * { id, status, dateApplied, history }), and anything changed since kept.
 */
async function jtPutBack(before) {
  return (await jtChangeJobs(before.map(function (j) { return j.id; }), function (job) {
    var was = before.find(function (j) { return j.id === job.id; });
    job.status = was.status;
    job.dateApplied = was.dateApplied;
    if (was.history) job.history = was.history;
    else delete job.history;
  })).after;
}

/**
 * Can a line of a job's history be taken out: a follow-up, or a status that is neither the one it was
 * saved with nor the one it has now? Stats counts with the history, so a status chosen by mistake and
 * changed only later would count for good.
 */
function jtCanDrop(history, line) {
  if (line.followUp) return true;
  var statuses = history.filter(function (x) { return !x.followUp; });
  return statuses.indexOf(line) > 0 && line !== statuses[statuses.length - 1];
}

/** Take a line out of a job's history (see jtCanDrop). Returns the job as it was, for jtPutBack, or null. */
async function jtDropHistory(id, line) {
  return (await jtChangeJobs([id], function (job) {
    var list = jtHistoryOf(job.history) || [];
    var found = list.find(function (x) { return x.at === line.at && x.followUp === line.followUp && x.status === line.status; });
    if (!found || !jtCanDrop(list, found)) return false;
    var last = null;
    list = list.filter(function (x) {
      if (x === found) return false;
      if (x.followUp) return true;
      /* the same status before and after it: it never changed */
      var same = last !== null && jtSameStatus(x.status, last);
      last = x.status;
      return !same;
    });
    if (list.length === 1 && !list[0].followUp) delete job.history;
    else job.history = list;
  })).before[0] || null;
}

/** Move jobs to another sheet; returns them, moved. */
async function jtMoveJobs(ids, sheet) {
  return (await jtChangeJobs(ids, function (job) { job.sheet = sheet; })).after;
}

/** Mark jobs as favorites, or not: a favorite has `favorite: true`, other jobs have no such field. */
async function jtSetFavorite(ids, on) {
  return (await jtChangeJobs(ids, function (job) {
    if (on) job.favorite = true;
    else delete job.favorite;
  })).after;
}

/**
 * Move jobs to the trash, or back out of it (restore). A job in the trash has `trashedAt`, when it
 * went there; other jobs have no such field, so jobs saved before the trash need no migration.
 * The Jobsave page lists them under the filter's Trash; they're kept until deleted forever.
 */
async function jtSetTrashed(ids, on) {
  return (await jtChangeJobs(ids, function (job, now) {
    if (on) job.trashedAt = now;
    else delete job.trashedAt;
  })).after;
}

/** Delete jobs for good (Delete forever, or undoing an add); returns them so they can be put back (Undo). */
function jtDeleteJobs(ids) {
  return jtInTurn(async function () {
    var keys = ids.map(function (id) { return JT_PREFIX + id; });
    var found = await chrome.storage.local.get(keys);
    await chrome.storage.local.remove(keys);
    return keys.map(function (k) { return found[k]; }).filter(Boolean);
  });
}

/** Put deleted jobs back as they were, but with this as their latest change: the account's note that they were deleted is older then. */
async function jtRestoreJobs(jobs) {
  var entries = {};
  var now = new Date().toISOString();
  jobs.forEach(function (job) { entries[JT_PREFIX + job.id] = Object.assign({}, job, { updatedAt: now }); });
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
