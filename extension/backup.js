/**
 * Jobsave extension: a backup of the whole list as one file, and restoring one (Settings > Your data).
 * CSV and Excel files hold only the table's columns; a backup has the jobs as they are kept: every
 * sheet, their postings, what was written for them, their history, the favorites and the trash. The
 * resume and the settings aren't in it. Restoring only adds what isn't here: no job is changed,
 * replaced or deleted. Used by the Jobsave page only. Uses store.js.
 */

/* raised when an older Jobsave could no longer read the file */
var JT_BACKUP_FORMAT = 1;
var JT_BACKUP_MAX = 20000; /* jobs */

function jtBackup(sheets, jobs, version) {
  return JSON.stringify({
    jobsave: JT_BACKUP_FORMAT,
    version: version,
    at: new Date().toISOString(),
    sheets: sheets.list,
    jobs: jobs.map(function (job) { return Object.assign({}, job, { sheet: jtSheetOf(job, sheets) }); }),
  }, null, 1);
}

/** What a backup file holds, checked: { sheets, jobs }, or { error } to show. */
function jtReadBackup(text) {
  var data = null;
  try {
    data = JSON.parse(text);
  } catch (e) { /* said below */ }
  if (!data || typeof data !== 'object' || !data.jobsave || !Array.isArray(data.jobs)) {
    return { error: 'That isn’t a Jobsave backup. For a CSV file, use Import CSV instead.' };
  }
  if (!(data.jobsave <= JT_BACKUP_FORMAT)) return { error: 'That backup is from a newer version of Jobsave. Update Jobsave, then try again.' };
  if (data.jobs.length > JT_BACKUP_MAX) return { error: 'That backup has too many jobs to restore.' };
  var sheets = jtSheetsFrom({ list: data.sheets });
  return { sheets: sheets.list, jobs: data.jobs.map(function (raw) { return jtBackupJob(raw, sheets); }).filter(Boolean) };
}

/** A job from the file with only what a job has, or null when there's nothing in it. */
function jtBackupJob(raw, sheets) {
  if (!raw || typeof raw !== 'object') return null;
  var time = function (v) { return typeof v === 'string' && !isNaN(Date.parse(v)) ? new Date(v).toISOString() : ''; };
  var job = jtShape(raw);
  if (!JT_FIELDS.some(function (f) { return job[f.key]; })) return null;
  job.id = /^[\w-]{1,64}$/.test(raw.id) ? raw.id : crypto.randomUUID();
  job.createdAt = time(raw.createdAt) || new Date().toISOString();
  job.key = jtKeyOf(job);
  job.sheet = jtSheetOf(raw, sheets);
  if (time(raw.trashedAt)) job.trashedAt = time(raw.trashedAt);
  return job;
}

/**
 * Add the jobs of a backup (jtReadBackup) that aren't here: not one still here under the same id, nor
 * one whose posting its sheet had already, trash included. Two copies of a posting in the file itself
 * both come back. A sheet is found by its id or its name, else added while there's room; else its jobs
 * go into the open one. One write, stamped with the time, so an account takes them too. Returns what
 * was added, { jobs, sheets }, and `noRoom`, the names of sheets there was no room for.
 */
function jtRestoreBackup(backup) {
  return jtInTurn(async function () {
    var sheets = await jtSheets();
    var here = await jtListJobs();
    var now = new Date().toISOString();
    /* an empty list, its sheets never touched (a new browser): the backup's sheets as they were */
    var blank = !here.length && !sheets.updatedAt;
    var list = blank ? backup.sheets.slice() : sheets.list.slice();
    var done = { jobs: [], sheets: [], noRoom: [] };
    var into = {}; /* the file's sheet: the one here */
    backup.sheets.forEach(function (s) {
      var same = list.find(function (x) { return x.id === s.id; }) ||
        list.find(function (x) { return x.name.trim().toLowerCase() === s.name.trim().toLowerCase(); });
      if (same) into[s.id] = same.id;
    });
    /* what each sheet had: compared as jtFindDuplicate does, but thousands at a time */
    var had = {};
    list.forEach(function (s) { had[s.id] = { keys: new Set(), roles: new Set(), keyless: new Set() }; });
    here.forEach(function (job) {
      var at = had[jtSheetOf(job, sheets)];
      var key = jtKeyOf(job);
      var role = jtRoleOf(job);
      if (key) at.keys.add(key);
      if (role) at.roles.add(role);
      if (role && !key) at.keyless.add(role);
    });
    var known = function (job, sheet) {
      var at = had[sheet];
      var key = jtKeyOf(job);
      var role = jtRoleOf(job);
      return !!at && (key ? at.keys.has(key) || at.keyless.has(role) : at.roles.has(role));
    };
    var ids = new Set(here.map(function (j) { return j.id; }));
    var entries = {};
    backup.jobs.forEach(function (job) {
      if (ids.has(job.id)) return;
      if (!(job.sheet in into)) {
        var sheet = backup.sheets.find(function (s) { return s.id === job.sheet; });
        if (list.length < JT_MAX_SHEETS) {
          list.push(sheet);
          done.sheets.push(sheet);
          into[job.sheet] = sheet.id;
        } else {
          done.noRoom.push(sheet.name);
          into[job.sheet] = sheets.active;
        }
      }
      var to = into[job.sheet];
      if (known(job, to)) return;
      ids.add(job.id);
      var added = Object.assign({}, job, { sheet: to, updatedAt: now });
      entries[JT_PREFIX + job.id] = added;
      done.jobs.push(added);
    });
    if (!done.jobs.length) return done;
    if (blank || done.sheets.length) {
      entries[JT_SHEETS_KEY] = jtSheetsFrom({ list: list, active: blank ? list[0].id : sheets.active, updatedAt: now });
    }
    await chrome.storage.local.set(entries);
    return done;
  });
}
