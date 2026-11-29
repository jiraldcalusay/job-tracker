/**
 * Job Tracker: Google Apps Script web app.
 *
 * Functions the page calls (google.script.run):
 *   getSetup()                 sheet name/link, Status choices, recent rows
 *   fetchJob(link, auto, day)  read a pasted link (sites that allow it), then review or add
 *   prepareJob(raw, auto, day) details sent by the Track job button, then review or add
 *   addJob(job, force)         add the job from the review form
 *   undoAdd(undo)              remove the row that was just added
 *
 * doPost() is the same thing as a JSON API for the Job Tracker browser extension.
 *
 * Rows are written with the Sheets API to the Google Sheets *Table*
 * (appendCells with a tableId), so the table grows to include each new row and
 * keeps its formatting, column types and dropdowns.
 */

var CONFIG = {
  /** The Table to write to. If no table has this name, the table whose headers match best is used. */
  TABLE_NAME: 'Job Updates',
  /** Leave blank when this script belongs to the spreadsheet (Extensions > Apps Script). */
  SPREADSHEET_ID: '',
  /** Status given to new rows (matched to your Status dropdown if the column has one). */
  DEFAULT_STATUS: 'Waiting for response',
  /** How many recent rows the page shows. */
  RECENT_ROWS: 5,
};

var STATUS_SUGGESTIONS_ = ['Applying', 'Applied', 'Waiting for response', 'Interview scheduled', 'Interviewed', 'Offer', 'Rejected', 'Withdrawn'];
var CELL_FIELDS_ = 'userEnteredValue,textFormatRuns';

/* ------------------------------------------------------------------ page */

function doGet(e) {
  var p = (e && e.parameter) || {};
  var boot = {
    appUrl: appUrl_(),
    bookmarklet: bookmarkletSource_(),
    prefill: parseJsonParam_(p.job),
    review: p.review === '1',
    url: String(p.url || '').slice(0, 2000),
    defaultStatus: CONFIG.DEFAULT_STATUS,
  };
  var page = HtmlService.createTemplateFromFile('Index');
  /* "<" escaped so text in the data can't close the page's <script> tag */
  page.bootJson = JSON.stringify(boot).replace(/</g, '\\u003c');
  return page.evaluate()
    .setTitle('Job Tracker')
    .addMetaTag('viewport', 'width=device-width, initial-scale=1');
}

/**
 * JSON API for the browser extension. Body: { action, ... }
 *   { action: 'add', job, today }  add if complete and new; otherwise returns it for review
 *   { action: 'addAnyway', job }   add a job flagged as a duplicate
 *   { action: 'undo', undo }       remove a row this API just added
 *   { action: 'ping' }             check the connection; returns the table's name
 * Errors come back as { error: message }.
 */
function doPost(e) {
  var out;
  try {
    var req = JSON.parse((e && e.postData && e.postData.contents) || '{}');
    if (req.action === 'add') out = prepareJob(req.job || {}, true, req.today);
    else if (req.action === 'addMany') out = addMany_(req.jobs || []);
    else if (req.action === 'addAnyway') out = addJob(req.job || {}, true);
    else if (req.action === 'undo') out = undoAdd(req.undo);
    else if (req.action === 'ping') out = pingInfo_();
    else throw new Error('Unknown action: ' + req.action);
  } catch (err) {
    out = { error: err.message };
  }
  return ContentService.createTextOutput(JSON.stringify(out)).setMimeType(ContentService.MimeType.JSON);
}

/**
 * Add jobs from the extension's own job list (already cleaned up there). Jobs whose
 * link is already in the sheet are skipped. Returns { added, duplicates, skipped, rows }.
 */
function addMany_(jobs) {
  return withLock_(function () {
    var t = load_();
    var out = { added: 0, duplicates: 0, skipped: 0, rows: [] };
    jobs.slice(0, 500).forEach(function (raw) {
      var job = sanitizeJob_(raw);
      if (!job.company && !job.title) { out.skipped++; return; }
      matchSpellings_(t, job);
      if (findDuplicate_(t, job)) { out.duplicates++; return; }
      out.rows.push(writeRow_(t, job).row);
      out.added++;
    });
    return out;
  });
}

function pingInfo_() {
  var s = getSetup();
  return { ok: true, tableName: s.tableName, sheetName: s.sheetName, sheetUrl: s.sheetUrl, appUrl: appUrl_() };
}

/* -------------------------------------------------------- page functions */

function getSetup() {
  var t = load_();
  var statusCol = t.fieldCol.status === undefined ? null : t.columns[t.fieldCol.status];
  var strict = !!(statusCol && statusCol.type === 'DROPDOWN' && statusCol.options.length);
  var sourceCol = t.fieldCol.source === undefined ? null : t.columns[t.fieldCol.source];
  return {
    sheetUrl: sheetUrl_(t),
    sheetName: t.sheetName,
    tableName: t.tableName || '',
    columns: t.columns.map(function (c) { return c.name; }),
    missing: ['company', 'title', 'link'].filter(function (f) { return t.fieldCol[f] === undefined; }),
    status: {
      strict: strict,
      options: strict ? statusCol.options : uniq_(columnValues_(t, 'status').concat(STATUS_SUGGESTIONS_)),
      default: defaultStatus_(t),
    },
    sources: uniq_(columnValues_(t, 'source').concat(sourceCol ? sourceCol.options : [], ['Jobstreet', 'Indeed', 'LinkedIn'])),
    recent: recent_(t),
  };
}

function fetchJob(input, autoAdd, today) {
  var url = firstUrlIn_(input);
  if (!url) throw new Error('That doesn’t look like a link. Paste the full address of the job posting (it starts with https://).');
  var link = canonicalJobUrl_(url);
  var host = parseUrl_(link).host;
  var site = siteFor_(host);
  var raw = { url: link };
  var notice = null;
  if (site && site.blocksServers) {
    notice = { kind: 'blocked', site: site.name };
  } else {
    var page = fetchPage_(link);
    if (page.blocked) notice = { kind: 'blocked', site: sourceName_(host) };
    else if (page.error) notice = { kind: 'error', message: page.error };
    else raw = parseJobHtml_(page.html, link);
  }
  return process_(raw, { mode: autoAdd ? 'auto' : 'review', today: today, notice: notice });
}

function prepareJob(raw, autoAdd, today) {
  return process_(raw || {}, { mode: autoAdd ? 'auto' : 'review', today: today });
}

function addJob(job, force) {
  return process_(job || {}, { mode: 'add', edited: true, force: !!force });
}

function undoAdd(undo) {
  if (!undo || typeof undo.rowIndex !== 'number' || !undo.key) throw new Error('There is nothing to undo.');
  return withLock_(function () {
    var t = load_();
    var row = null;
    if (t.sheetId === undo.sheetId) {
      row = t.rows.filter(function (r) { return r.index === undo.rowIndex && rowKey_(t, r) === undo.key; })[0] || null;
      if (!row) {
        var hits = t.rows.filter(function (r) { return rowKey_(t, r) === undo.key; });
        if (hits.length === 1) row = hits[0];
      }
    }
    if (!row) throw new Error('Couldn’t find that row any more (it may have been moved or edited). Please delete it in the sheet.');
    var onlyRow = t.kind === 'table' && t.endRow - t.headerRow <= 2;
    var clear = undo.mode === 'fill' || onlyRow;
    var req = clear
      ? { updateCells: { range: { sheetId: t.sheetId, startRowIndex: row.index, endRowIndex: row.index + 1, startColumnIndex: t.firstCol, endColumnIndex: t.firstCol + t.width }, fields: CELL_FIELDS_ } }
      : { deleteDimension: { range: { sheetId: t.sheetId, dimension: 'ROWS', startIndex: row.index, endIndex: row.index + 1 } } };
    sheetsApi_('post', t.spreadsheetId + ':batchUpdate', { requests: [req] });
    t.rows = t.rows.filter(function (r) { return r !== row; });
    if (!clear) t.rows.forEach(function (r) { if (r.index > row.index) r.index--; });
    return { ok: true, row: row.index + 1, recent: recent_(t) };
  });
}

/* ------------------------------------------------------------- main flow */

/**
 * Normalise the job, check for a duplicate, and add it when asked to.
 *   mode 'review': never add, just return the cleaned job
 *   mode 'auto':   add if company and title were found and it isn't a duplicate
 *   mode 'add':    add (a duplicate only with force)
 */
function process_(raw, opts) {
  var run = function () {
    var t = load_();
    var today = isoDate_(opts.today) || Utilities.formatDate(new Date(), t.timeZone, 'yyyy-MM-dd');
    var job = opts.edited ? sanitizeJob_(raw) : normalizeJob_(raw, { today: today, defaultStatus: defaultStatus_(t) });
    matchSpellings_(t, job);
    var res = {
      status: 'review',
      job: job,
      duplicate: findDuplicate_(t, job),
      notice: opts.notice || null,
      complete: !!(job.company && job.title),
    };
    var add = false;
    if (opts.mode === 'add') {
      if (!job.company && !job.title) throw new Error('Add at least a job title or a company.');
      add = !res.duplicate || opts.force;
      if (!add) res.status = 'duplicate';
    } else if (opts.mode === 'auto') {
      add = res.complete && !res.duplicate && !res.notice;
    }
    if (add) {
      res.added = writeRow_(t, job);
      res.status = 'added';
      res.recent = recent_(t);
    }
    return res;
  };
  return opts.mode === 'review' ? run() : withLock_(run);
}

/* ---------------------------------------------------- finding the table */

/** Find the target table (or plain sheet) and read its rows. */
function load_() {
  var t = locate_();
  readGrid_(t);
  return t;
}

function locate_() {
  var id = spreadsheetId_();
  var meta = sheetsApi_('get', id + '?fields=' + encodeURIComponent(
    'spreadsheetUrl,properties(timeZone),' +
    'sheets(properties(sheetId,title,gridProperties(rowCount,columnCount)),tables(tableId,name,range,columnProperties))'));
  var best = null;
  (meta.sheets || []).forEach(function (sheet) {
    (sheet.tables || []).forEach(function (table) {
      var names = [];
      (table.columnProperties || []).forEach(function (cp) { names[cp.columnIndex || 0] = cp.columnName || ''; });
      for (var i = 0; i < names.length; i++) if (names[i] === undefined) names[i] = '';
      var map = mapColumns_(names);
      var named = normKey_(table.name) === normKey_(CONFIG.TABLE_NAME);
      var looksRight = map.count >= 3 && (map.fieldCol.company !== undefined || map.fieldCol.title !== undefined);
      if (!named && !looksRight) return;
      var score = map.count + (named ? 100 : 0);
      if (!best || score > best.score) best = { score: score, sheet: sheet, table: table };
    });
  });
  var t = best ? tableTarget_(best.sheet, best.table) : plainSheetTarget_(id, meta.sheets || []);
  t.spreadsheetId = id;
  t.spreadsheetUrl = meta.spreadsheetUrl || 'https://docs.google.com/spreadsheets/d/' + id + '/edit';
  t.timeZone = (meta.properties && meta.properties.timeZone) || Session.getScriptTimeZone();
  return t;
}

/** Note: the API leaves out zero values, so a missing index or sheetId means 0. */
function tableTarget_(sheet, table) {
  var props = sheet.properties || {};
  var r = table.range || {};
  var t = {
    kind: 'table',
    tableId: table.tableId,
    tableName: table.name || '',
    sheetId: props.sheetId || 0,
    sheetName: props.title || '',
    rowCount: (props.gridProperties && props.gridProperties.rowCount) || 1000,
    headerRow: r.startRowIndex || 0,
    endRow: r.endRowIndex || 1,
    firstCol: r.startColumnIndex || 0,
    width: (r.endColumnIndex || 0) - (r.startColumnIndex || 0),
    columns: [],
  };
  for (var i = 0; i < t.width; i++) t.columns.push({ name: '', type: '', options: [], field: '' });
  (table.columnProperties || []).forEach(function (cp) {
    var col = t.columns[cp.columnIndex || 0];
    if (!col) return;
    col.name = cp.columnName || '';
    col.type = cp.columnType || '';
    var cond = cp.dataValidationRule && cp.dataValidationRule.condition;
    col.options = ((cond && cond.values) || []).map(function (v) { return v.userEnteredValue; }).filter(Boolean);
  });
  return t;
}

/** No matching Table: fall back to a sheet whose first row has the headers. */
function plainSheetTarget_(id, sheets) {
  var fail = function () {
    return new Error('Couldn’t find your job table. Add a Table named "' + CONFIG.TABLE_NAME +
      '" (or a header row) with columns like Company, Job Title and Job Posting Link, or change TABLE_NAME in Code.gs.');
  };
  if (!sheets.length) throw fail();
  var res = sheetsApi_('post', id + ':getByDataFilter?fields=' + encodeURIComponent('sheets(properties(sheetId),data(rowData(values(formattedValue))))'), {
    dataFilters: sheets.map(function (s) {
      var p = s.properties || {};
      var cols = Math.min((p.gridProperties && p.gridProperties.columnCount) || 26, 50);
      return { gridRange: { sheetId: p.sheetId || 0, startRowIndex: 0, endRowIndex: 1, startColumnIndex: 0, endColumnIndex: cols } };
    }),
    includeGridData: true,
  });
  var best = null;
  (res.sheets || []).forEach(function (s) {
    var data = (s.data || [])[0] || {};
    var values = ((data.rowData || [])[0] || {}).values || [];
    var names = values.map(function (v) { return v.formattedValue || ''; });
    var map = mapColumns_(names);
    if (map.count < 3 || (map.fieldCol.company === undefined && map.fieldCol.title === undefined)) return;
    if (!best || map.count > best.count) best = { sheetId: (s.properties && s.properties.sheetId) || 0, names: names, count: map.count };
  });
  if (!best) throw fail();
  var sheet = sheets.filter(function (s) { return ((s.properties && s.properties.sheetId) || 0) === best.sheetId; })[0];
  var props = sheet.properties || {};
  var width = best.names.length;
  while (width && !best.names[width - 1]) width--;
  var rowCount = (props.gridProperties && props.gridProperties.rowCount) || 1000;
  return {
    kind: 'sheet',
    sheetId: best.sheetId,
    sheetName: props.title || '',
    rowCount: rowCount,
    headerRow: 0,
    endRow: rowCount,
    firstCol: 0,
    width: width,
    columns: best.names.slice(0, width).map(function (n) { return { name: n, type: '', options: [], field: '' }; }),
  };
}

/** Read the header and rows of the target, then map columns to fields. */
function readGrid_(t) {
  var fields = 'sheets(data(startRow,startColumn,rowData(values(formattedValue,hyperlink,effectiveValue,' +
    'userEnteredFormat(numberFormat),effectiveFormat(numberFormat)))))';
  var res = sheetsApi_('post', t.spreadsheetId + ':getByDataFilter?fields=' + encodeURIComponent(fields), {
    dataFilters: [{ gridRange: {
      sheetId: t.sheetId,
      startRowIndex: t.headerRow, endRowIndex: Math.max(t.endRow, t.headerRow + 1),
      startColumnIndex: t.firstCol, endColumnIndex: t.firstCol + t.width,
    } }],
    includeGridData: true,
  });
  var grid = (((res.sheets || [])[0] || {}).data || [])[0] || {};
  var startRow = grid.startRow || t.headerRow;
  var colShift = t.firstCol - (grid.startColumn || t.firstCol);
  var rows = (grid.rowData || []).map(function (rd, r) {
    var values = rd.values || [];
    var cells = [];
    for (var c = 0; c < t.width; c++) {
      var v = values[c + colShift] || {};
      cells.push({
        text: v.formattedValue === undefined ? '' : String(v.formattedValue),
        link: v.hyperlink || '',
        isNum: !!(v.effectiveValue && v.effectiveValue.numberValue !== undefined),
        fmt: (v.userEnteredFormat && v.userEnteredFormat.numberFormat) || (v.effectiveFormat && v.effectiveFormat.numberFormat) || null,
      });
    }
    return { index: startRow + r, cells: cells };
  });
  var header = rows[0] && rows[0].index === t.headerRow ? rows.shift() : null;
  t.columns.forEach(function (col, i) { if (!col.name && header) col.name = header.cells[i].text; });
  var map = mapColumns_(t.columns.map(function (c) { return c.name; }));
  t.fieldCol = map.fieldCol;
  t.columns.forEach(function (col) { col.field = ''; });
  Object.keys(map.fieldCol).forEach(function (f) { t.columns[map.fieldCol[f]].field = f; });
  if (map.fieldCol.company === undefined && map.fieldCol.title === undefined) {
    throw new Error('The table "' + (t.tableName || t.sheetName) + '" has no Company or Job Title column.');
  }
  t.rows = rows.filter(function (row) { return row.cells.some(function (cell) { return cell.text !== ''; }); });
  t.lastDataIdx = t.rows.length ? t.rows[t.rows.length - 1].index : t.headerRow;
}

/* ------------------------------------------------------------ writing */

function writeRow_(t, job) {
  var cells = t.columns.map(function (col) { return cellFor_(col, job); });
  var requests = [];
  var rowIndex;
  var mode;
  if (t.kind === 'table' && t.lastDataIdx + 1 >= t.endRow) {
    mode = 'append';
    rowIndex = t.endRow;
    if (t.endRow >= t.rowCount) requests.push({ appendDimension: { sheetId: t.sheetId, dimension: 'ROWS', length: 1 } });
    requests.push({ appendCells: { tableId: t.tableId, rows: [{ values: cells }], fields: CELL_FIELDS_ } });
  } else {
    /* a table with empty rows at the bottom: fill the first one; plain sheet: next row */
    mode = t.kind === 'table' ? 'fill' : 'sheet';
    rowIndex = t.lastDataIdx + 1;
    if (rowIndex >= t.rowCount) requests.push({ appendDimension: { sheetId: t.sheetId, dimension: 'ROWS', length: rowIndex - t.rowCount + 1 } });
    requests.push({ updateCells: { start: { sheetId: t.sheetId, rowIndex: rowIndex, columnIndex: t.firstCol }, rows: [{ values: cells }], fields: CELL_FIELDS_ } });
  }
  /* date cells get the same date format as the rows above (e.g. 2026-11-28) */
  Object.keys(DATE_FIELDS_).forEach(function (f) {
    var c = t.fieldCol[f];
    if (c === undefined || !cells[c].userEnteredValue || cells[c].userEnteredValue.numberValue === undefined) return;
    requests.push({ repeatCell: {
      range: { sheetId: t.sheetId, startRowIndex: rowIndex, endRowIndex: rowIndex + 1, startColumnIndex: t.firstCol + c, endColumnIndex: t.firstCol + c + 1 },
      cell: { userEnteredFormat: { numberFormat: dateFormat_(t, c) } },
      fields: 'userEnteredFormat.numberFormat',
    } });
  });
  sheetsApi_('post', t.spreadsheetId + ':batchUpdate', { requests: requests });

  var newRow = {
    index: rowIndex,
    cells: t.columns.map(function (col) {
      var v = col.field ? job[col.field] : '';
      return { text: v ? String(v) : '', link: col.field === 'link' ? job.link : '' };
    }),
  };
  if (mode === 'append') t.endRow++;
  t.rows.push(newRow);
  t.lastDataIdx = rowIndex;
  return {
    row: rowIndex + 1,
    rowUrl: sheetUrl_(t) + '&range=' + colLetter_(t.firstCol) + (rowIndex + 1),
    undo: { sheetId: t.sheetId, rowIndex: rowIndex, key: rowKey_(t, newRow), mode: mode },
  };
}

/** One cell of the new row. Text is written as plain text (never as a formula). */
function cellFor_(col, job) {
  var v = col.field ? job[col.field] : '';
  if (v === undefined || v === null || v === '') return {};
  if (DATE_FIELDS_[col.field]) {
    var serial = col.type === 'TEXT' ? null : dateSerial_(isoDate_(v));
    return serial === null ? { userEnteredValue: { stringValue: String(v) } } : { userEnteredValue: { numberValue: serial } };
  }
  v = String(v);
  if (col.field === 'link' && /^https?:\/\/\S+$/i.test(v)) {
    return { userEnteredValue: { stringValue: v }, textFormatRuns: [{ startIndex: 0, format: { link: { uri: v } } }] };
  }
  return { userEnteredValue: { stringValue: v } };
}

function dateFormat_(t, c) {
  for (var i = t.rows.length - 1; i >= 0; i--) {
    var cell = t.rows[i].cells[c];
    if (cell && cell.isNum && cell.fmt && /^DATE/.test(cell.fmt.type || '')) {
      return cell.fmt.pattern ? { type: cell.fmt.type, pattern: cell.fmt.pattern } : { type: cell.fmt.type };
    }
  }
  return { type: 'DATE', pattern: 'yyyy-mm-dd' };
}

/* ------------------------------------------------------------ row helpers */

function rowSummary_(t, row) {
  var get = function (f) { var c = t.fieldCol[f]; return c === undefined ? '' : row.cells[c].text; };
  var linkCell = t.fieldCol.link === undefined ? null : row.cells[t.fieldCol.link];
  var link = linkCell ? (linkCell.link || (/^https?:\/\//i.test(linkCell.text) ? linkCell.text : '')) : '';
  return {
    row: row.index + 1,
    company: get('company'),
    title: get('title'),
    status: get('status'),
    dateApplied: get('dateApplied'),
    source: get('source'),
    link: link,
  };
}

/** What identifies a row: its job link, or title + company when there's no link. */
function rowKey_(t, row) {
  var c = t.fieldCol.link === undefined ? null : row.cells[t.fieldCol.link];
  var link = c ? (c.link || c.text) : '';
  var key = link ? jobKey_(link) : '';
  if (key) return key;
  var s = rowSummary_(t, row);
  return s.title || s.company ? 'row:' + normKey_(s.title) + '|' + normKey_(s.company) : '';
}

function findDuplicate_(t, job) {
  if (!job.link || t.fieldCol.link === undefined) return null;
  var key = jobKey_(job.link);
  if (!key) return null;
  for (var i = 0; i < t.rows.length; i++) {
    var c = t.rows[i].cells[t.fieldCol.link];
    var link = c && (c.link || c.text);
    if (link && jobKey_(link) === key) return rowSummary_(t, t.rows[i]);
  }
  return null;
}

function recent_(t) {
  return t.rows.slice(-CONFIG.RECENT_ROWS).reverse().map(function (r) { return rowSummary_(t, r); });
}

function columnValues_(t, field) {
  var c = t.fieldCol[field];
  if (c === undefined) return [];
  return t.rows.map(function (r) { return r.cells[c].text; }).filter(Boolean);
}

/** Use the sheet's own spelling for Source and Status ("Jobstreet", not "JobStreet"). */
function matchSpellings_(t, job) {
  ['source', 'status'].forEach(function (f) {
    var c = t.fieldCol[f];
    if (c === undefined || !job[f]) return;
    var key = normKey_(job[f]);
    var candidates = t.columns[c].options.concat(columnValues_(t, f));
    for (var i = 0; i < candidates.length; i++) {
      if (normKey_(candidates[i]) === key) { job[f] = candidates[i]; return; }
    }
  });
}

function defaultStatus_(t) {
  var c = t.fieldCol.status;
  var options = c === undefined ? [] : t.columns[c].options;
  if (!options.length) return CONFIG.DEFAULT_STATUS;
  var key = normKey_(CONFIG.DEFAULT_STATUS);
  for (var i = 0; i < options.length; i++) if (normKey_(options[i]) === key) return options[i];
  return options[0];
}

/* ---------------------------------------------------------------- plumbing */

function spreadsheetId_() {
  var id = CONFIG.SPREADSHEET_ID || PropertiesService.getScriptProperties().getProperty('SPREADSHEET_ID');
  if (id) return id;
  var ss = SpreadsheetApp.getActiveSpreadsheet();
  if (!ss) throw new Error('This script isn’t attached to a spreadsheet. Create it from your sheet (Extensions > Apps Script) or set SPREADSHEET_ID in Code.gs.');
  return ss.getId();
}

/** Call the Google Sheets REST API as the script owner. */
function sheetsApi_(method, path, body) {
  var options = {
    method: method,
    muteHttpExceptions: true,
    headers: { Authorization: 'Bearer ' + ScriptApp.getOAuthToken() },
  };
  if (body) {
    options.contentType = 'application/json';
    options.payload = JSON.stringify(body);
  }
  var res = UrlFetchApp.fetch('https://sheets.googleapis.com/v4/spreadsheets/' + path, options);
  var code = res.getResponseCode();
  var text = res.getContentText();
  if (code >= 300) {
    var msg = text;
    try { msg = JSON.parse(text).error.message; } catch (e) { /* keep raw text */ }
    if (/has not been used|SERVICE_DISABLED|is disabled/i.test(msg)) {
      msg = 'The Google Sheets API is off for this script. In the Apps Script editor, click Services (+), add "Google Sheets API", then try again.';
    }
    throw new Error('Google Sheets: ' + msg);
  }
  return text ? JSON.parse(text) : {};
}

/** Fetch a job page from a site that allows it. */
function fetchPage_(url) {
  try {
    var res = UrlFetchApp.fetch(url, {
      muteHttpExceptions: true,
      followRedirects: true,
      headers: { Accept: 'text/html,application/xhtml+xml;q=0.9,*/*;q=0.8', 'Accept-Language': 'en-US,en;q=0.9' },
    });
    var code = res.getResponseCode();
    var html = res.getContentText();
    if (looksBlocked_(code, res.getAllHeaders(), html)) return { blocked: true };
    if (code >= 400) return { error: 'The site answered with an error (HTTP ' + code + ').' };
    return { html: html };
  } catch (e) {
    return { error: 'Couldn’t open that page (' + e.message + ').' };
  }
}

function withLock_(fn) {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw new Error('The sheet is busy. Try again in a moment.');
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

/** The Track job code without indentation, since it travels inside a bookmark URL. */
function bookmarkletSource_() {
  /* Omit standalone comment blocks to keep the bookmark URL compact. */
  return trackJobBookmarklet_.toString().replace(/^[ \t]*\/\*[\s\S]*?\*\/[ \t]*(?:\r?\n|$)/gm, '')
    /* line breaks after these never matter in JavaScript */
    .replace(/^[ \t]+/gm, '').replace(/([;{}(,]|&&|\|\|)[\r\n]+/g, '$1');
}

function appUrl_() {
  var url = PropertiesService.getScriptProperties().getProperty('APP_URL');
  if (url) return url;
  try { return ScriptApp.getService().getUrl() || ''; } catch (e) { return ''; }
}

function parseJsonParam_(s) {
  if (!s || String(s).length > 20000) return null;
  try {
    var v = JSON.parse(s);
    return v && typeof v === 'object' && !Array.isArray(v) ? v : null;
  } catch (e) {
    return null;
  }
}

function sheetUrl_(t) {
  return t.spreadsheetUrl.replace(/\/edit.*$/, '') + '/edit#gid=' + t.sheetId;
}

function colLetter_(n) {
  var s = '';
  for (n += 1; n > 0; n = Math.floor((n - 1) / 26)) s = String.fromCharCode(65 + ((n - 1) % 26)) + s;
  return s;
}

function uniq_(list) {
  var seen = {};
  return list.filter(function (x) {
    var k = normKey_(x);
    if (!k || seen[k]) return false;
    seen[k] = true;
    return true;
  });
}
