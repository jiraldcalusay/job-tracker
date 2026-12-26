/**
 * Jobsave extension: background service worker.
 *
 * Saves jobs to the Jobsave list (chrome.storage.local, see store.js):
 *   - when you click Apply on a job site (content.js; can be switched off),
 *   - from the right-click menu: Jobsave > Add this job, or Save for later (not applied to yet),
 *   - from the toolbar popup or Alt+Shift+J.
 * Once a day it also reminds you of interviews and of applications without a reply (remind.js).
 */
importScripts('job.js', 'extractor.js', 'store.js', 'remind.js', 'cloud-config.js', 'cloud.js', 'toast.js'); /* normalizeJob_ & co., trackJobBookmarklet_, the job list, what's worth a reminder, saving to an account, the card */

var MENU_CONTEXTS = ['page', 'frame', 'selection', 'link', 'image'];
var APP_PAGE = 'app.html';
/* messages only the extension's own pages may send */
var PAGES_ONLY = { 'add-active-tab': true, 'save-for-later': true, 'test-reminder': true, 'set-auto': true, 'set-sheet': true, status: true,
  'cloud-status': true, 'cloud-sign-in': true, 'cloud-finish-sign-in': true, 'cloud-sign-out': true, 'cloud-sync': true, 'cloud-delete-account': true,
  'test-card': true, 'test-card-button': true, 'cloud-token': true };

chrome.runtime.onInstalled.addListener(function (details) {
  chrome.contextMenus.removeAll(function () {
    chrome.contextMenus.create({ id: 'jt', title: 'Jobsave', contexts: MENU_CONTEXTS });
    chrome.contextMenus.create({ id: 'jt-add', parentId: 'jt', title: 'Add this job', contexts: MENU_CONTEXTS });
    chrome.contextMenus.create({ id: 'jt-later', parentId: 'jt', title: 'Save for later', contexts: MENU_CONTEXTS });
    chrome.contextMenus.create({ id: 'jt-sep', parentId: 'jt', type: 'separator', contexts: MENU_CONTEXTS });
    chrome.contextMenus.create({ id: 'jt-open', parentId: 'jt', title: 'Open Jobsave', contexts: MENU_CONTEXTS });
  });
  jtCloudSchedule();
  jtCloudSync();
  scheduleReminders();
  if (details.reason === 'install' || details.reason === 'update') {
    watchOpenPages();
    afterLoad(details.reason);
  }
});

/** Note which files were loaded (see JT_FILES_KEY), then open the Jobsave page if needed. */
async function afterLoad(reason) {
  await jtMigrate().catch(function () {}); /* the page does it too, before showing the list */
  try {
    var files = {};
    files[JT_FILES_KEY] = await jtFilesFingerprint();
    await chrome.storage.local.set(files);
  } catch (e) { /* the page then offers a reload, which tries again */ }
  if (reason === 'install') return openApp();
  /* "Reload Jobsave" on the page closed it along with the old version: open it again */
  var r = await chrome.storage.local.get(JT_REOPEN_KEY);
  if (!r[JT_REOPEN_KEY]) return;
  await chrome.storage.local.remove(JT_REOPEN_KEY);
  return openApp();
}

/**
 * Job pages already open when the extension is installed or reloaded get the Apply
 * watcher straight away; without this, clicking Apply there would do nothing until a refresh.
 */
function watchOpenPages() {
  var script = chrome.runtime.getManifest().content_scripts[0];
  chrome.tabs.query({ url: script.matches }).then(function (tabs) {
    tabs.forEach(function (tab) {
      chrome.scripting.executeScript({ target: { tabId: tab.id, allFrames: true }, files: script.js }).catch(function () {});
    });
  }).catch(function () {});
}

chrome.contextMenus.onClicked.addListener(function (info, tab) {
  if (info.menuItemId === 'jt-add') addFromTab(tab, 'menu', info.frameId);
  else if (info.menuItemId === 'jt-later') addFromTab(tab, 'menu', info.frameId, true);
  else if (info.menuItemId === 'jt-open') openApp();
});

chrome.commands.onCommand.addListener(function (command, tab) {
  if (command !== 'add-job') return;
  (tab ? Promise.resolve(tab) : activeTab()).then(function (t) { return addFromTab(t, 'shortcut'); });
});

chrome.runtime.onMessage.addListener(function (msg, sender, sendResponse) {
  var type = msg && msg.type;
  var fromPage = String(sender.url || '').indexOf(chrome.runtime.getURL('')) === 0;
  if (PAGES_ONLY[type] && !fromPage) return false;
  var tab = sender.tab;
  var handlers = {
    'apply-clicked': function () { return onApplyClicked(msg.job, tab, sender.frameId, msg.late); },
    'add-anyway': function () { return addAndShow(msg.job, tab, { force: true, normalized: true }); },
    'add-bare': function () { return addAndShow({ url: msg.url }, tab, { bare: true, later: msg.later }); },
    undo: function () { return undo(msg.id, tab, msg.style, msg.back); },
    'open-app': function () { return openApp(msg.focus, null, msg.write); },
    'report-page': function () { return reportPage(msg.url); },
    'add-active-tab': function () { return activeTab().then(function (t) { return addFromTab(t, 'popup'); }); },
    'save-for-later': function () { return activeTab().then(function (t) { return addFromTab(t, 'popup', 0, true); }); },
    'test-reminder': testReminder,
    'set-auto': function () { return chrome.storage.sync.set({ autoOnApply: !!msg.value }).then(status); },
    'set-sheet': function () { return setSheet(msg.id); },
    status: status,
    'cloud-status': jtCloudStatus,
    'cloud-sign-in': function () { return jtCloudSignIn(tab); },
    'cloud-finish-sign-in': function () { return jtCloudFinishSignIn(msg.answer || {}); },
    'cloud-sign-out': jtCloudSignOut,
    'cloud-sync': function () { return jtCloudSync().then(jtCloudStatus); },
    'cloud-delete-account': jtCloudDeleteAccount,
    'cloud-token': cloudToken,
    'test-card': testCard,
    'test-card-button': function () { return {}; }, /* the sample card's buttons */
  };
  if (!handlers[type]) return false;
  /* now, not after saving: the site may be about to open the application in a new tab */
  if (type === 'apply-clicked') followApply(tab, sender);
  Promise.resolve().then(handlers[type]).then(
    function (result) { sendResponse(result || {}); },
    function (e) { sendResponse({ error: e.message }); });
  return true;
});

/* -------------------------------------------------------- saving jobs */

/* a job saved for later has this status, and no date applied, until you apply to it */
var FOR_LATER = 'To apply';

/**
 * Save a job to the list. Returns { status: 'added' | 'applied' | 'duplicate' | 'nojob', job, existing,
 * back, sheet } (`sheet`: the name of the sheet it went into, or is already in). 'applied': the job was
 * saved for later and is applied to now; `back` is what it was, for Undo.
 *   opts.later: save it for later
 *   opts.late: the application was sent (see onApplyClicked)
 *   opts.force: add even if the same posting is already saved
 *   opts.normalized: `raw` is already a cleaned job (e.g. from a duplicate card)
 *   opts.bare: save just the link (when the page couldn't be read)
 */
async function saveJob(raw, opts) {
  opts = opts || {};
  if (!opts.bare && !hasJob(raw)) return { status: 'nojob', job: { link: raw && (raw.url || raw.link) || '' } };
  var s = await jtSettings();
  var today = jtLocalDay();
  var job = opts.normalized ? raw : normalizeJob_(raw, opts.later ? { defaultStatus: FOR_LATER } : { today: today, defaultStatus: s.defaultStatus });
  if (opts.later) job.dateApplied = '';
  /* into the sheet open on the Jobsave page (the popup chooses it too) */
  var sheets = await jtSheets();
  var nameOf = function (id) { return sheets.list.find(function (x) { return x.id === id; }).name; };
  var existing = opts.force ? null : findSaved(await jtListJobs(), job, sheets, opts.late);
  if (existing) {
    /* a blank salary, or posting text, is filled in from the same posting (job ID), not from a look-alike */
    var samePosting = !!jtKeyOf(job) && jtKeyOf(existing) === jtKeyOf(job);
    var filled = {};
    if (samePosting && !existing.salary && job.salary) filled.salary = job.salary;
    if (samePosting && !existing.description && job.description) filled.description = job.description;
    var applied = opts.later ? '' : nowApplied(existing, s.defaultStatus, opts.late);
    if (applied) {
      filled.status = applied;
      /* applied to today, whichever status new jobs get */
      if (!existing.dateApplied && jtStageOf({ status: applied }) !== 'saved') filled.dateApplied = today;
    }
    var was = existing;
    if (Object.keys(filled).length) existing = await jtUpdateJob(existing.id, filled);
    var sheet = nameOf(jtSheetOf(existing, sheets));
    if (applied) return { status: 'applied', job: existing, back: { status: was.status, dateApplied: was.dateApplied, history: was.history }, sheet: sheet };
    return { status: 'duplicate', job: job, existing: existing, salaryUpdated: !!filled.salary, sheet: sheet };
  }
  var saved = await jtAddJob(job, sheets.active);
  return { status: 'added', job: saved, sheet: nameOf(sheets.active) };
}

/** The saved job that a page's job is: a job counts as already saved only in the open sheet, or, with `anywhere`, in any. */
function findSaved(jobs, job, sheets, anywhere) {
  var here = jobs.filter(function (j) { return jtSheetOf(j, sheets) === sheets.active; });
  return jtFindDuplicate(here, job) || (anywhere ? jtFindDuplicate(jobs, job) : null);
}

/**
 * Applying to a job saved for later moves it on: the status it gets, the one new jobs start with
 * (`usual`), or '' when it stays as it is. A job at "Applying" is being applied to already, so only
 * sending the application (`late`) moves that one.
 */
function nowApplied(job, usual, late) {
  if (!job.status || jtStageOf(job) !== 'saved' || (jtSameStatus(job.status, 'Applying') && !late)) return '';
  if (!usual || (late && jtStageOf({ status: usual }) === 'saved')) return 'Applied';
  return jtSameStatus(usual, FOR_LATER) || jtSameStatus(usual, job.status) ? '' : usual;
}

/** `late`: the application was sent (see content.js), not begun: a job already applied to shows nothing. */
async function onApplyClicked(job, tab, frameId, late) {
  var s = await jtSettings();
  if (!s.autoOnApply) return { status: 'off' };
  /* the clicked frame may not show the job: read the page the way the right-click menu does */
  if (!hasDetails(job) && tab && await onSameSite(tab)) job = await readJob(tab, frameId).catch(function () { return null; });
  if (!hasDetails(job)) return { status: 'skipped' };
  if (late) {
    /* already saved, in any sheet; or too little on this page to tell */
    var sent = normalizeJob_(job);
    if (!jtKeyOf(sent) && !jtRoleOf(sent)) return { status: 'skipped' };
    var saved = findSaved(await jtListJobs(), sent, await jtSheets(), true);
    if (saved && !nowApplied(saved, s.defaultStatus, true)) return { status: 'saved-before' };
  }
  return addAndShow(job, tab, { apply: true, late: !!late });
}

/** The tab is still on the job site where Apply was clicked: a site it moved on to isn't read. */
async function onSameSite(tab) {
  var now = await chrome.tabs.get(tab.id).catch(function () { return null; });
  var site = function (url) { return (parseUrl_(url) || {}).host; };
  return !!now && site(now.url) === site(tab.url);
}

async function addFromTab(tab, how, frameId, later) {
  if (!tab) return { error: 'There is no page to read.' };
  var job;
  try {
    job = await readJob(tab, frameId);
  } catch (e) {
    return show(tab, { kind: 'error', text: 'Jobsave can’t read this kind of page.' }, { popup: how === 'popup' });
  }
  return addAndShow(job || { url: tab.url }, tab, { how: how, later: later });
}

/**
 * Save, then show the result on the page. After an Apply click (opts.apply) the card has the
 * style chosen in Settings (full, minimal or hidden); jobs added by hand always get the full card.
 */
async function addAndShow(raw, tab, opts) {
  opts = opts || {};
  var how = { apply: !!opts.apply, style: opts.apply ? (await jtSettings()).cardStyle : 'full', popup: opts.how === 'popup' };
  try {
    var res = await saveJob(raw, opts);
    if (res.status === 'nojob') return show(tab, { kind: 'nojob', link: res.job.link || (tab && tab.url) || '', later: !!opts.later }, how);
    if (res.status === 'duplicate') return show(tab, { kind: 'duplicate', job: res.job, existing: res.existing, salaryUpdated: res.salaryUpdated, sheet: res.sheet }, how);
    if (res.status === 'applied') return show(tab, { kind: 'applied', job: res.job, back: res.back, sheet: res.sheet }, how);
    return show(tab, { kind: 'added', job: res.job, sheet: res.sheet, later: !!opts.later }, how);
  } catch (e) {
    return show(tab, { kind: 'error', text: e.message }, how);
  }
}

/**
 * Settings > Confirmation card > Test: a sample card in the chosen style, for the page to draw
 * itself (extension pages can't be injected into). Its buttons do nothing.
 */
async function testCard() {
  var settings = await jtSettings();
  var style = settings.cardStyle;
  if (style === 'hidden') return { style: style };
  var sample = { id: 'test', title: 'Frontend Developer', company: 'Sample Company', link: '' };
  var sheets = await jtSheets();
  var sheet = sheets.list.find(function (x) { return x.id === sheets.active; }).name;
  var view = present({ kind: 'added', job: sample, sheet: sheet }, style);
  view.id = 'test-' + Date.now();
  view.mode = settings.cardMode;
  view.actions.forEach(function (a) { a.msg = a.msg.type === 'open-app' && !a.msg.write ? { type: 'open-app' } : { type: 'test-card-button' }; });
  return { style: style, view: view, font: await toastFont() };
}

/**
 * Undo from a card: the job it added goes, or a job it marked as applied is as it was (`back`). The
 * answer comes in the same style as that card.
 */
async function undo(id, tab, style, back) {
  var how = { style: style === 'minimal' ? 'minimal' : 'full' };
  if (back) {
    var kept = await jtPutBack([Object.assign({}, back, { id: id })]);
    return show(tab, { kind: 'undone', found: kept.length > 0, was: back.status }, how);
  }
  var gone = await jtDeleteJobs([id]);
  return show(tab, { kind: 'undone', found: gone.length > 0 }, how);
}

/** "Report it" on the card that found no job details: the Jobsave page's feedback form, with the page's address in it. */
async function reportPage(url) {
  var note = {};
  note[JT_REPORT_KEY] = String(url || '').slice(0, 1000);
  await chrome.storage.session.set(note);
  return openApp(null, 'feedback');
}

async function status() {
  var s = await jtSettings();
  var jobs = (await jtListJobs()).filter(function (j) { return !j.trashedAt; }); /* the trash isn't counted */
  var sheets = await jtSheets();
  return { count: jobs.length, autoOnApply: s.autoOnApply, sheets: { list: sheets.list, active: sheets.active } };
}

/**
 * The popup's "Save jobs to": the sheet jobs go into is the one open on the Jobsave page, so
 * choosing one there opens it on the page too (only which one is open changes: nothing to sync).
 */
async function setSheet(id) {
  var sheets = await jtSheets();
  if (!sheets.list.some(function (x) { return x.id === id; })) throw new Error('That sheet was deleted.');
  await jtSaveSheets({ list: sheets.list, active: id });
  return status();
}

/**
 * The signed-in account's access token, fresh, for the Jobsave page to call Jobsave's writing
 * server itself (writing.js): a reply can take a minute, longer than a service worker may wait.
 */
async function cloudToken() {
  try {
    var s = await jtCloudSession();
    return { token: s ? s.access_token : '' };
  } catch (e) {
    return { token: '', error: e.message };
  }
}

/**
 * Open the Jobsave page (or bring it forward) and point out a job, or (`prompt`) ask something
 * there; `write` ('letter') opens the job's details at that kind of text.
 */
async function openApp(focusId, prompt, write) {
  var url = chrome.runtime.getURL(APP_PAGE);
  var open = [];
  try { open = await chrome.runtime.getContexts({ contextTypes: ['TAB'], documentUrls: [url] }); } catch (e) { /* older Chrome */ }
  if (open.length && open[0].tabId >= 0) {
    await chrome.tabs.update(open[0].tabId, { active: true });
    if (open[0].windowId >= 0) await chrome.windows.update(open[0].windowId, { focused: true });
    if (focusId) chrome.runtime.sendMessage({ type: 'focus-job', id: focusId, write: write || '' }).catch(function () {});
    if (prompt) chrome.runtime.sendMessage({ type: prompt }).catch(function () {});
  } else {
    await chrome.tabs.create({ url: url + (focusId ? '?focus=' + encodeURIComponent(focusId) + (write ? '&write=' + encodeURIComponent(write) : '') : '') +
      (prompt ? '#' + prompt : '') });
  }
  return { ok: true };
}

/* ------------------------------------------------------ reading pages */

/** A title, company or job data found on the page itself. */
function hasDetails(job) {
  return !!(job && (job.title || job.company || job.posting));
}

/** Details, or at least a title guessed from the page's heading or tab title. */
function hasJob(job) {
  return hasDetails(job) || !!(job && job.fallback && job.fallback.title);
}

/**
 * Read the job from a tab: the right-clicked frame first, then the main frame,
 * then every frame (Indeed shows the open job inside an iframe). Keeps the fullest
 * result. Throws only if the page can't be read at all (chrome://, the Web Store).
 */
async function readJob(tab, frameId) {
  var targets = [];
  if (frameId) targets.push({ tabId: tab.id, frameIds: [frameId] });
  targets.push({ tabId: tab.id }, { tabId: tab.id, allFrames: true });
  var best = null;
  var bestScore = -1;
  var readAny = false;
  var lastError = null;
  for (var i = 0; i < targets.length && !(best && best.title && best.company); i++) {
    try {
      var results = await chrome.scripting.executeScript({ target: targets[i], world: 'MAIN', func: trackJobBookmarklet_ });
      readAny = true;
      (results || []).forEach(function (r) {
        var j = r && r.result;
        /* a frame you didn't click must show a job itself, not just a heading: other sites'
           frames, such as ads, can be read too */
        if (!hasJob(j) || (r.frameId !== 0 && r.frameId !== frameId && !hasDetails(j))) return;
        var score = (j.title ? 2 : 0) + (j.company ? 2 : 0) + (j.salary ? 1 : 0) + (j.posting ? 1 : 0) + (r.frameId === 0 ? 0.5 : 0);
        if (score > bestScore) { best = j; bestScore = score; }
      });
    } catch (e) {
      lastError = e; /* e.g. a cross-site frame we can't access; try the next way */
    }
  }
  if (!readAny && lastError) throw lastError;
  return best;
}

function activeTab() {
  return chrome.tabs.query({ active: true, lastFocusedWindow: true }).then(function (tabs) { return tabs[0]; });
}

/* -------------------------------------------------------- reminders */

/* looked at every hour, but shown once a day: a computer that slept through the morning is told when it wakes */
function scheduleReminders() {
  chrome.alarms.create(JT_REMIND_ALARM, { delayInMinutes: 1, periodInMinutes: 60 });
}
chrome.runtime.onStartup.addListener(scheduleReminders);
chrome.alarms.onAlarm.addListener(function (alarm) { if (alarm.name === JT_REMIND_ALARM) remind(); });

/** Say what's worth a reminder today (remind.js): a notification for each kind. */
async function remind() {
  var today = jtLocalDay();
  if (new Date().getHours() < JT_REMIND_HOUR) return;
  var last = ((await chrome.storage.local.get(JT_REMIND_KEY))[JT_REMIND_KEY] || {}).day || '';
  if (last === today) return;
  var note = {};
  note[JT_REMIND_KEY] = { day: today };
  await chrome.storage.local.set(note); /* first, so nothing is said twice */
  /* the first time, only what comes up today, not every old application at once */
  if (!last || last > today) last = jtAddDays(today, -1);
  var due = jtRemindersDue(await jtListJobs(), await jtSettings(), last, today);
  var many = function (n, one, more) { return n === 1 ? one : n + ' ' + more; };
  if (due.today.length) reminderNote('today', due.today, many(due.today.length, 'Interview today', 'interviews today'));
  if (due.tomorrow.length) reminderNote('tomorrow', due.tomorrow, many(due.tomorrow.length, 'Interview tomorrow', 'interviews tomorrow'));
  if (due.followUp.length) {
    reminderNote('follow-up', due.followUp, many(due.followUp.length,
      'No reply in ' + jtDaysBetween(jtWaitingSince(due.followUp[0]), today) + ' days', 'applications without a reply yet'));
  }
}

/**
 * A reminder about `jobs`: a job on each line, up to three. Its id says where a click on it leads (onNote):
 * the job when there's just one, else what the Jobsave page lists for that kind.
 */
function reminderNote(kind, jobs, title) {
  var lines = jobs.slice(0, 3).map(function (j) { return [j.title, j.company].filter(Boolean).join(' — ') || j.link || 'A saved job'; });
  if (jobs.length > 3) lines.push('and ' + (jobs.length - 3) + ' more');
  if (kind === 'follow-up') lines.push('Time to follow up?');
  chrome.notifications.create(['jt-remind', kind, jobs.length === 1 ? jobs[0].id : '', Date.now()].join('|'), {
    type: 'basic', iconUrl: 'icons/icon128.png', title: title, message: lines.join('\n'),
    requireInteraction: kind === 'today' || kind === 'tomorrow', /* an interview stays until it's seen */
  });
}

/** Settings > Reminders > Test: a sample one, to see whether the computer shows them. */
async function testReminder() {
  if (await chrome.notifications.getPermissionLevel() !== 'granted') return { blocked: true };
  reminderNote('test', [{ id: '', title: 'Frontend Developer', company: 'Sample Company' }], 'Interview tomorrow');
  return {};
}

/* --------------------------------------------------------- the card */

/**
 * For each outcome: the card's icon, heading, buttons (left to right) and either the job
 * (`preview`) or a sentence (`line`), and with a job, the name of its sheet (`sheet`). The popup
 * and notifications use heading and line.
 * `style` 'minimal' (Settings, for Apply clicks): one line saying what happened, with Undo for a
 * job just added, and no job details or sheet.
 */
function present(d, style) {
  var view = presentFull(d);
  view.style = style === 'minimal' ? 'minimal' : 'full';
  view.actions.forEach(function (a) { if (a.msg.type === 'undo') a.msg.style = view.style; });
  if (view.style === 'minimal') {
    view.preview = null;
    view.sheet = '';
    if (view.tone !== 'err') view.line = '';
    view.actions = view.actions.filter(function (a) { return a.msg.type === 'undo'; });
  }
  return view;
}

/* with writing set up (cloud-config.js), the card offers a cover letter for the job */
function letterAction(id) {
  return typeof JT_CLOUD !== 'undefined' && JT_CLOUD.ai && id ? [{ label: 'Cover letter', msg: { type: 'open-app', focus: id, write: 'letter' } }] : [];
}

function presentFull(d) {
  var j = d.job || {};
  var who = [j.title, j.company].filter(Boolean).join(' — ');
  switch (d.kind) {
    case 'added':
      return { tone: 'ok', icon: 'logo', heading: d.later ? 'Saved for later' : 'Added to Jobsave', preview: preview(j), sheet: d.sheet || '',
        line: who ? who + (j.title && j.company ? '' : ' · fill in the rest in Jobsave') : j.link,
        actions: [{ label: 'Undo', msg: { type: 'undo', id: j.id } }].concat(letterAction(j.id),
          [{ label: 'Open Jobsave', msg: { type: 'open-app', focus: j.id }, primary: true }]) };
    case 'applied':
      return { tone: 'ok', icon: 'logo', heading: 'Marked as applied', preview: preview(j), sheet: d.sheet || '', line: who,
        actions: [{ label: 'Undo', msg: { type: 'undo', id: j.id, back: d.back } }].concat(letterAction(j.id),
          [{ label: 'Open Jobsave', msg: { type: 'open-app', focus: j.id }, primary: true }]) };
    case 'duplicate':
      var e = d.existing || {};
      return { tone: d.salaryUpdated ? 'ok' : 'warn', icon: 'logo',
        heading: d.salaryUpdated ? 'Salary added to saved job' : 'Already in Jobsave', preview: preview(e), sheet: d.sheet || '',
        line: [e.title, e.company].filter(Boolean).join(' — ') + (e.status ? ' (' + e.status + ')' : ''),
        actions: [{ label: 'Add anyway', msg: { type: 'add-anyway', job: j } }].concat(letterAction(e.id),
          [{ label: 'Show it', msg: { type: 'open-app', focus: e.id }, primary: true }]) };
    case 'nojob':
      return { tone: 'warn', icon: 'info', heading: 'No job details on this page', line: 'You can save the link and fill in the details yourself.',
        actions: [{ label: 'Report it', msg: { type: 'report-page', url: d.link } }, { label: 'Open Jobsave', msg: { type: 'open-app' } },
          { label: 'Save the link', msg: { type: 'add-bare', url: d.link, later: d.later }, primary: true }] };
    case 'undone':
      return { tone: 'ok', icon: 'check', heading: d.found === false ? 'Already removed' : d.was ? 'Back to “' + d.was + '”' : 'Removed from Jobsave', line: '', actions: [] };
    default:
      return { tone: 'err', icon: 'alert', heading: 'Jobsave couldn’t save this job', line: d.text || '', actions: [] };
  }
}

/** The job as the card shows it, like a row of the Jobsave table. */
function preview(job) {
  return { title: job.title || '', company: job.company || '', link: job.link || '', hue: jtHueOf(job.company) };
}

/**
 * Show the outcome on the page (or as a notification where pages can't be touched).
 * how.style: 'full', 'minimal' or 'hidden' (only the toolbar badge); how.apply: after an Apply click;
 * how.popup: the popup's Add this job, which says the outcome itself, so no notification as well.
 */
var lastView = {};
async function show(tab, data, how) {
  how = how || {};
  var view = present(data, how.style);
  view.id = Date.now().toString(36) + Math.random().toString(36).slice(2, 6); /* which card a page shows */
  badge(tab, { added: '✓', applied: '✓', duplicate: '=', nojob: '?', undone: '', error: '!' }[data.kind], view.tone === 'ok' ? '#2563eb' : '#b45309');
  var result = Object.assign({ status: data.kind }, data, { heading: view.heading, line: view.line, tone: view.tone });
  if (how.style === 'hidden') return result; /* nothing on the page, and nothing follows to the next one */
  if (tab && tab.id >= 0) lastView[tab.id] = view;
  var shown = false;
  if (tab && tab.id >= 0) {
    try {
      var drawn = await injectToast(tab.id, view);
      shown = true;
      /* on the page Apply led to, which loaded first: following has nothing left to do there */
      var after = following[tab.id];
      if (after && after.applyPage && drawn.page && drawn.page !== after.applyPage) after.done[tab.id] = true;
    } catch (e) { /* chrome:// pages, the Web Store, or a site we have no access to */ }
  }
  if (!shown && !how.popup) sayInstead(view, how.apply).catch(function () {});
  /* the application's new tab gets the same card */
  var follow = tab && following[tab.id];
  if (follow) {
    follow.notified = follow.notified || !shown;
    if (follow.to !== null) {
      lastView[follow.to] = view;
      if (follow.loaded) cardOn(follow, follow.to);
    }
  }
  return result;
}

/**
 * Draw the card; with `once`, not on a page that already shows it. Returns whether it drew, on
 * which page, and whether that was a blank page (a new tab on its way to the application).
 */
async function injectToast(tabId, view, once) {
  var font = await toastFont();
  view = Object.assign({}, view, { mode: (await jtSettings()).cardMode });
  var frames = await chrome.scripting.executeScript({ target: { tabId: tabId }, func: jobTrackerToast, args: [view, font, !!once] });
  var top = (frames && frames[0]) || {};
  return { drew: top.result !== false, page: top.documentId || null, blank: top.result === 'blank' };
}

/** The Geist font as base64, for the card: job sites don't have it. Read once while the worker runs. */
var toastFontData = null;
function toastFont() {
  if (!toastFontData) {
    toastFontData = fetch(chrome.runtime.getURL('fonts/Geist-Variable.woff2'))
      .then(function (res) { return res.arrayBuffer(); })
      .then(function (buffer) {
        var bytes = new Uint8Array(buffer);
        var binary = '';
        for (var i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
        return btoa(binary);
      })
      .catch(function () { return null; }); /* the card then uses the system font */
  }
  return toastFontData;
}

/**
 * The card couldn't be drawn: say it with a notification instead. After an Apply click, the
 * usual reason is a site Jobsave has no access to (access to all sites is optional), so the
 * first time that happens the notification also offers it.
 */
async function sayInstead(view, afterApply) {
  var ask = false;
  if (afterApply && !(await jtHasAllSites())) {
    var asked = (await chrome.storage.local.get(JT_SITE_ASK_KEY))[JT_SITE_ASK_KEY];
    if (!asked) {
      ask = true;
      var note = {};
      note[JT_SITE_ASK_KEY] = { at: new Date().toISOString(), answered: '' };
      await chrome.storage.local.set(note);
    }
  }
  notify(view.heading, view.line, ask);
}

function notify(title, message, askForSites) {
  var options = { type: 'basic', iconUrl: 'icons/icon128.png', title: title, message: message || ' ' };
  if (askForSites) options.buttons = [{ title: 'Show the card on every site' }];
  chrome.notifications.create(askForSites ? 'jt-site-access-' + Date.now() : '', options);
}

/**
 * A click on a notification. The offer of access to all sites: the Jobsave page asks (Chrome grants
 * access from a click on a page). A reminder: its job, or the jobs it is about.
 */
function onNote(id) {
  var part = String(id).split('|');
  var offer = part[0].indexOf('jt-site-access') === 0;
  if (!offer && part[0] !== 'jt-remind') return;
  chrome.notifications.clear(id).catch(function () {});
  if (offer) openApp(null, 'site-access');
  else if (part[2] || part[1] === 'test') openApp(part[2]);
  else openApp(null, part[1] === 'follow-up' ? 'follow-up' : 'coming-up');
}
chrome.notifications.onButtonClicked.addListener(onNote);
chrome.notifications.onClicked.addListener(onNote);

/* After an Apply click, by the clicked tab: where else its card goes */
var following = {};
/* the clicked tab is followed only briefly, so browsing on doesn't keep bringing the card back */
var FOLLOW_TAB_MS = 8000;

/**
 * After an Apply click the site moves on: the same tab loads the application form, or (often) a
 * new tab opens for it. For a while, the card is shown there too once that page has loaded;
 * where extensions can't draw (PDFs, the Web Store, a site whose access you turned off), a
 * notification says it instead. Only once per tab: the application's next steps ("Continue")
 * load pages too, and Chrome reports each step of a one-page form as a load.
 */
function followApply(tab, sender) {
  if (!tab || !(tab.id >= 0)) return;
  delete lastView[tab.id];
  var follow = { from: tab.id, to: null, since: Date.now(), loading: false, leaving: false, slow: false, loaded: false, notified: false, waiting: null, timer: null, done: {},
    /* the page Apply was clicked on (unknown when it was in a frame) */
    applyPage: sender && sender.frameId === 0 ? sender.documentId || null : null };
  following[tab.id] = follow;
  /* asked for in time, but its answer hasn't come: a slow site (Chrome says "loading" only then) */
  setTimeout(function () {
    chrome.tabs.get(follow.from).then(function (t) { follow.slow = !!t.pendingUrl; }, function () { /* closed */ });
  }, FOLLOW_TAB_MS - 300);
  setTimeout(function () { if (following[follow.from] === follow) delete following[follow.from]; }, 30000);
}

chrome.tabs.onCreated.addListener(function (tab) {
  var follow = following[tab.openerTabId];
  /* a tab opened in the background (Ctrl+click) leaves you on the page that has the card */
  if (follow && follow.to === null && tab.active) follow.to = tab.id;
});

chrome.tabs.onUpdated.addListener(function (tabId, change) {
  if (change.status !== 'loading' && change.status !== 'complete') return;
  Object.keys(following).forEach(function (id) {
    var follow = following[id];
    /* a page asked for in time counts however long it takes to come and to load */
    var soon = Date.now() - follow.since < FOLLOW_TAB_MS;
    if (tabId === follow.from) {
      if (change.status === 'loading' && !follow.loading) follow.leaving = soon || follow.slow;
      follow.loading = change.status === 'loading';
      if (!follow.loading) follow.slow = false; /* it's here: the page after it isn't waited for */
    }
    if (tabId !== follow.to && !(tabId === follow.from && (soon || follow.leaving))) return;
    if (tabId === follow.waiting) clearTimeout(follow.timer); /* it's going somewhere: see then */
    if (tabId === follow.to) follow.loaded = change.status === 'complete';
    if (change.status === 'complete' && !follow.done[tabId]) cardOn(follow, tabId, true);
  });
});

/**
 * Show the latest card in `tabId`; if it can't be drawn there, notify once. `once`: on a page
 * that loaded, which may be the one already showing it.
 */
async function cardOn(follow, tabId, once) {
  var view = lastView[tabId] || lastView[follow.from];
  if (!view) return; /* not saved yet: show() brings it */
  lastView[tabId] = view;
  try {
    var drawn = await injectToast(tabId, view, once);
    if (drawn.drew && !drawn.blank) follow.done[tabId] = true;
  } catch (e) {
    /* a page extensions can't draw on, or a blank page on its way somewhere: wait a moment for
       the next page before saying it with a notification */
    clearTimeout(follow.timer);
    follow.waiting = tabId;
    follow.timer = setTimeout(function () {
      if (follow.notified) return;
      follow.notified = true;
      sayInstead(view, true).catch(function () {});
    }, 3000);
  }
}

function badge(tab, text, color) {
  if (!tab || !(tab.id >= 0)) return;
  chrome.action.setBadgeBackgroundColor({ tabId: tab.id, color: color }).catch(function () {});
  chrome.action.setBadgeText({ tabId: tab.id, text: text }).catch(function () {});
  if (text) setTimeout(function () { chrome.action.setBadgeText({ tabId: tab.id, text: '' }).catch(function () {}); }, 6000);
}
