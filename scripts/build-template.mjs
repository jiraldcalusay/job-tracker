/**
 * Builds the free spreadsheet template the website offers (docs/job-application-tracker-template.html):
 * docs/assets/job-application-tracker-template.xlsx, for Excel and Google Sheets. Plain Node, no packages.
 * Run: npm run build:template    (a path after it writes the file there instead; test/website.test.mjs does)
 *
 * The headings, their order, the statuses and the labels' colors are read from the extension, so Jobsave's
 * Import CSV understands a CSV saved from the template, and the two look alike.
 */
import fs from 'node:fs';
import path from 'node:path';
import vm from 'node:vm';
import { fileURLToPath } from 'node:url';
import { zip } from './zip.mjs';

const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.resolve(process.argv[2] || path.join(ROOT, 'docs', 'assets', 'job-application-tracker-template.xlsx'));
const read = (f) => fs.readFileSync(path.join(ROOT, 'extension', f), 'utf8');

/* ------------------------------------------------------ from the extension */

const store = vm.createContext({});
vm.runInContext(read('store.js'), store, { filename: 'extension/store.js' });
const STATUSES = Array.from(store.JT_STATUSES);
const order = JSON.parse(/const DEFAULT_ORDER = (\[[^\]]+\]);/.exec(read('app.js'))[1].replace(/,\s*\]/, ']'));
const COLUMNS = order.map((key) => store.JT_FIELDS.find((f) => f.key === key));
if (COLUMNS.length !== store.JT_FIELDS.length || COLUMNS.some((f) => !f)) throw new Error('DEFAULT_ORDER (app.js) and JT_FIELDS (store.js) differ.');

/** A status label's colors, from the light theme in base.css. */
const css = read('base.css');
const TONES = { amber: 'amber', blue: 'blue', indigo: 'violet', pink: 'pink', cyan: 'cyan', offer: 'offer', red: 'red', gray: 'gray' };
const colors = (tone) => {
  const m = new RegExp('--' + TONES[tone] + '-bg: #([0-9a-f]{6}); --' + TONES[tone] + '-text: #([0-9a-f]{6});').exec(css);
  if (!m) throw new Error('No colors for ' + tone + ' in base.css.');
  return { bg: m[1].toUpperCase(), text: m[2].toUpperCase() };
};

/* ------------------------------------------------------------ what's in it */

const LAST = 1001; /* the last row with lists, colors and date formats: room for a thousand jobs */
const ROW_HEIGHT = 21;
const FOLLOW_UP_DAYS = 14;
const WIDTHS = { company: 26, title: 32, status: 22, dateApplied: 15, interviewDate: 15, salary: 22, workSetup: 13, source: 16, link: 38, contactPerson: 19, contactEmail: 27, notes: 48 };
const SOURCES = ['Jobstreet', 'Indeed', 'LinkedIn', 'Kalibrr', 'OnlineJobs.ph', 'Company website', 'Referral'];
const EXAMPLES = [
  { company: 'Northwind Analytics', title: 'Data Analyst', status: 'Interview scheduled', dateApplied: '2026-12-21', interviewDate: '2027-01-06',
    salary: '₱35,000 – ₱45,000', workSetup: 'Hybrid', source: 'Jobstreet', link: 'https://example.com/jobs/data-analyst',
    contactPerson: 'Maria Santos', contactEmail: 'careers@example.com', notes: 'Example: type over this row with a job of your own' },
  { company: 'Globex', title: 'Customer Service Representative', status: 'Waiting for response', dateApplied: '2026-12-22',
    salary: '₱25,000 – ₱30,000', workSetup: 'On-site', source: 'Indeed', link: 'https://example.com/jobs/customer-service', notes: 'Example: type over this one too' },
  { company: 'Initech', title: 'Virtual Assistant', status: 'Applied', dateApplied: '2026-12-23',
    salary: '$5 – $8 per hour', workSetup: 'Remote', source: 'OnlineJobs.ph', link: 'https://example.com/jobs/virtual-assistant', notes: 'Example: and this one' },
];
/* the day the counts kept in the file were worked out; Excel and Google Sheets work them out again on opening */
const AS_OF = '2026-12-24';
const MEANINGS = {
  'To apply': 'You want to apply to it.',
  Applying: 'You’ve started the application.',
  Applied: 'You’ve sent it.',
  'Waiting for response': 'You expect to hear back, for example after a test or a call.',
  'Interview scheduled': 'There’s a date: put it in Interview Date.',
  Interviewed: 'It’s done, and you’re waiting for the result.',
  Offer: 'They’ve offered you the job.',
  Rejected: 'They’ve said no.',
  Withdrawn: 'You’ve taken yourself out.',
};
const STORE_LINK = 'https://chromewebstore.google.com/detail/jobsave-automatic-job-tra/epfkolfaddiipikcopmdjjncmgbghnbp' +
  '?utm_source=template&utm_medium=spreadsheet&utm_campaign=launch';

/* ----------------------------------------------------------------- styles */

const INK = '171717';
const MUTED = '5C5C5C';
const LINE = 'DEDEDE';
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');
const argb = (hex) => 'FF' + hex;

/* each different font, fill, border and cell format is written once; a style is its place in the list */
const lists = { font: [], fill: ['<fill><patternFill patternType="none"/></fill>', '<fill><patternFill patternType="gray125"/></fill>'], border: ['<border><left/><right/><top/><bottom/><diagonal/></border>'], xf: [] };
const once = (list, xml) => { const i = list.indexOf(xml); return i >= 0 ? i : list.push(xml) - 1; };
const DATE_FORMAT = 164; /* Jan 5, 2027, with English month names on any computer, so Import CSV reads them */
function style({ size = 10, bold = false, color = INK, underline = false, bg = '', line = false, format = 0, align = 'left', wrap = false, indent = false } = {}) {
  const font = once(lists.font, '<font>' + (bold ? '<b/>' : '') + (underline ? '<u/>' : '') + '<sz val="' + size + '"/><color rgb="' + argb(color) + '"/><name val="Arial"/><family val="2"/></font>');
  const fill = bg ? once(lists.fill, '<fill><patternFill patternType="solid"><fgColor rgb="' + argb(bg) + '"/><bgColor indexed="64"/></patternFill></fill>') : 0;
  const border = line ? once(lists.border, '<border><left/><right/><top/><bottom style="thin"><color rgb="' + argb(LINE) + '"/></bottom><diagonal/></border>') : 0;
  return once(lists.xf, '<xf numFmtId="' + format + '" fontId="' + font + '" fillId="' + fill + '" borderId="' + border + '" xfId="0" applyNumberFormat="1" applyFont="1" applyFill="1" applyBorder="1" applyAlignment="1">' +
    '<alignment horizontal="' + align + '" vertical="center"' + (wrap ? ' wrapText="1"' : '') + (indent ? ' indent="1"' : '') + '/></xf>');
}
const S = {
  /* the Applications sheet: no indents, which don't shrink with the sheet when it's printed on one page */
  text: style(), /* the first one is every empty cell's */
  head: style({ bold: true, bg: 'F4F4F5', line: true }),
  date: style({ format: DATE_FORMAT }),
  /* the other two */
  headIn: style({ bold: true, bg: 'F4F4F5', line: true, indent: true }),
  headEnd: style({ bold: true, bg: 'F4F4F5', line: true, align: 'right', indent: true }),
  title: style({ size: 16, bold: true }),
  section: style({ size: 12, bold: true }),
  muted: style({ color: MUTED }),
  note: style({ color: MUTED, wrap: true }),
  label: style({ line: true, indent: true }),
  meaning: style({ line: true }),
  count: style({ bold: true, line: true, align: 'right', format: 1, indent: true }),
  percent: style({ bold: true, line: true, align: 'right', format: 9, indent: true }),
  step: style({ bold: true, color: MUTED }),
  wrapped: style({ wrap: true }),
  link: style({ color: '1D4ED8', underline: true }),
};
/* colors that follow what a cell says: one per tone, and two for dates */
const tones = Object.keys(TONES);
const dxf = ({ bg, text }) => '<dxf><font><color rgb="' + argb(text) + '"/></font><fill><patternFill patternType="solid"><fgColor rgb="' + argb(bg) + '"/><bgColor rgb="' + argb(bg) + '"/></patternFill></fill></dxf>';
const STYLES = () => '<styleSheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main">' +
  '<numFmts count="1"><numFmt numFmtId="' + DATE_FORMAT + '" formatCode="[$-409]mmm\\ d\\,\\ yyyy;@"/></numFmts>' +
  '<fonts count="' + lists.font.length + '">' + lists.font.join('') + '</fonts>' +
  '<fills count="' + lists.fill.length + '">' + lists.fill.join('') + '</fills>' +
  '<borders count="' + lists.border.length + '">' + lists.border.join('') + '</borders>' +
  '<cellStyleXfs count="1"><xf numFmtId="0" fontId="0" fillId="0" borderId="0"><alignment vertical="center"/></xf></cellStyleXfs>' +
  '<cellXfs count="' + lists.xf.length + '">' + lists.xf.join('') + '</cellXfs>' +
  '<cellStyles count="1"><cellStyle name="Normal" xfId="0" builtinId="0"/></cellStyles>' +
  '<dxfs count="' + tones.length + '">' + tones.map((t) => dxf(colors(t))).join('') + '</dxfs></styleSheet>';

/* ----------------------------------------------------------------- sheets */

const letter = (i) => String.fromCharCode(65 + i);
const serial = (iso) => { const [y, m, d] = iso.split('-').map(Number); return (Date.UTC(y, m - 1, d) - Date.UTC(1899, 11, 30)) / 86400000; };
/** A cell: text, a number, or { f: formula, v: its value for now }. */
function cell(ref, value, s = S.text) {
  if (value === undefined || value === '') return '<c r="' + ref + '" s="' + s + '"/>';
  if (typeof value === 'number') return '<c r="' + ref + '" s="' + s + '"><v>' + value + '</v></c>';
  if (typeof value === 'object') return '<c r="' + ref + '" s="' + s + '"><f>' + esc(value.f) + '</f><v>' + value.v + '</v></c>';
  return '<c r="' + ref + '" s="' + s + '" t="inlineStr"><is><t xml:space="preserve">' + esc(value) + '</t></is></c>';
}
const row = (r, cells, height) => '<row r="' + r + '"' + (height ? ' ht="' + height + '" customHeight="1"' : '') + '>' + cells.join('') + '</row>';
const cols = (widths) => '<cols>' + widths.map((w, i) => '<col min="' + (i + 1) + '" max="' + (i + 1) + '" width="' + w + '" customWidth="1"/>').join('') + '</cols>';
/** Rules that color a status like the label Jobsave gives it. */
const statusColors = (range, first) => '<conditionalFormatting sqref="' + range + '">' + STATUSES.map((status, i) =>
  '<cfRule type="cellIs" dxfId="' + tones.indexOf(store.jtToneOf(status)) + '" priority="' + (first + i) + '" operator="equal"><formula>"' + esc(status) + '"</formula></cfRule>').join('') + '</conditionalFormatting>';
const sheet = ({ tab, view, widths, rows, after = '', landscape = false }) =>
  '<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="http://schemas.openxmlformats.org/officeDocument/2006/relationships">' +
  '<sheetPr>' + (tab ? '<tabColor rgb="' + argb(tab) + '"/>' : '') + '<pageSetUpPr fitToPage="1"/></sheetPr>' +
  '<sheetViews>' + view + '</sheetViews><sheetFormatPr defaultRowHeight="' + ROW_HEIGHT + '" customHeight="1"/>' +
  cols(widths) + '<sheetData>' + rows.join('') + '</sheetData>' + after +
  '<pageMargins left="0.5" right="0.5" top="0.6" bottom="0.6" header="0.3" footer="0.3"/>' +
  '<pageSetup orientation="' + (landscape ? 'landscape' : 'portrait') + '" fitToHeight="0"/></worksheet>';

const at = Object.fromEntries(COLUMNS.map((f, i) => [f.key, letter(i)]));
const range = (key) => at[key] + '2:' + at[key] + LAST;
const listOf = (items) => '<formula1>"' + esc(items.join(',')) + '"</formula1>';
/* dates to act on: no reply for two weeks (amber), an interview within a week (blue) */
const followUp = 'AND(ISNUMBER($' + at.dateApplied + '2),OR($' + at.status + '2="Applied",$' + at.status + '2="Waiting for response"),TODAY()-$' + at.dateApplied + '2>' + FOLLOW_UP_DAYS + ')';
const soon = 'AND(ISNUMBER($' + at.interviewDate + '2),$' + at.interviewDate + '2>=TODAY(),$' + at.interviewDate + '2-TODAY()<=7)';
const dateRule = (key, tone, priority, formula) => '<conditionalFormatting sqref="' + range(key) + '"><cfRule type="expression" dxfId="' + tones.indexOf(tone) + '" priority="' + priority + '"><formula>' + esc(formula) + '</formula></cfRule></conditionalFormatting>';

const applications = sheet({
  tab: '2563EB', landscape: true, widths: COLUMNS.map((f) => WIDTHS[f.key]),
  view: '<sheetView tabSelected="1" workbookViewId="0"><pane ySplit="1" topLeftCell="A2" activePane="bottomLeft" state="frozen"/><selection pane="bottomLeft" activeCell="A2" sqref="A2"/></sheetView>',
  rows: [row(1, COLUMNS.map((f, i) => cell(letter(i) + '1', f.label, S.head)), 26)].concat(Array.from({ length: LAST - 1 }, (_, n) => {
    const job = EXAMPLES[n];
    return row(n + 2, COLUMNS.map((f, i) => {
      const ref = letter(i) + (n + 2);
      if (f.type === 'date') return cell(ref, job && job[f.key] ? serial(job[f.key]) : '', S.date);
      return job ? cell(ref, job[f.key]) : '';
    }), ROW_HEIGHT);
  })),
  after: '<autoFilter ref="A1:' + letter(COLUMNS.length - 1) + LAST + '"/>' +
    statusColors(range('status'), 1) + dateRule('dateApplied', 'amber', 20, followUp) + dateRule('interviewDate', 'blue', 21, soon) +
    '<dataValidations count="4">' +
    '<dataValidation type="list" errorStyle="warning" allowBlank="1" showErrorMessage="1" errorTitle="Not in the list" error="The Summary sheet counts only the statuses in the list." sqref="' + range('status') + '">' + listOf(STATUSES) + '</dataValidation>' +
    '<dataValidation type="date" errorStyle="warning" operator="greaterThan" allowBlank="1" showErrorMessage="1" errorTitle="Not a date" error="Type a date, such as Jan 5, 2027." sqref="' + range('dateApplied') + ' ' + range('interviewDate') + '"><formula1>36526</formula1></dataValidation>' +
    '<dataValidation type="list" errorStyle="warning" allowBlank="1" showErrorMessage="1" errorTitle="Not in the list" error="The list has On-site, Remote and Hybrid." sqref="' + range('workSetup') + '">' + listOf(COLUMNS.find((f) => f.key === 'workSetup').options) + '</dataValidation>' +
    '<dataValidation type="list" allowBlank="1" sqref="' + range('source') + '">' + listOf(SOURCES) + '</dataValidation>' + /* suggestions: any other source may be typed */
    '</dataValidations>',
});

/* Summary: the statuses' counts in D and E, and what they add up to in A and B */
const ref = (key) => 'Applications!$' + at[key] + '$2:$' + at[key] + '$' + LAST;
const FIRST = 5;
const line = (status) => 'E' + (FIRST + STATUSES.indexOf(status));
const count = (test) => EXAMPLES.filter(test).length;
const today = serial(AS_OF);
const sent = line('Applied') + ':' + line('Rejected'); /* Applied to Rejected: every job sent and not withdrawn */
const replied = line('Interview scheduled') + ':' + line('Rejected');
const WAITING = ['Applied', 'Waiting for response'];
const REPLIED = ['Interview scheduled', 'Interviewed', 'Offer', 'Rejected'];
const olderThan = (status) => 'COUNTIFS(' + ref('status') + ',"' + status + '",' + ref('dateApplied') + ',"<"&TODAY()-' + FOLLOW_UP_DAYS + ')';
const figures = [
  ['Jobs on your list', { f: 'COUNTA(' + ref('company') + ')', v: EXAMPLES.length }],
  ['Applied in the last 7 days', { f: 'COUNTIFS(' + ref('dateApplied') + ',">"&TODAY()-7,' + ref('dateApplied') + ',"<="&TODAY())', v: count((j) => serial(j.dateApplied) > today - 7 && serial(j.dateApplied) <= today) }],
  ['Waiting for a reply', { f: line('Applied') + '+' + line('Waiting for response'), v: count((j) => WAITING.includes(j.status)) }],
  ['No reply for two weeks: follow up', { f: WAITING.map(olderThan).join('+'), v: count((j) => WAITING.includes(j.status) && serial(j.dateApplied) < today - FOLLOW_UP_DAYS) }],
  ['Interviews coming up', { f: 'COUNTIF(' + ref('interviewDate') + ',">="&TODAY())', v: count((j) => j.interviewDate && serial(j.interviewDate) >= today) }],
  ['Reply rate', { f: 'IF(SUM(' + sent + ')=0,0,SUM(' + replied + ')/SUM(' + sent + '))', v: count((j) => REPLIED.includes(j.status)) / count((j) => WAITING.concat(REPLIED).includes(j.status)) }, S.percent],
];
const NOTE_ROW = FIRST + figures.length + 1;
const summary = sheet({
  widths: [38, 12, 5, 26, 10],
  view: '<sheetView showGridLines="0" workbookViewId="0"><selection activeCell="A1" sqref="A1"/></sheetView>',
  rows: [
    row(1, [cell('A1', 'Summary', S.title)], 30),
    row(2, [cell('A2', 'Counts the Applications sheet by itself. There’s nothing to type here.', S.muted)]),
    row(4, [cell('A4', 'At a glance', S.headIn), cell('B4', '', S.headIn), cell('D4', 'By status', S.headIn), cell('E4', 'Jobs', S.headEnd)], 24),
    ...STATUSES.map((status, i) => {
      const r = FIRST + i;
      const cells = [];
      if (figures[i]) cells.push(cell('A' + r, figures[i][0], S.label), cell('B' + r, figures[i][1], figures[i][2] || S.count));
      if (r === NOTE_ROW) cells.push(cell('A' + r, 'Reply rate: interviews, offers and rejections, out of every job you’ve applied to (jobs you withdrew from aren’t counted).', S.note));
      cells.push(cell('D' + r, status, S.label), cell('E' + r, { f: 'COUNTIF(' + ref('status') + ',D' + r + ')', v: count((j) => j.status === status) }, S.count));
      return row(r, cells, 22);
    }),
  ],
  after: '<mergeCells count="1"><mergeCell ref="A' + NOTE_ROW + ':B' + (NOTE_ROW + 1) + '"/></mergeCells>' +
    statusColors('D' + FIRST + ':D' + (FIRST + STATUSES.length - 1), 1),
});

/* How to use: the steps, what each status means, and Jobsave */
const steps = [
  'Start on the Applications sheet. Type over the three example rows, then add a row for each job you apply to. It’s the only sheet you need to edit.',
  'Status, Work Setup and Source have a list to pick from: click the cell, then its arrow.',
  'Type dates like Jan 5, 2027. Date Applied turns amber after two weeks without a reply, so you know who to follow up with. Interview Date turns blue in the week before the interview.',
  'Paste the posting’s link, and put what matters most in Notes. Postings are often taken down before your interview.',
  'The Summary sheet does the counting.',
];
const meaningsAt = 4 + steps.length + 1;
const jobsaveAt = meaningsAt + STATUSES.length + 2;
const howTo = sheet({
  widths: [24, 104],
  view: '<sheetView showGridLines="0" workbookViewId="0"><selection activeCell="A1" sqref="A1"/></sheetView>',
  rows: [
    row(1, [cell('A1', 'How to use this tracker', S.title)], 30),
    ...steps.map((text, i) => row(3 + i, [cell('A' + (3 + i), 'Step ' + (i + 1), S.step), cell('B' + (3 + i), text, S.wrapped)], text.length > 105 ? 34 : 22)),
    row(meaningsAt - 1, [cell('A' + (meaningsAt - 1), 'What each status means', S.section)], 26),
    ...STATUSES.map((status, i) => row(meaningsAt + i, [cell('A' + (meaningsAt + i), status, S.label), cell('B' + (meaningsAt + i), MEANINGS[status], S.meaning)], 22)),
    row(jobsaveAt - 1, [cell('A' + (jobsaveAt - 1), 'Don’t want to type each job?', S.section)], 26),
    row(jobsaveAt, [cell('A' + jobsaveAt, 'Get Jobsave', S.link), cell('B' + jobsaveAt, 'Jobsave is a free Chrome extension. Click Apply on JobStreet, Indeed or LinkedIn, and it adds the job to a list like this one by itself.', S.wrapped)], 34),
    row(jobsaveAt + 1, [cell('A' + (jobsaveAt + 1), 'Bring this sheet', S.step), cell('B' + (jobsaveAt + 1), 'Save the Applications sheet as CSV (Google Sheets: File > Download > Comma-separated values. Excel: File > Save As > CSV UTF-8), then click Import CSV in Jobsave.', S.wrapped)], 34),
  ],
  after: statusColors('A' + meaningsAt + ':A' + (meaningsAt + STATUSES.length - 1), 1) +
    '<hyperlinks><hyperlink ref="A' + jobsaveAt + '" r:id="rId1"/></hyperlinks>',
});

/* ---------------------------------------------------------------- the file */

const XML = '<?xml version="1.0" encoding="UTF-8" standalone="yes"?>\n';
const REL = 'http://schemas.openxmlformats.org/officeDocument/2006/relationships';
const TYPE = 'application/vnd.openxmlformats-officedocument.spreadsheetml.';
const NAMES = ['Applications', 'Summary', 'How to use'];
const files = {
  '[Content_Types].xml': '<Types xmlns="http://schemas.openxmlformats.org/package/2006/content-types">' +
    '<Default Extension="rels" ContentType="application/vnd.openxmlformats-package.relationships+xml"/><Default Extension="xml" ContentType="application/xml"/>' +
    '<Override PartName="/xl/workbook.xml" ContentType="' + TYPE + 'sheet.main+xml"/><Override PartName="/xl/styles.xml" ContentType="' + TYPE + 'styles+xml"/>' +
    NAMES.map((_, i) => '<Override PartName="/xl/worksheets/sheet' + (i + 1) + '.xml" ContentType="' + TYPE + 'worksheet+xml"/>').join('') +
    '<Override PartName="/docProps/core.xml" ContentType="application/vnd.openxmlformats-package.core-properties+xml"/></Types>',
  '_rels/.rels': '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="' + REL + '/officeDocument" Target="xl/workbook.xml"/>' +
    '<Relationship Id="rId2" Type="http://schemas.openxmlformats.org/package/2006/relationships/metadata/core-properties" Target="docProps/core.xml"/></Relationships>',
  'docProps/core.xml': '<cp:coreProperties xmlns:cp="http://schemas.openxmlformats.org/package/2006/metadata/core-properties" xmlns:dc="http://purl.org/dc/elements/1.1/" xmlns:dcterms="http://purl.org/dc/terms/" xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance">' +
    '<dc:title>Job application tracker template</dc:title><dc:creator>Jobsave</dc:creator><cp:lastModifiedBy>Jobsave</cp:lastModifiedBy>' +
    '<dcterms:created xsi:type="dcterms:W3CDTF">' + AS_OF + 'T00:00:00Z</dcterms:created></cp:coreProperties>',
  'xl/workbook.xml': '<workbook xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main" xmlns:r="' + REL + '"><bookViews><workbookView xWindow="0" yWindow="0" windowWidth="28800" windowHeight="15000"/></bookViews>' +
    '<sheets>' + NAMES.map((name, i) => '<sheet name="' + name + '" sheetId="' + (i + 1) + '" r:id="rId' + (i + 1) + '"/>').join('') + '</sheets>' +
    '<definedNames><definedName name="_xlnm._FilterDatabase" localSheetId="0" hidden="1">Applications!$A$1:$' + letter(COLUMNS.length - 1) + '$' + LAST + '</definedName>' +
    '<definedName name="_xlnm.Print_Titles" localSheetId="0">Applications!$1:$1</definedName></definedNames><calcPr calcId="191029" fullCalcOnLoad="1"/></workbook>',
  'xl/_rels/workbook.xml.rels': '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    NAMES.map((_, i) => '<Relationship Id="rId' + (i + 1) + '" Type="' + REL + '/worksheet" Target="worksheets/sheet' + (i + 1) + '.xml"/>').join('') +
    '<Relationship Id="rId' + (NAMES.length + 1) + '" Type="' + REL + '/styles" Target="styles.xml"/></Relationships>',
  'xl/styles.xml': STYLES(),
  'xl/worksheets/sheet1.xml': applications,
  'xl/worksheets/sheet2.xml': summary,
  'xl/worksheets/sheet3.xml': howTo,
  'xl/worksheets/_rels/sheet3.xml.rels': '<Relationships xmlns="http://schemas.openxmlformats.org/package/2006/relationships">' +
    '<Relationship Id="rId1" Type="' + REL + '/hyperlink" Target="' + esc(STORE_LINK) + '" TargetMode="External"/></Relationships>',
};
const data = zip(Object.entries(files).map(([name, xml]) => ({ name, data: Buffer.from(XML + xml, 'utf8') })));
fs.writeFileSync(OUT, data);
console.log(path.relative(ROOT, OUT) + ': ' + COLUMNS.length + ' columns, ' + STATUSES.length + ' statuses, ' + Math.round(data.length / 1000) + ' kB');
