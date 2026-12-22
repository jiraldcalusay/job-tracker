/**
 * Jobsave extension: keeping the job list in the user's account (Supabase), in the background.
 *
 * The list still lives in chrome.storage.local, where everything else reads and writes it. When
 * someone signs in with Google, every job change is copied up to the `jobs` table (one row per
 * job, see supabase/schema.sql) and changes made on their other computers are copied down: on
 * signing in, when Jobsave opens, every few minutes, and soon after each change here.
 * The newer copy of a job wins. A deleted job stays in the table as `deleted`, so other
 * computers delete it too. The list of sheets goes with them (jtCloudSheets), so each job shows
 * in its own sheet everywhere. Signing out keeps the jobs in this browser.
 *
 * Uses JT_CLOUD (cloud-config.js), JT_PREFIX and the sheets (store.js). Plain fetch, no library:
 * Supabase's sign-in (/auth/v1) and its tables (/rest/v1) are ordinary web addresses.
 */
var JT_CLOUD_SESSION = 'cloudSession'; /* { access_token, refresh_token, expires_at (ms), user: { id, email } } */
/* { synced: { id: fingerprint }, dirty: [id], deletes: [id], lastPull,
     sheets: the account's list of sheets as jtSheetsText ('' until seen), sheetsDirty: ours goes up } */
var JT_CLOUD_STATE = 'cloudState';
var JT_CLOUD_STATUS = 'cloudStatus'; /* for the page: { email, syncedAt, error, busy, tooBig: [job ids] } */
var JT_CLOUD_ALARM = 'cloud-sync';
var JT_CLOUD_PENDING = 'cloudSignIn'; /* chrome.storage.session, while Google is open: { verifier, at } */
var JT_CLOUD_RETURN = 'signin.html'; /* where Google sends the tab back (web-accessible, see manifest.json) */
var JT_CLOUD_BATCH = 500;
var JT_CLOUD_JOB_BYTES = 100000; /* supabase/schema.sql: a job's octet_length(job::text) at most */

function jtCloudReady() {
  return !!(typeof JT_CLOUD !== 'undefined' && JT_CLOUD.url && JT_CLOUD.anonKey);
}

/** A job's fingerprint, the same for equal jobs whatever the order of their fields (the database sorts them). */
function jtCloudPrint(job) {
  var sorted = {};
  Object.keys(job || {}).sort().forEach(function (k) { sorted[k] = job[k]; });
  var s = JSON.stringify(sorted);
  var hash = 2166136261;
  for (var i = 0; i < s.length; i++) hash = Math.imul(hash ^ s.charCodeAt(i), 16777619);
  return s.length + ':' + (hash >>> 0).toString(16);
}

/* every change to the sync state takes its turn, so two never overwrite each other */
var jtCloudTurn = Promise.resolve();
function jtCloudLocked(fn) {
  var run = jtCloudTurn.then(fn);
  jtCloudTurn = run.catch(function () {});
  return run;
}

async function jtCloudRead(key) {
  return (await chrome.storage.local.get(key))[key];
}

async function jtCloudState() {
  var st = (await jtCloudRead(JT_CLOUD_STATE)) || {};
  return { synced: st.synced || {}, dirty: st.dirty || [], deletes: st.deletes || [], lastPull: st.lastPull || '',
    sheets: st.sheets || '', sheetsDirty: !!st.sheetsDirty };
}

function jtCloudSave(key, value) {
  var o = {};
  o[key] = value;
  return chrome.storage.local.set(o);
}

async function jtCloudSetStatus(patch) {
  var now = (await jtCloudRead(JT_CLOUD_STATUS)) || {};
  return jtCloudSave(JT_CLOUD_STATUS, Object.assign(now, patch));
}

/** fetch, with a sentence in place of the browser's "Failed to fetch" when there's no connection. */
async function jtCloudReach(url, init) {
  try {
    return await fetch(url, init);
  } catch (e) {
    throw new Error('Couldn’t reach your account. Check your internet connection.');
  }
}

/* ---------------------------------------------------------------- signing in */

/** Keep a session from Supabase's sign-in answer. */
async function jtCloudKeep(d) {
  var s = {
    access_token: d.access_token,
    refresh_token: d.refresh_token,
    expires_at: Date.now() + (Number(d.expires_in) || 3600) * 1000,
    user: { id: d.user && d.user.id, email: d.user && d.user.email },
  };
  await jtCloudSave(JT_CLOUD_SESSION, s);
  return s;
}

/** The signed-in session, renewed when it is about to run out; null when signed out. */
async function jtCloudSession() {
  var s = await jtCloudRead(JT_CLOUD_SESSION);
  if (!s || !jtCloudReady()) return null;
  if (Date.now() < s.expires_at - 60000) return s;
  var res = await jtCloudReach(JT_CLOUD.url + '/auth/v1/token?grant_type=refresh_token', {
    method: 'POST',
    headers: { apikey: JT_CLOUD.anonKey, 'Content-Type': 'application/json' },
    body: JSON.stringify({ refresh_token: s.refresh_token }),
  });
  if (res.status === 400 || res.status === 401) {
    /* the account signed out elsewhere, or the sign-in is too old: ask again */
    await chrome.storage.local.remove(JT_CLOUD_SESSION);
    await jtCloudSetStatus({ email: '', busy: false, error: 'You were signed out. Sign in again to keep saving to your account.' });
    return null;
  }
  if (!res.ok) throw new Error('Couldn’t reach your account (' + res.status + ').');
  return jtCloudKeep(await res.json());
}

function jtCloudBase64url(bytes) {
  var s = '';
  bytes.forEach(function (b) { s += String.fromCharCode(b); });
  return btoa(s).replace(/\+/g, '-').replace(/\//g, '_').replace(/=+$/, '');
}

/**
 * Google sign-in, step 1: the Jobsave tab itself goes to Google (no pop-up window), and
 * comes back to signin.html. PKCE: Google's answer is a one-time code that only turns into a
 * session together with the verifier kept here, so a code from anywhere else is useless.
 * Without a tab to send, returns { url } for the page to go to.
 */
async function jtCloudSignIn(tab) {
  if (!jtCloudReady()) throw new Error('Saving to an account isn’t set up in this copy of Jobsave.');
  var verifier = jtCloudBase64url(crypto.getRandomValues(new Uint8Array(32)));
  var challenge = jtCloudBase64url(new Uint8Array(await crypto.subtle.digest('SHA-256', new TextEncoder().encode(verifier))));
  var pending = {};
  pending[JT_CLOUD_PENDING] = { verifier: verifier, at: Date.now() };
  await chrome.storage.session.set(pending);
  var url = JT_CLOUD.url + '/auth/v1/authorize?provider=google' +
    '&redirect_to=' + encodeURIComponent(chrome.runtime.getURL(JT_CLOUD_RETURN)) +
    '&code_challenge=' + challenge + '&code_challenge_method=s256';
  if (tab && tab.id != null) {
    await chrome.tabs.update(tab.id, { url: url });
    return { going: true };
  }
  return { url: url };
}

/** Step 2, from signin.html: Google's answer ({ code } or { error, error_description }) becomes a session. */
async function jtCloudFinishSignIn(answer) {
  var s;
  try {
    if (answer.error) {
      throw new Error(answer.error === 'access_denied' ? 'Google sign-in was cancelled.' : (answer.error_description || answer.error));
    }
    var pending = (await chrome.storage.session.get(JT_CLOUD_PENDING))[JT_CLOUD_PENDING];
    if (!answer.code || !pending) throw new Error('Google sign-in didn’t finish. Try again.');
    var res = await jtCloudReach(JT_CLOUD.url + '/auth/v1/token?grant_type=pkce', {
      method: 'POST',
      headers: { apikey: JT_CLOUD.anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ auth_code: answer.code, code_verifier: pending.verifier }),
    });
    if (!res.ok) throw new Error('Google sign-in didn’t finish (' + res.status + '). Try again.');
    var d = await res.json();
    if (!d.access_token || !d.user) throw new Error('Google sign-in didn’t finish. Try again.');
    await chrome.storage.session.remove(JT_CLOUD_PENDING);
    s = await jtCloudKeep(d);
  } catch (e) {
    await jtCloudSetStatus({ busy: false, error: e.message });
    throw e;
  }
  await jtCloudLocked(async function () {
    /* everything here goes up, after the account's jobs come down */
    var all = await chrome.storage.local.get(null);
    var ids = Object.keys(all).filter(function (k) { return k.indexOf(JT_PREFIX) === 0; }).map(function (k) { return k.slice(JT_PREFIX.length); });
    await jtCloudSave(JT_CLOUD_STATE, { synced: {}, dirty: ids, deletes: [], lastPull: '' });
    await jtCloudSetStatus({ email: s.user.email || '', error: '', syncedAt: '' });
  });
  jtCloudSchedule();
  jtCloudSync(); /* not waited for: the page shows "Saving…" meanwhile */
  return jtCloudStatus();
}

async function jtCloudSignOut() {
  await jtCloudLocked(async function () {
    await chrome.storage.local.remove([JT_CLOUD_SESSION, JT_CLOUD_STATE]);
    await jtCloudSave(JT_CLOUD_STATUS, { email: '', syncedAt: '', error: '', busy: false });
  });
  return jtCloudStatus();
}

/**
 * Settings > Account > Delete account: the account and everything saved in it go
 * (delete_my_account in supabase/schema.sql); the jobs in this browser stay.
 */
async function jtCloudDeleteAccount() {
  await jtCloudLocked(async function () {
    var s = await jtCloudSession();
    if (!s) throw new Error('Sign in again first, then delete the account.');
    try {
      await jtCloudFetch(s, '/rest/v1/rpc/delete_my_account', { method: 'POST', body: '{}' });
    } catch (e) {
      if (/answered 404/.test(e.message)) throw new Error('Deleting accounts isn’t set up on Jobsave’s server yet.');
      throw e;
    }
    await chrome.storage.local.remove([JT_CLOUD_SESSION, JT_CLOUD_STATE]);
    await jtCloudSave(JT_CLOUD_STATUS, { email: '', syncedAt: '', error: '', busy: false });
  });
  return jtCloudStatus();
}

/** For the Jobsave page. */
async function jtCloudStatus() {
  var s = await jtCloudRead(JT_CLOUD_SESSION);
  var st = (await jtCloudRead(JT_CLOUD_STATUS)) || {};
  return { ready: jtCloudReady(), signedIn: !!s, email: (s && s.user && s.user.email) || '', syncedAt: st.syncedAt || '', error: st.error || '', busy: !!st.busy,
    tooBig: s && Array.isArray(st.tooBig) ? st.tooBig : [] };
}

/** A job's size as the account measures it: Postgres's text for jsonb ({"a": 1, "b": [1, 2]}), in bytes. */
function jtCloudJsonbBytes(value) {
  var utf8 = function (text) { return new TextEncoder().encode(text).length; };
  if (Array.isArray(value)) return value.reduce(function (n, v, i) { return n + (i ? 2 : 0) + jtCloudJsonbBytes(v); }, 2);
  if (value && typeof value === 'object') {
    return Object.keys(value).filter(function (k) { return value[k] !== undefined; }).reduce(function (n, k, i) {
      return n + (i ? 2 : 0) + utf8(JSON.stringify(k)) + 2 + jtCloudJsonbBytes(value[k]);
    }, 2);
  }
  return utf8(JSON.stringify(value === undefined ? null : value));
}

/* -------------------------------------------------------------------- syncing */

async function jtCloudFetch(s, path, opts) {
  opts = opts || {};
  var res = await jtCloudReach(JT_CLOUD.url + path, {
    method: opts.method || 'GET',
    headers: Object.assign({ apikey: JT_CLOUD.anonKey, Authorization: 'Bearer ' + s.access_token, 'Content-Type': 'application/json' }, opts.headers),
    body: opts.body,
  });
  if (!res.ok) {
    var detail = await res.text().catch(function () { return ''; });
    throw new Error('Your account answered ' + res.status + (detail ? ': ' + detail.slice(0, 160) : '.'));
  }
  return opts.method === 'POST' ? null : res.json();
}

/** Copy down what changed in the account since last time. */
async function jtCloudPull(s) {
  for (;;) {
    var st = await jtCloudState();
    var rows = await jtCloudFetch(s, '/rest/v1/jobs?select=id,job,updated_at,deleted,synced_at&order=synced_at.asc&limit=' + JT_CLOUD_BATCH +
      (st.lastPull ? '&synced_at=gt.' + encodeURIComponent(st.lastPull) : ''));
    if (!rows.length) return;
    var local = await chrome.storage.local.get(rows.map(function (r) { return JT_PREFIX + r.id; }));
    var put = {};
    var remove = [];
    rows.forEach(function (r) {
      st.lastPull = r.synced_at;
      if (r.id === JT_CLOUD_SHEETS) return; /* the sheets, not a job: jtCloudSheets */
      var key = JT_PREFIX + r.id;
      var mine = local[key];
      if (st.deletes.indexOf(r.id) >= 0) return; /* deleted here: that goes up */
      var waiting = st.dirty.indexOf(r.id) >= 0;
      if (waiting && mine && Date.parse(mine.updatedAt) > Date.parse(r.updated_at)) return; /* changed here since: that goes up */
      st.dirty = st.dirty.filter(function (id) { return id !== r.id; });
      if (r.deleted) {
        delete st.synced[r.id];
        if (mine) remove.push(key);
      } else if (r.job) {
        st.synced[r.id] = jtCloudPrint(r.job);
        if (!mine || jtCloudPrint(mine) !== st.synced[r.id]) put[key] = r.job;
      }
    });
    /* the state first: the changes below then count as already in the account */
    await jtCloudSave(JT_CLOUD_STATE, st);
    if (remove.length) await chrome.storage.local.remove(remove);
    if (Object.keys(put).length) await chrome.storage.local.set(put);
    if (rows.length < JT_CLOUD_BATCH) return;
  }
}

/*
 * The list of sheets (their names and order; which one is open stays with each computer) is one
 * more row of the jobs table, with the id JT_CLOUD_SHEETS and { list: [{ id, name }], updatedAt }
 * for its job. That row is marked `deleted`, so that versions before 1.18.0, which know only jobs,
 * pass it by instead of showing it as a blank job. The newer list wins. The first time this
 * browser meets the account's list (signing in), the two are put together, so that no sheet with
 * jobs is lost.
 */
var JT_CLOUD_SHEETS = 'sheets';

/** Copy down the account's sheets, before its jobs, so those land in their sheets at once. */
async function jtCloudSheets(s) {
  var st = await jtCloudState();
  var rows = await jtCloudFetch(s, '/rest/v1/jobs?select=job,updated_at&id=eq.' + JT_CLOUD_SHEETS);
  var saved = rows[0] && rows[0].job;
  var mine = await jtSheets();
  if (!saved || !Array.isArray(saved.list)) {
    /* none in the account yet: ours go up, unless they were never changed here */
    if (mine.updatedAt && !st.sheetsDirty) {
      st.sheetsDirty = true;
      await jtCloudSave(JT_CLOUD_STATE, st);
    }
    return;
  }
  var theirs = jtSheetsFrom(saved);
  theirs.updatedAt = theirs.updatedAt || rows[0].updated_at;
  var text = jtSheetsText(theirs.list);
  if (text === st.sheets) return; /* the same as last time: ours, if changed since, go up */
  var next = theirs;
  if (!st.sheets) next = jtCloudMergeSheets(mine, theirs, await jtCloudSheetsInUse(mine));
  else if (st.sheetsDirty && Date.parse(mine.updatedAt) > Date.parse(theirs.updatedAt)) return; /* changed here since: that goes up */
  st.sheets = text;
  st.sheetsDirty = jtSheetsText(next.list) !== text;
  /* the state first: the change below then counts as already in the account */
  await jtCloudSave(JT_CLOUD_STATE, st);
  if (jtSheetsText(next.list) !== jtSheetsText(mine.list)) await jtSaveSheets({ list: next.list, active: mine.active }, next.updatedAt);
}

/** The ids of the sheets that have jobs in this browser. */
async function jtCloudSheetsInUse(mine) {
  var used = {};
  (await jtListJobs()).forEach(function (j) { used[j.sheet || mine.list[0].id] = true; });
  return used;
}

/**
 * This browser's sheets and the account's, the first time they meet: the newer list, then the
 * other's sheets it lacks, up to JT_MAX_SHEETS. A list never changed here is the first sheet
 * Jobsave starts with, which is added only with jobs in it. A name already taken gets a number.
 */
function jtCloudMergeSheets(mine, theirs, used) {
  var mineFirst = Date.parse(mine.updatedAt) > Date.parse(theirs.updatedAt);
  var first = mineFirst ? mine : theirs;
  var second = mineFirst ? theirs : mine;
  var list = first.list.slice();
  second.list.forEach(function (s) {
    if (list.length >= JT_MAX_SHEETS || list.some(function (x) { return x.id === s.id; })) return;
    if (!second.updatedAt && !used[s.id]) return;
    var name = s.name;
    var n = 1;
    var taken = function (x) { return x.name.toLowerCase() === name.toLowerCase(); };
    while (list.some(taken)) name = s.name.slice(0, 26) + ' ' + ++n;
    list.push({ id: s.id, name: name });
  });
  var same = jtSheetsText(list) === jtSheetsText(first.list);
  return { list: list, updatedAt: same && first.updatedAt ? first.updatedAt : new Date().toISOString() };
}

/** Copy up the jobs changed or deleted here, and the sheets if they changed. */
/** Send up what changed here. Returns the jobs left out for being over the account's limit. */
async function jtCloudPush(s) {
  var st = await jtCloudState();
  var tooBig = [];
  if (!st.dirty.length && !st.deletes.length && !st.sheetsDirty) return tooBig;
  var local = await chrome.storage.local.get(st.dirty.map(function (id) { return JT_PREFIX + id; }));
  var now = new Date().toISOString();
  var sent = {};
  var rows = [];
  /* the sheets first, so another computer never has jobs of a sheet (a duplicated one) it doesn't know yet */
  var sheets = st.sheetsDirty ? await jtSheets() : null;
  if (sheets) {
    var at = sheets.updatedAt || now;
    rows.push({ user_id: s.user.id, id: JT_CLOUD_SHEETS, job: { list: sheets.list, updatedAt: at }, updated_at: at, deleted: true });
  }
  st.dirty.forEach(function (id) {
    var job = local[JT_PREFIX + id];
    if (!job) return;
    /* the account would refuse it, and the rest of its batch with it: it stays waiting here until it's shorter */
    if (jtCloudJsonbBytes(job) > JT_CLOUD_JOB_BYTES) {
      tooBig.push(id);
      return;
    }
    sent[id] = jtCloudPrint(job);
    rows.push({ user_id: s.user.id, id: id, job: job, updated_at: job.updatedAt || now, deleted: false });
  });
  st.deletes.forEach(function (id) { rows.push({ user_id: s.user.id, id: id, job: null, updated_at: now, deleted: true }); });
  /* up to JT_CLOUD_BATCH rows a request, and about a megabyte (jobs with posting text are bigger) */
  for (var i = 0; i < rows.length;) {
    var batch = [];
    var size = 0;
    while (i < rows.length && batch.length < JT_CLOUD_BATCH && (!batch.length || size < 1000000)) {
      size += JSON.stringify(rows[i]).length;
      batch.push(rows[i++]);
    }
    await jtCloudFetch(s, '/rest/v1/jobs?on_conflict=user_id,id', {
      method: 'POST',
      headers: { Prefer: 'resolution=merge-duplicates,return=minimal' },
      body: JSON.stringify(batch),
    });
  }
  /* a job changed again while it was on its way stays waiting */
  var after = await chrome.storage.local.get(Object.keys(sent).map(function (id) { return JT_PREFIX + id; }));
  Object.keys(sent).forEach(function (id) { st.synced[id] = sent[id]; });
  st.dirty = st.dirty.filter(function (id) {
    if (tooBig.indexOf(id) >= 0) return true; /* still waiting to be shortened */
    var job = after[JT_PREFIX + id];
    return job && sent[id] !== jtCloudPrint(job);
  });
  st.deletes = [];
  if (sheets) {
    st.sheets = jtSheetsText(sheets.list);
    st.sheetsDirty = jtSheetsText((await jtSheets()).list) !== st.sheets;
  }
  await jtCloudSave(JT_CLOUD_STATE, st);
  return tooBig;
}

/** Down, then up. Resolves when done; a sync asked for meanwhile runs right after. */
var jtCloudRunning = null;
var jtCloudAgain = false;
function jtCloudSync() {
  if (jtCloudRunning) {
    jtCloudAgain = true;
    return jtCloudRunning;
  }
  jtCloudRunning = (async function () {
    try {
      do {
        jtCloudAgain = false;
        await jtCloudLocked(jtCloudSyncOnce);
      } while (jtCloudAgain);
    } finally {
      jtCloudRunning = null;
    }
  })();
  return jtCloudRunning;
}

async function jtCloudSyncOnce() {
  if (!jtCloudReady()) return;
  var s;
  try {
    s = await jtCloudSession();
  } catch (e) {
    return jtCloudSetStatus({ busy: false, error: e.message });
  }
  if (!s) return;
  await jtCloudSetStatus({ busy: true });
  try {
    await jtCloudSheets(s);
    await jtCloudPull(s);
    var tooBig = await jtCloudPush(s);
    await jtCloudSetStatus({ busy: false, error: '', email: s.user.email || '', syncedAt: new Date().toISOString(), tooBig: tooBig });
  } catch (e) {
    await jtCloudSetStatus({ busy: false, error: e.message || 'Couldn’t reach your account.' });
  }
}

/** Note a change made in this browser to its jobs or its list of sheets, and send it up soon. */
function jtCloudNote(changes, keys) {
  return jtCloudLocked(async function () {
    if (!jtCloudReady() || !(await jtCloudRead(JT_CLOUD_SESSION))) return;
    var st = await jtCloudState();
    var changed = false;
    var sheets = changes[JT_SHEETS_KEY];
    if (sheets && !st.sheetsDirty) {
      var list = jtSheetsText(jtSheetsFrom(sheets.newValue).list);
      /* another list, not only another sheet open, and not the one that came from the account */
      if (list !== jtSheetsText(jtSheetsFrom(sheets.oldValue).list) && list !== st.sheets) {
        st.sheetsDirty = true;
        changed = true;
      }
    }
    keys.forEach(function (key) {
      var id = key.slice(JT_PREFIX.length);
      var next = changes[key].newValue;
      if (next) {
        if (st.synced[id] === jtCloudPrint(next)) return; /* what the account has: it came from there */
        if (st.dirty.indexOf(id) < 0) st.dirty.push(id);
        st.deletes = st.deletes.filter(function (d) { return d !== id; });
        changed = true;
      } else {
        st.dirty = st.dirty.filter(function (d) { return d !== id; });
        if (!(id in st.synced)) return; /* the account never had it, or it was deleted there */
        delete st.synced[id];
        st.deletes.push(id);
        changed = true;
      }
    });
    if (!changed) return;
    await jtCloudSave(JT_CLOUD_STATE, st);
    jtCloudSoon();
  });
}

var jtCloudTimer = null;
function jtCloudSoon() {
  clearTimeout(jtCloudTimer);
  jtCloudTimer = setTimeout(jtCloudSync, 1500);
}

function jtCloudSchedule() {
  if (chrome.alarms) chrome.alarms.create(JT_CLOUD_ALARM, { periodInMinutes: 5 });
}

chrome.storage.onChanged.addListener(function (changes, area) {
  if (area !== 'local') return;
  var keys = Object.keys(changes).filter(function (k) { return k.indexOf(JT_PREFIX) === 0; });
  if (keys.length || changes[JT_SHEETS_KEY]) jtCloudNote(changes, keys);
});
if (chrome.alarms) {
  chrome.alarms.onAlarm.addListener(function (alarm) { if (alarm.name === JT_CLOUD_ALARM) jtCloudSync(); });
}
if (chrome.runtime.onStartup) chrome.runtime.onStartup.addListener(function () { jtCloudSchedule(); jtCloudSync(); });
