/**
 * Job Tracker extension: background service worker.
 *
 * Saves jobs to the Job Tracker list (chrome.storage.local, see store.js):
 *   - when you click Apply on a job site (content.js; can be switched off),
 *   - from the right-click menu: Job Tracker > Add this job,
 *   - from the toolbar popup or Alt+Shift+J.
 * Optionally, new jobs also go to a Google Sheet through the Apps Script web app.
 */
importScripts('job.js', 'extractor.js', 'store.js'); /* normalizeJob_ & co., trackJobBookmarklet_, the job list */

var MENU_CONTEXTS = ['page', 'frame', 'selection', 'link', 'image'];
var APP_PAGE = 'app.html';
/* messages only the extension's own pages may send */
var PAGES_ONLY = { 'add-active-tab': true, 'undo-last': true, 'set-auto': true, status: true,
  'sheet-connect': true, 'sheet-disconnect': true, 'sheet-send': true, 'sheet-auto': true };

chrome.runtime.onInstalled.addListener(function (details) {
  chrome.contextMenus.removeAll(function () {
    chrome.contextMenus.create({ id: 'jt', title: 'Job Tracker', contexts: MENU_CONTEXTS });
    chrome.contextMenus.create({ id: 'jt-add', parentId: 'jt', title: 'Add this job', contexts: MENU_CONTEXTS });
    chrome.contextMenus.create({ id: 'jt-sep', parentId: 'jt', type: 'separator', contexts: MENU_CONTEXTS });
    chrome.contextMenus.create({ id: 'jt-open', parentId: 'jt', title: 'Open Job Tracker', contexts: MENU_CONTEXTS });
  });
  if (details.reason === 'install' || details.reason === 'update') {
    watchOpenPages();
    afterLoad(details.reason);
  }
});

/** Note which files were loaded (see JT_FILES_KEY), then open the Job Tracker page if needed. */
async function afterLoad(reason) {
  await jtMigrate().catch(function () {}); /* the page does it too, before showing the list */
  try {
    var files = {};
    files[JT_FILES_KEY] = await jtFilesFingerprint();
    await chrome.storage.local.set(files);
  } catch (e) { /* the page then offers a reload, which tries again */ }
  if (reason === 'install') return openApp();
  /* "Reload Job Tracker" on the page closed it along with the old version: open it again */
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
    'apply-clicked': function () { return onApplyClicked(msg.job, tab, sender.frameId); },
    'add-anyway': function () { return addAndShow(msg.job, tab, { force: true, normalized: true }); },
    'add-bare': function () { return addAndShow({ url: msg.url }, tab, { bare: true }); },
    undo: function () { return undo(msg.id, tab); },
    'open-app': function () { return openApp(msg.focus); },
    'add-active-tab': function () { return activeTab().then(function (t) { return addFromTab(t, 'popup'); }); },
    'undo-last': undoLast,
    'set-auto': function () { return chrome.storage.sync.set({ autoOnApply: !!msg.value }).then(status); },
    status: status,
    'sheet-connect': function () { return sheetConnect(msg.appUrl); },
    'sheet-disconnect': function () { return chrome.storage.sync.set({ appUrl: '', sheetSync: false, tableName: '', sheetName: '', sheetUrl: '' }).then(status); },
    'sheet-auto': function () { return chrome.storage.sync.set({ sheetSync: !!msg.value }).then(status); },
    'sheet-send': function () { return sheetSend(msg.ids); },
  };
  if (!handlers[type]) return false;
  /* now, not after saving: the site may be about to open the application in a new tab */
  if (type === 'apply-clicked') followApply(tab);
  Promise.resolve().then(handlers[type]).then(
    function (result) { sendResponse(result || {}); },
    function (e) { sendResponse({ error: e.message }); });
  return true;
});

/* -------------------------------------------------------- saving jobs */

/**
 * Save a job to the list. Returns { status: 'added' | 'duplicate' | 'nojob', job, existing }.
 *   opts.force: add even if the same posting is already saved
 *   opts.normalized: `raw` is already a cleaned job (e.g. from a duplicate card)
 *   opts.bare: save just the link (when the page couldn't be read)
 */
async function saveJob(raw, opts) {
  opts = opts || {};
  if (!opts.bare && !hasJob(raw)) return { status: 'nojob', job: { link: raw && (raw.url || raw.link) || '' } };
  var s = await jtSettings();
  var job = opts.normalized ? raw : normalizeJob_(raw, { today: localToday(), defaultStatus: s.defaultStatus });
  if (!opts.force) {
    var existing = jtFindDuplicate(await jtListJobs(), job.link);
    if (existing) {
      var salaryUpdated = !existing.salary && !!job.salary;
      if (salaryUpdated) existing = await jtUpdateJob(existing.id, { salary: job.salary });
      return { status: 'duplicate', job: job, existing: existing, salaryUpdated: salaryUpdated };
    }
  }
  var saved = await jtAddJob(job);
  await chrome.storage.session.set({ last: { id: saved.id, title: saved.title, company: saved.company } });
  if (s.sheetSync && s.appUrl) {
    /* optional Google Sheet: in the background, so saving stays instant */
    sendToSheet([saved]).then(null, function (e) { notify('Saved in Job Tracker, but not in Google Sheets', e.message); });
  }
  return { status: 'added', job: saved };
}

async function onApplyClicked(job, tab, frameId) {
  var s = await jtSettings();
  if (!s.autoOnApply) return { status: 'off' };
  /* the clicked frame may not show the job: read the page the way the right-click menu does */
  if (!hasDetails(job) && tab && await onSameSite(tab)) job = await readJob(tab, frameId).catch(function () { return null; });
  if (!hasDetails(job)) return { status: 'skipped' };
  return addAndShow(job, tab);
}

/** The tab is still on the job site where Apply was clicked: a site it moved on to isn't read. */
async function onSameSite(tab) {
  var now = await chrome.tabs.get(tab.id).catch(function () { return null; });
  var site = function (url) { return (parseUrl_(url) || {}).host; };
  return !!now && site(now.url) === site(tab.url);
}

async function addFromTab(tab, how, frameId) {
  if (!tab) return { error: 'There is no page to read.' };
  var job;
  try {
    job = await readJob(tab, frameId);
  } catch (e) {
    return show(tab, { kind: 'error', text: 'Job Tracker can’t read this kind of page.' });
  }
  return addAndShow(job || { url: tab.url }, tab, { how: how });
}

/** Save, then show the result on the page. */
async function addAndShow(raw, tab, opts) {
  opts = opts || {};
  try {
    var res = await saveJob(raw, opts);
    if (res.status === 'nojob') return show(tab, { kind: 'nojob', link: res.job.link || (tab && tab.url) || '' });
    if (res.status === 'duplicate') return show(tab, { kind: 'duplicate', job: res.job, existing: res.existing, salaryUpdated: res.salaryUpdated });
    return show(tab, { kind: 'added', job: res.job });
  } catch (e) {
    return show(tab, { kind: 'error', text: e.message });
  }
}

async function undo(id, tab) {
  var gone = await jtDeleteJobs([id]);
  var last = (await chrome.storage.session.get('last')).last;
  if (last && last.id === id) await chrome.storage.session.remove('last');
  return show(tab, { kind: 'undone', found: gone.length > 0 });
}

async function undoLast() {
  var last = (await chrome.storage.session.get('last')).last;
  if (!last) throw new Error('There is nothing to undo.');
  await jtDeleteJobs([last.id]);
  await chrome.storage.session.remove('last');
  return status();
}

async function status() {
  var s = await jtSettings();
  var jobs = await jtListJobs();
  var last = (await chrome.storage.session.get('last')).last || null;
  if (last && !jobs.some(function (j) { return j.id === last.id; })) last = null;
  return { count: jobs.length, autoOnApply: s.autoOnApply, last: last, sheet: { connected: !!s.appUrl, sync: s.sheetSync, tableName: s.tableName, sheetName: s.sheetName, sheetUrl: s.sheetUrl, appUrl: s.appUrl } };
}

/** Open the Job Tracker page (or bring it forward) and point out a job. */
async function openApp(focusId) {
  var url = chrome.runtime.getURL(APP_PAGE);
  var open = [];
  try { open = await chrome.runtime.getContexts({ contextTypes: ['TAB'], documentUrls: [url] }); } catch (e) { /* older Chrome */ }
  if (open.length && open[0].tabId >= 0) {
    await chrome.tabs.update(open[0].tabId, { active: true });
    if (open[0].windowId >= 0) await chrome.windows.update(open[0].windowId, { focused: true });
    if (focusId) chrome.runtime.sendMessage({ type: 'focus-job', id: focusId }).catch(function () {});
  } else {
    await chrome.tabs.create({ url: url + (focusId ? '?focus=' + encodeURIComponent(focusId) : '') });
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

function localToday() {
  var d = new Date();
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

/* ------------------------------------------- optional: Google Sheets */

async function callApp(body, appUrl) {
  var url = appUrl || (await jtSettings()).appUrl;
  if (!url) throw new Error('Connect your Google Sheet first (Job Tracker > Settings).');
  var res;
  try {
    res = await fetch(url, { method: 'POST', credentials: 'include', redirect: 'follow', headers: { 'Content-Type': 'text/plain;charset=utf-8' }, body: JSON.stringify(body) });
  } catch (e) {
    throw new Error('Couldn’t reach your Google Sheet connection. Check your internet connection.');
  }
  var text = await res.text();
  var data = null;
  try { data = JSON.parse(text); } catch (e) { /* a Google sign-in page instead of the API */ }
  if (!data || typeof data !== 'object') {
    throw new Error('Your Google Sheet connection didn’t answer. Open its web app once in this browser, signed in to the Google account that owns the sheet.');
  }
  if (data.error) throw new Error(data.error);
  return data;
}

async function sheetConnect(appUrl) {
  var url = String(appUrl || '').trim().replace(/[?#].*$/, '');
  var appsScript = /^https:\/\/script\.google\.com\/(macros|a\/macros\/[^\/]+)\/s\/[\w-]+\/(exec|dev)$/;
  var local = /^http:\/\/(localhost|127\.0\.0\.1)(:\d+)?\/?$/;
  if (!appsScript.test(url) && !local.test(url)) {
    throw new Error('That isn’t a Job Tracker web app address. It looks like https://script.google.com/macros/s/…/exec');
  }
  var info = await callApp({ action: 'ping' }, url);
  await chrome.storage.sync.set({ appUrl: url, tableName: info.tableName || '', sheetName: info.sheetName || '', sheetUrl: info.sheetUrl || '' });
  return status();
}

/** The columns a sheet row needs. */
function sheetFields(job) {
  var out = {};
  JT_FIELDS.forEach(function (f) { out[f.key] = job[f.key] || ''; });
  return out;
}

function sendToSheet(jobs) {
  return callApp({ action: 'addMany', jobs: jobs.map(sheetFields) });
}

/** "Send to my Google Sheet" for chosen jobs (or all). Jobs already in the sheet are skipped there. */
async function sheetSend(ids) {
  var jobs = await jtListJobs();
  if (ids && ids.length) jobs = jobs.filter(function (j) { return ids.indexOf(j.id) >= 0; });
  jobs.reverse(); /* oldest first, so the sheet keeps the order you added them */
  return sendToSheet(jobs);
}

/* --------------------------------------------------------- feedback */

/**
 * For each outcome: the card's icon, heading, buttons (left to right) and either the job
 * (`preview`) or a sentence (`line`). The popup and notifications use heading and line.
 */
function present(d) {
  var j = d.job || {};
  var who = [j.title, j.company].filter(Boolean).join(' — ');
  switch (d.kind) {
    case 'added':
      return { tone: 'ok', icon: 'logo', heading: 'Added to Job Tracker', preview: preview(j),
        line: who ? who + (j.title && j.company ? '' : ' · fill in the rest in Job Tracker') : j.link,
        actions: [{ label: 'Undo', msg: { type: 'undo', id: j.id } }, { label: 'Open Job Tracker', msg: { type: 'open-app', focus: j.id }, primary: true }] };
    case 'duplicate':
      var e = d.existing || {};
      return { tone: d.salaryUpdated ? 'ok' : 'warn', icon: 'logo',
        heading: d.salaryUpdated ? 'Salary added to saved job' : 'Already in Job Tracker', preview: preview(e),
        line: [e.title, e.company].filter(Boolean).join(' — ') + (e.status ? ' (' + e.status + ')' : ''),
        actions: [{ label: 'Add anyway', msg: { type: 'add-anyway', job: j } }, { label: 'Show it', msg: { type: 'open-app', focus: e.id }, primary: true }] };
    case 'nojob':
      return { tone: 'warn', icon: 'info', heading: 'No job details on this page', line: 'You can save the link and fill in the details yourself.',
        actions: [{ label: 'Open Job Tracker', msg: { type: 'open-app' } }, { label: 'Save the link', msg: { type: 'add-bare', url: d.link }, primary: true }] };
    case 'undone':
      return { tone: 'ok', icon: 'check', heading: d.found === false ? 'Already removed' : 'Removed from Job Tracker', line: '', actions: [] };
    default:
      return { tone: 'err', icon: 'alert', heading: 'Job Tracker couldn’t save this job', line: d.text || '', actions: [] };
  }
}

/** The job as the card shows it, like a row of the Job Tracker table. */
function preview(job) {
  return { title: job.title || '', company: job.company || '', link: job.link || '', hue: jtHueOf(job.company) };
}

/** Show the outcome on the page (or as a notification where pages can't be touched). */
var lastView = {};
async function show(tab, data) {
  var view = present(data);
  if (tab && tab.id >= 0) lastView[tab.id] = view;
  badge(tab, { added: '✓', duplicate: '=', nojob: '?', undone: '', error: '!' }[data.kind] || '!', view.tone === 'ok' ? '#2563eb' : '#b45309');
  var shown = false;
  if (tab && tab.id >= 0) {
    try {
      await injectToast(tab.id, view);
      shown = true;
    } catch (e) { /* chrome:// pages, the Web Store, or a site we have no access to */ }
  }
  if (!shown) notify(view.heading, view.line);
  /* the application's new tab gets the same card */
  var follow = tab && following[tab.id];
  if (follow) {
    follow.notified = follow.notified || !shown;
    if (follow.to !== null) {
      lastView[follow.to] = view;
      if (follow.loaded) cardOn(follow, follow.to);
    }
  }
  return Object.assign({ status: data.kind }, data, { heading: view.heading, line: view.line, tone: view.tone });
}

async function injectToast(tabId, view) {
  var font = await toastFont();
  return chrome.scripting.executeScript({ target: { tabId: tabId }, func: jobTrackerToast, args: [view, font] });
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

function notify(title, message) {
  chrome.notifications.create('', { type: 'basic', iconUrl: 'icons/icon128.png', title: title, message: message || ' ' });
}

/* After an Apply click, by the clicked tab: where else its card goes */
var following = {};

/**
 * After an Apply click the site moves on: the same tab loads the application form, or (often) a
 * new tab opens for it. For a while, the card is shown there too once that page has loaded;
 * where extensions can't draw (PDFs, the Web Store, a site whose access you turned off), a
 * notification says it instead.
 */
function followApply(tab) {
  if (!tab || !(tab.id >= 0)) return;
  delete lastView[tab.id];
  var follow = { from: tab.id, to: null, since: Date.now(), loaded: false, notified: false, waiting: null, timer: null };
  following[tab.id] = follow;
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
    /* the clicked tab only briefly, so browsing on doesn't keep bringing the card back */
    if (tabId !== follow.to && !(tabId === follow.from && Date.now() - follow.since < 8000)) return;
    if (tabId === follow.waiting) clearTimeout(follow.timer); /* it's going somewhere: see then */
    if (tabId === follow.to) follow.loaded = change.status === 'complete';
    if (change.status === 'complete') cardOn(follow, tabId);
  });
});

/** Show the latest card in `tabId`; if it can't be drawn there, notify once. */
async function cardOn(follow, tabId) {
  var view = lastView[tabId] || lastView[follow.from];
  if (!view) return; /* not saved yet: show() brings it */
  lastView[tabId] = view;
  try {
    await injectToast(tabId, view);
  } catch (e) {
    /* a page extensions can't draw on, or a blank page on its way somewhere: wait a moment for
       the next page before saying it with a notification */
    clearTimeout(follow.timer);
    follow.waiting = tabId;
    follow.timer = setTimeout(function () {
      if (follow.notified) return;
      follow.notified = true;
      notify(view.heading, view.line);
    }, 3000);
  }
}

function badge(tab, text, color) {
  if (!tab || !(tab.id >= 0)) return;
  chrome.action.setBadgeBackgroundColor({ tabId: tab.id, color: color }).catch(function () {});
  chrome.action.setBadgeText({ tabId: tab.id, text: text }).catch(function () {});
  if (text) setTimeout(function () { chrome.action.setBadgeText({ tabId: tab.id, text: '' }).catch(function () {}); }, 6000);
}

/**
 * The card in the corner of the page, in the Job Tracker page's style (same colors,
 * buttons and company badge). Runs inside the page (injected), so it
 * must be self-contained. Shadow DOM keeps the site's styles out of it; it is
 * closed, so the site's scripts can't read it or click its buttons.
 */
function jobTrackerToast(view, fontData) {
  var ID = 'job-tracker-extension-toast';
  var old = document.getElementById(ID);
  if (old) old.remove();
  /* add Geist from the bytes (nothing is fetched, so a site's security policy can't block it),
     under our own name so it never mixes with a font of the site's */
  if (fontData && window.FontFace && document.fonts && !window.jobTrackerFontAdded) {
    try {
      var binary = atob(fontData);
      var bytes = new Uint8Array(binary.length);
      for (var n = 0; n < binary.length; n++) bytes[n] = binary.charCodeAt(n);
      var face = new FontFace('JobTrackerGeist', bytes.buffer, { weight: '100 900' });
      document.fonts.add(face);
      face.load().catch(function () {});
      window.jobTrackerFontAdded = true;
    } catch (e) { /* the system font is the fallback */ }
  }
  var host = document.createElement('div');
  host.id = ID;
  host.style.cssText = 'all:initial;position:fixed;right:20px;bottom:20px;z-index:2147483647;';
  var root = host.attachShadow({ mode: 'closed' });
  var style = document.createElement('style');
  var FONT = '"JobTrackerGeist",ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif';
  style.textContent = [
    ':host{all:initial}',
    '*{box-sizing:border-box;margin:0;padding:0}',
    '.card{width:360px;max-width:calc(100vw - 40px);padding:14px;border-radius:14px;background:#fff;color:#171717;border:1px solid #ebebeb;',
    'box-shadow:0 2px 6px rgba(0,0,0,.05),0 16px 40px rgba(0,0,0,.14);font:13.5px/1.45 ' + FONT + ';text-align:left;',
    '-webkit-font-smoothing:antialiased;animation:in .18s ease-out}',
    '@keyframes in{from{transform:translateY(8px);opacity:0}to{transform:none;opacity:1}}',
    '.head{display:flex;align-items:center;gap:10px}',
    '.mark{flex:none;display:grid;place-items:center;width:24px;height:24px;border-radius:7px;background:#2563eb;color:#fff}',
    '.mark.logo{width:28px;height:28px;border-radius:0;background:transparent;color:#2563eb}',
    '.mark.check{background:#eff5ff;color:#1d4ed8}.mark.info{background:#fff6e5;color:#8a5300}.mark.alert{background:#fff0f0;color:#b42318}',
    '.heading{flex:1;min-width:0;font-size:14px;font-weight:600;letter-spacing:-.01em}',
    '.close{flex:none;display:grid;place-items:center;width:28px;height:28px;margin:-2px -6px -2px 0;border:0;border-radius:7px;background:transparent;color:#8f8f8f;cursor:pointer}',
    '.close:hover{background:#f4f4f5;color:#171717}',
    '.job{display:flex;gap:10px;margin-top:12px;padding:10px 12px;border:1px solid #ebebeb;border-radius:10px;background:#fafafa}',
    '.avatar{flex:none;display:grid;place-items:center;width:22px;height:22px;margin-top:1px;border-radius:6px;font-size:10.5px;line-height:1;letter-spacing:.02em;',
    'background:hsl(var(--hue) 55% 93%);color:hsl(var(--hue) 42% 32%)}',
    '.avatar.none{background:#f4f4f5;color:#8f8f8f}',
    '.what{flex:1;min-width:0}.title,.meta{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.title{font-weight:500}.meta{color:#5c5c5c;font-size:12.5px}',
    '.text{margin-top:8px;color:#5c5c5c;font-size:13px}',
    '.actions{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;margin-top:12px}',
    '.btn{height:34px;padding:0 12px;border:1px solid #dedede;border-radius:8px;background:#fff;color:#171717;box-shadow:0 1px 2px rgba(0,0,0,.04);font:500 13.5px/1 ' + FONT + ';cursor:pointer}',
    '.btn:hover{background:#f8f8f8}.btn.primary{background:#171717;border-color:#171717;color:#fff}.btn.primary:hover{background:#333}',
    '.btn:disabled{opacity:.55;cursor:default}button:focus-visible{outline:2px solid #2563eb;outline-offset:2px}',
    '@media (prefers-color-scheme: dark){',
    '.card{background:#111;color:#ededed;border-color:#242424;box-shadow:0 16px 40px rgba(0,0,0,.6)}',
    '.mark{background:#3b82f6}.mark.check{background:#0f1b33;color:#93c5fd}.mark.info{background:#2a1f08;color:#f5c062}.mark.alert{background:#2c1111;color:#ff8a80}',
    '.mark.logo{background:transparent;color:#3b82f6}',
    '.close{color:#737373}.close:hover{background:#1b1b1b;color:#ededed}.job{background:#151515;border-color:#242424}',
    '.avatar{background:hsl(var(--hue) 30% 18%);color:hsl(var(--hue) 55% 72%)}.avatar.none{background:#1b1b1b;color:#737373}.meta,.text{color:#a3a3a3}',
    '.btn{background:#111;color:#ededed;border-color:#333}.btn:hover{background:#171717}.btn.primary{background:#ededed;border-color:#ededed;color:#0a0a0a}.btn.primary:hover{background:#fff}',
    '}',
  ].join('');
  root.appendChild(style);

  var make = function (tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  };
  /* Line icons and the filled JT monogram from src/Brand.js, kept inline for page injection. */
  var PATHS = { logo: 'M10 4H29a3 3 0 0 1 0 6h-4v13a3 3 0 0 1-3 3h-3V10h-2v9a8.5 8.5 0 0 1-17 0a3 3 0 0 1 6 0a2.5 2.5 0 0 0 5 0V10h-1a3 3 0 0 1 0-6Z', check: 'M20 6 9 17l-5-5', info: 'M12 11v8M12 5h.01', alert:'M12 5v8M12 19h.01', close: 'M18 6 6 18M6 6l12 12' };
  var icon = function (name, width) {
    var NS = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(NS, 'svg');
    var attrs = { viewBox: '0 0 24 24', width: '15', height: '15', fill: 'none', stroke: 'currentColor',
      'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' };
    if (name === 'logo') Object.assign(attrs, { viewBox: '0 0 32 32', width: '28', height: '28', fill: 'currentColor', stroke: 'none' });
    Object.keys(attrs).forEach(function (k) { svg.setAttribute(k, attrs[k]); });
    var path = document.createElementNS(NS, 'path');
    path.setAttribute('d', PATHS[name]);
    svg.appendChild(path);
    return svg;
  };
  var card = make('div', 'card ' + view.tone);
  card.setAttribute('role', 'status');
  var head = make('div', 'head');
  var mark = make('span', 'mark ' + view.icon);
  mark.appendChild(icon(view.icon, '2.4'));
  head.appendChild(mark);
  head.appendChild(make('div', 'heading', view.heading));
  var close = make('button', 'close');
  close.type = 'button';
  close.setAttribute('aria-label', 'Close');
  close.appendChild(icon('close', '2'));
  close.addEventListener('click', function () { host.remove(); });
  head.appendChild(close);
  card.appendChild(head);

  var p = view.preview;
  if (p) {
    var row = make('div', 'job');
    /* the company's initials badge, colored like in the table */
    var words = p.company.split(/\s+/).filter(function (w) { return /[a-z0-9]/i.test(w); });
    var avatar = make('span', words.length ? 'avatar' : 'avatar none', words.length ? (words[0][0] + (words[1] ? words[1][0] : '')).toUpperCase() : '?');
    avatar.style.setProperty('--hue', String(p.hue));
    row.appendChild(avatar);
    var what = make('div', 'what');
    what.appendChild(make('div', 'title', p.title || p.company || p.link));
    if (p.title && p.company) what.appendChild(make('div', 'meta', p.company));
    row.appendChild(what);
    card.appendChild(row);
  } else if (view.line) {
    card.appendChild(make('p', 'text', view.line));
  }

  var actions = make('div', 'actions');
  (view.actions || []).forEach(function (a) {
    var b = make('button', a.primary ? 'btn primary' : 'btn', a.label);
    b.type = 'button';
    b.addEventListener('click', function () {
      actions.querySelectorAll('button').forEach(function (x) { x.disabled = true; });
      try {
        chrome.runtime.sendMessage(a.msg);
        /* opening the list leaves nothing to show here; the others get a new card */
        if (a.msg.type === 'open-app') host.remove();
      } catch (e) { b.textContent = 'Reload the page and try again'; }
    });
    actions.appendChild(b);
  });
  if (actions.childNodes.length) card.appendChild(actions);
  root.appendChild(card);
  (document.body || document.documentElement).appendChild(host);

  var timer = null;
  var arm = function () { clearTimeout(timer); timer = setTimeout(function () { host.remove(); }, view.tone === 'err' ? 15000 : 8000); };
  card.addEventListener('mouseenter', function () { clearTimeout(timer); });
  card.addEventListener('mouseleave', arm);
  arm();
}
