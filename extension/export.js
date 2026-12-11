/**
 * Jobsave extension: export (CSV, Excel, rows to paste into Google Sheets) and CSV import.
 * Pure functions; uses JT_FIELDS (store.js) and job.js helpers.
 */

/** Text a spreadsheet will show as text, never run as a formula (=, +, @, or -letters). */
function jtSafeText(v) {
  var s = String(v == null ? '' : v);
  return /^[=+@\t\r]/.test(s) || /^-[^\d\s.]/.test(s) ? "'" + s : s;
}

/* the favorite mark: a column after the table's in CSV and Excel downloads, "Yes" on favorites */
var JT_FAVORITE_COLUMN = { key: 'favorite', label: 'Favorite', type: 'flag' };

/** A job's value in a column, as text. */
function jtCellValue(job, f) {
  if (f.type === 'flag') return job[f.key] ? 'Yes' : '';
  return String(job[f.key] || '');
}

/** `fields` are the columns, in order (the page passes the table's); without it, the original sheet's. */
function jtCsv(jobs, fields) {
  fields = fields || JT_FIELDS;
  var rows = [fields.map(function (f) { return f.label; })].concat(jobs.map(function (j) {
    return fields.map(function (f) { return jtCellValue(j, f); });
  }));
  var cell = function (v) {
    var s = jtSafeText(v);
    return /[",\r\n]/.test(s) ? '"' + s.replace(/"/g, '""') + '"' : s;
  };
  /* the byte-order mark makes Excel read ₱ and other non-English text correctly */
  return '﻿' + rows.map(function (r) { return r.map(cell).join(','); }).join('\r\n') + '\r\n';
}

/** The column headings, then a row per job, separated by tabs: paste straight into a Google Sheet. `fields` as for jtCsv. */
function jtRowsForSheets(jobs, fields) {
  fields = fields || JT_FIELDS;
  var headings = fields.map(function (f) { return f.label; }).join('\t');
  return [headings].concat(jobs.map(function (j) {
    return fields.map(function (f) { return jtSafeText(jtCellValue(j, f)).replace(/[\t\r\n]+/g, ' '); }).join('\t');
  })).join('\n');
}

/* ------------------------------------------------------------- import */

/** RFC 4180 CSV (also tab- or semicolon-separated); returns rows of cells. */
function jtParseCsv(text) {
  text = String(text || '').replace(/^﻿/, '');
  var first = text.split(/\r?\n/, 1)[0];
  var count = function (ch) { return first.split(ch).length - 1; };
  var delim = count('\t') > count(',') ? '\t' : count(';') > count(',') ? ';' : ',';
  var rows = [];
  var row = [];
  var cell = '';
  var quoted = false;
  for (var i = 0; i < text.length; i++) {
    var ch = text[i];
    if (quoted) {
      if (ch === '"' && text[i + 1] === '"') { cell += '"'; i++; }
      else if (ch === '"') quoted = false;
      else cell += ch;
    } else if (ch === '"' && cell === '') {
      quoted = true;
    } else if (ch === delim) {
      row.push(cell);
      cell = '';
    } else if (ch === '\n' || ch === '\r') {
      if (ch === '\r' && text[i + 1] === '\n') i++;
      row.push(cell);
      rows.push(row);
      row = [];
      cell = '';
    } else {
      cell += ch;
    }
  }
  if (cell !== '' || row.length) { row.push(cell); rows.push(row); }
  return rows.filter(function (r) { return r.some(function (c) { return c.trim() !== ''; }); });
}

/** "2026-11-28", "11/28/2026", "28/11/2026", "Nov 28, 2026" -> "2026-11-28" (anything else is kept as typed). */
function jtImportDate(s) {
  s = String(s || '').trim();
  if (!s || isoDate_(s)) return s;
  var pad = function (n) { return (n < 10 ? '0' : '') + n; };
  var m = /^(\d{1,2})[\/.-](\d{1,2})[\/.-](\d{4})$/.exec(s);
  if (m) {
    var a = +m[1];
    var b = +m[2];
    var iso = m[3] + '-' + pad(a > 12 ? b : a) + '-' + pad(a > 12 ? a : b);
    return isoDate_(iso) || s;
  }
  var t = /[a-z]/i.test(s) ? Date.parse(s) : NaN;
  if (!isNaN(t)) {
    var d = new Date(t);
    return isoDate_(d.getFullYear() + '-' + pad(d.getMonth() + 1) + '-' + pad(d.getDate())) || s;
  }
  return s;
}

/**
 * Jobs from a CSV export (e.g. Google Sheets: File > Download > CSV). Columns are
 * matched by header name, like the sheet connection does.
 */
function jtJobsFromCsv(text) {
  var rows = jtParseCsv(text);
  if (!rows.length) return { jobs: [], error: 'That file is empty.' };
  var map = mapColumns_(rows[0]);
  if (map.fieldCol.company === undefined && map.fieldCol.title === undefined) {
    return { jobs: [], error: 'Couldn’t find a Company or Job Title column in the first row of that file.' };
  }
  /* a Favorite column (Download CSV writes one) marks favorites with Yes */
  var favorite = -1;
  rows[0].forEach(function (name, i) {
    if (favorite < 0 && /^(favou?rites?|starred|pinned)$/.test(String(name).toLowerCase().replace(/[^a-z]/g, ''))) favorite = i;
  });
  var jobs = rows.slice(1).map(function (r) {
    var job = {};
    Object.keys(map.fieldCol).forEach(function (f) {
      job[f] = String(r[map.fieldCol[f]] || '').replace(/^'(?=[=+\-@])/, '').trim();
    });
    job.dateApplied = jtImportDate(job.dateApplied);
    job.interviewDate = jtImportDate(job.interviewDate);
    if (job.workSetup) job.workSetup = workSetup_(job.workSetup) || job.workSetup; /* "WFH" is Remote */
    if (favorite >= 0 && /^(yes|y|true|1|x|★)$/i.test(String(r[favorite] || '').trim())) job.favorite = true;
    return job;
  }).filter(function (j) { return j.company || j.title || j.link; });
  return { jobs: jobs, columns: Object.keys(map.fieldCol).length + (favorite >= 0 ? 1 : 0) };
}

/* -------------------------------------------------------------- Excel */

/** A one-sheet .xlsx workbook (bytes), with real dates, a bold frozen header and a filter. `fields` as for jtCsv. */
function jtXlsx(jobs, sheetName, fields) {
  fields = fields || JT_FIELDS;
  sheetName = String(sheetName || 'Job Updates').replace(/[\\\/?*\[\]:]/g, ' ').slice(0, 31);
  var esc = function (s) {
    return String(s).replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, '')
      .replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
  };
  var col = function (i) { return String.fromCharCode(65 + i); };
  var widths = { company: 32, title: 30, source: 12, link: 40, salary: 22, dateApplied: 13, status: 22, contactPerson: 20, contactEmail: 28, interviewDate: 14, notes: 40, workSetup: 13, favorite: 10 };
  var last = col(fields.length - 1);
  var rows = [];
  rows.push('<row r="1">' + fields.map(function (f, i) {
    return '<c r="' + col(i) + '1" t="inlineStr" s="1"><is><t>' + esc(f.label) + '</t></is></c>';
  }).join('') + '</row>');
  jobs.forEach(function (job, n) {
    var r = n + 2;
    rows.push('<row r="' + r + '">' + fields.map(function (f, i) {
      var v = jtCellValue(job, f);
      var ref = col(i) + r;
      if (!v) return '';
      var serial = f.type === 'date' ? dateSerial_(isoDate_(v)) : null;
      if (serial !== null) return '<c r="' + ref + '" s="2"><v>' + serial + '</v></c>';
      if (f.type === 'link' && /^https?:\/\/[^"\s]+$/i.test(v) && v.length < 250) {
        return '<c r="' + ref + '" t="str" s="3"><f>HYPERLINK("' + esc(v) + '")</f><v>' + esc(v) + '</v></c>';
      }
      return '<c r="' + ref + '" t="inlineStr"><is><t xml:space="preserve">' + esc(v) + '</t></is></c>';
    }).join('') + '</row>');
  });
  var range = 'A1:' + last + (jobs.length + 1);
  var files = {
    '[Content_Types].xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
      '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/>' +
      '<Default Extension="xml" ContentType="application/xml"/>' +
      '<Override PartName="/xl/workbook.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet.main+xml"/>' +
      '<Override PartName="/xl/worksheets/sheet1.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.worksheet+xml"/>' +
      '<Override PartName="/xl/styles.xml" ContentType="application/vnd.openxmlformats-officedocument.spreadsheetml.styles+xml"/>' +
      '</Types>',
    '_rels/.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/officeDocument" Target="xl/workbook.xml"/>' +
      '</Relationships>',
    'xl/workbook.xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
      '<sheets><sheet name="' + esc(sheetName) + '" sheetId="1" r:id="rId1"/></sheets>' +
      '<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">\'' + esc(sheetName.replace(/'/g, "''")) + '\'!$A$1:$' + last + '$' + (jobs.length + 1) + '</definedName></definedNames>' +
      '</workbook>',
    'xl/_rels/workbook.xml.rels': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
      '<Relationship Id="rId1" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/worksheet" Target="worksheets/sheet1.xml"/>' +
      '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/officeDocument/2006/relationships/styles" Target="styles.xml"/>' +
      '</Relationships>',
    'xl/styles.xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<numFmts count="1"><numFmt numFmtId="164" formatCode="yyyy-mm-dd"/></numFmts>' +
      '<fonts count="3"><font><sz val="11"/><name val="Calibri"/></font><font><b/><sz val="11"/><name val="Calibri"/></font>' +
      '<font><u/><sz val="11"/><color rgb="FF1155CC"/><name val="Calibri"/></font></fonts>' +
      '<fills count="2"><fill><patternFill patternType="none"/></fill><fill><patternFill patternType="gray125"/></fill></fills>' +
      '<borders count="1"><border><left/><right/><top/><bottom/><diagonal/></border></borders>' +
      '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"/></cellStyleXfs>' +
      '<cellXfs count="4"><xf numFmtId="0" fontId="0" fillId="0" borderId="0" xfId="0"/>' +
      '<xf numFmtId="0" fontId="1" fillId="0" borderId="0" xfId="0" applyFont="1"/>' +
      '<xf numFmtId="164" fontId="0" fillId="0" borderId="0" xfId="0" applyNumberFormat="1"/>' +
      '<xf numFmtId="0" fontId="2" fillId="0" borderId="0" xfId="0" applyFont="1"/></cellXfs>' +
      '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
      '</styleSheet>',
    'xl/worksheets/sheet1.xml': '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>' +
      '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
      '<sheetViews><sheetView workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/></sheetView></sheetViews>' +
      '<cols>' + fields.map(function (f, i) { return '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + (widths[f.key] || 16) + '" customWidth="1"/>'; }).join('') + '</cols>' +
      '<sheetData>' + rows.join('') + '</sheetData>' +
      '<autoFilter ref="' + range + '"/>' +
      '</worksheet>',
  };
  return jtZip(files);
}

/** A .zip (no compression) from { path: text }. */
function jtZip(files) {
  var enc = new TextEncoder();
  var crcTable = jtZip.table || (jtZip.table = (function () {
    var t = new Uint32Array(256);
    for (var n = 0; n < 256; n++) {
      var c = n;
      for (var k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
      t[n] = c >>> 0;
    }
    return t;
  })());
  var crc32 = function (bytes) {
    var c = 0xffffffff;
    for (var i = 0; i < bytes.length; i++) c = crcTable[(c ^ bytes[i]) & 0xff] ^ (c >>> 8);
    return (c ^ 0xffffffff) >>> 0;
  };
  var now = new Date();
  var dosTime = (now.getHours() << 11) | (now.getMinutes() << 5) | (now.getSeconds() >> 1);
  var dosDate = ((now.getFullYear() - 1980) << 9) | ((now.getMonth() + 1) << 5) | now.getDate();
  var parts = [];
  var central = [];
  var offset = 0;
  Object.keys(files).forEach(function (name) {
    var nameBytes = enc.encode(name);
    var data = enc.encode(files[name]);
    var crc = crc32(data);
    var local = new DataView(new ArrayBuffer(30));
    local.setUint32(0, 0x04034b50, true);
    local.setUint16(4, 20, true);
    local.setUint16(6, 0x0800, true);
    local.setUint16(8, 0, true);
    local.setUint16(10, dosTime, true);
    local.setUint16(12, dosDate, true);
    local.setUint32(14, crc, true);
    local.setUint32(18, data.length, true);
    local.setUint32(22, data.length, true);
    local.setUint16(26, nameBytes.length, true);
    local.setUint16(28, 0, true);
    var head = new DataView(new ArrayBuffer(46));
    head.setUint32(0, 0x02014b50, true);
    head.setUint16(4, 20, true);
    head.setUint16(6, 20, true);
    head.setUint16(8, 0x0800, true);
    head.setUint16(10, 0, true);
    head.setUint16(12, dosTime, true);
    head.setUint16(14, dosDate, true);
    head.setUint32(16, crc, true);
    head.setUint32(20, data.length, true);
    head.setUint32(24, data.length, true);
    head.setUint16(28, nameBytes.length, true);
    head.setUint32(42, offset, true);
    parts.push(new Uint8Array(local.buffer), nameBytes, data);
    central.push(new Uint8Array(head.buffer), nameBytes);
    offset += 30 + nameBytes.length + data.length;
  });
  var centralSize = central.reduce(function (s, p) { return s + p.length; }, 0);
  var end = new DataView(new ArrayBuffer(22));
  end.setUint32(0, 0x06054b50, true);
  end.setUint16(8, Object.keys(files).length, true);
  end.setUint16(10, Object.keys(files).length, true);
  end.setUint32(12, centralSize, true);
  end.setUint32(16, offset, true);
  var all = parts.concat(central, [new Uint8Array(end.buffer)]);
  var out = new Uint8Array(all.reduce(function (s, p) { return s + p.length; }, 0));
  var at = 0;
  all.forEach(function (p) { out.set(p, at); at += p.length; });
  return out;
}
