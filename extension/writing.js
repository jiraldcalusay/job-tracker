/*
 * Writing with AI, the Jobsave page's side (app.js draws it): Jobsave's server
 * (supabase/functions/jobsave-ai), the resume kept in this browser, and reading a resume from
 * a Word file. Only the Jobsave page loads this file.
 *
 * The feature shows only when cloud-config.js says the server is set up (`ai: true`). The
 * resume is kept in chrome.storage.local under JT_RESUME_KEY ({ text, name, at }) and never goes
 * to the account; it's sent, with the job, only when the user asks for something to be written.
 * Lines with personal details are left out first (jtResumeClean).
 */

var JT_RESUME_KEY = 'resume';
var JT_RESUME_MAX = 20000;
/* until the server says (its "status" action) */
var JT_AI_COSTS = { letter: 1, prep: 2, followUp: 1, thankYou: 1, answer: 1 };

function jtAiReady() {
  return !!(typeof JT_CLOUD !== 'undefined' && JT_CLOUD.url && JT_CLOUD.anonKey && JT_CLOUD.ai);
}

function jtAiError(message, code, credits) {
  var e = new Error(message);
  e.code = code;
  if (typeof credits === 'number') e.credits = credits;
  return e;
}

/**
 * Ask Jobsave's server, as the account signed in (background.js gives a fresh token). Resolves
 * with its answer; rejects with an Error whose `code` says why: 'signin', 'credits' (with
 * `credits`, the balance), 'resume', 'posting', 'limit', 'offline', 'setup' (the
 * server isn't deployed) and others.
 */
async function jtAi(action, body) {
  var missing = 'Writing isn’t available yet: Jobsave’s writing server hasn’t been set up.';
  var address = JT_CLOUD.url + '/functions/v1/jobsave-ai';
  var got = await chrome.runtime.sendMessage({ type: 'cloud-token' }).catch(function () { return null; });
  if (got && got.error) throw jtAiError(got.error, 'offline');
  if (!got || !got.token) throw jtAiError('Sign in to your account first (Settings > Account).', 'signin');
  var stop = new AbortController();
  var timer = setTimeout(function () { stop.abort(); }, 170000);
  var res;
  try {
    res = await fetch(address, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', apikey: JT_CLOUD.anonKey, Authorization: 'Bearer ' + got.token },
      body: JSON.stringify(Object.assign({ action: action }, body)),
      signal: stop.signal,
    });
  } catch (e) {
    /* Supabase refuses the browser's preflight for a function that isn't deployed, which looks like
       no connection; a plain request, without a preflight, can be read and answers 404 */
    var plain = stop.signal.aborted ? null : await fetch(address).catch(function () { return null; });
    if (plain && plain.status === 404) throw jtAiError(missing, 'setup');
    throw jtAiError('Jobsave’s server couldn’t be reached. Check your connection and try again.', 'offline');
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 404) throw jtAiError(missing, 'setup');
  var data = await res.json().catch(function () { return {}; });
  if (!res.ok) throw jtAiError(data.error || 'Jobsave’s server answered ' + res.status + '.', data.code || 'http', data.credits);
  return data;
}

/* ------------------------------------------------------------- the resume */

/* labelled lines a cover letter never needs: age, birthday, civil status, religion, body, IDs,
   family, home address and contact details (a license or a language stays: jobs ask for those) */
var JT_PERSONAL_LINE = /^\s*(?:[-•*]\s*)?(?:age|birth ?date|date of birth|d\.?o\.?b\.?|birthday|place of birth|birth ?place|civil status|marital status|religion|height|weight|sex|gender|nationality|citizenship|blood ?type|sss|tin|phil-?health|pag-?ibig|hdmf|umid|gsis|passport|postal id|voter['’]?s id|national id|philsys|father|mother|spouse|husband|wife|children|dependents?|name of (?:father|mother|spouse)|(?:home |permanent |present |current |residential |mailing |provincial )?address|e-?mail(?: address)?|mobile|phone|cell(?:phone)?|tel(?:ephone)?|contact|landline)(?:['’]?s)?(?:\s*(?:no\.?|number|num\.?|#|id|name|details|occupation))?\s*(?:[:–—]|-\s)/i;
var JT_EMERGENCY = /\b(?:in case of emergency|emergency contact)\b/i;
var JT_CIVIL_STATUS = /^\s*(?:[-•*]\s*)?status\s*[:–—-]\s*(?:single|married|widow(?:ed|er)?|separated|annulled)\b/i;
var JT_CONTACT_LABEL = /^(?:e-?mail(?: address)?|mobile(?: no\.?| number)?|phone(?: no\.?| number)?|cell(?:phone)?|tel(?:ephone)?|contact(?: no\.?| number)?|landline)$/i;
var JT_EMAIL = /[A-Z0-9._%+-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)*\.[A-Z]{2,24}/gi;
var JT_PHONE = /\+?\(?\d[\d\s().-]{7,}\d/g;

/**
 * A resume without what writing doesn't need: labelled personal lines (age, birthday, civil
 * status, religion, height, weight, government IDs, family, address), and email addresses and
 * phone numbers wherever they are. Returns { text, removed } (how many lines and items went).
 */
function jtResumeClean(text) {
  var removed = 0;
  var out = [];
  String(text == null ? '' : text).split('\n').forEach(function (line) {
    var original = line.replace(/\s+$/, '');
    if (JT_PERSONAL_LINE.test(original) || JT_CIVIL_STATUS.test(original) || JT_EMERGENCY.test(original)) {
      removed++;
      return;
    }
    var kept = original
      .replace(JT_EMAIL, function () { removed++; return ''; })
      .replace(JT_PHONE, function (m) {
        var groups = m.match(/\d+/g);
        var digits = groups.join('').length;
        /* not a phone number: years ("2019 2020 2021") or too short or long */
        if (digits < 10 || digits > 13 || groups.every(function (g) { return /^(?:19|20)\d\d$/.test(g); })) return m;
        removed++;
        return '';
      });
    if (kept !== original) {
      kept = kept.replace(/(\S)[ \t]{2,}(?=\S)/g, '$1 ').replace(/(?:\s*[|•·,;\/]\s*){2,}/g, ' | ').replace(/^[\s|•·,;:\/-]+|[\s|•·,;:\/-]+$/g, '');
      if (!kept || JT_CONTACT_LABEL.test(kept)) return;
    }
    out.push(kept);
  });
  return { text: out.join('\n').replace(/\n{3,}/g, '\n\n').trim().slice(0, JT_RESUME_MAX), removed: removed };
}

/** An ArrayBuffer as base64 (a PDF, for the server to read). */
function jtBase64(buffer) {
  var bytes = new Uint8Array(buffer);
  var s = '';
  for (var i = 0; i < bytes.length; i += 0x8000) s += String.fromCharCode.apply(null, bytes.subarray(i, i + 0x8000));
  return btoa(s);
}

/** The text of a Word file (.docx): a zip whose word/document.xml holds the paragraphs. */
async function jtDocxText(buffer) {
  var bytes = new Uint8Array(buffer);
  var view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
  var notWord = 'That file isn’t a Word document (.docx).';
  /* the zip's end record, then its list of files */
  var end = -1;
  for (var i = bytes.length - 22; i >= Math.max(0, bytes.length - 65557); i--) {
    if (view.getUint32(i, true) === 0x06054b50) { end = i; break; }
  }
  if (end < 0) throw new Error(notWord);
  var count = view.getUint16(end + 10, true);
  var at = view.getUint32(end + 16, true);
  for (var n = 0; n < count && at + 46 <= bytes.length; n++) {
    if (view.getUint32(at, true) !== 0x02014b50) break;
    var method = view.getUint16(at + 10, true);
    var size = view.getUint32(at + 20, true);
    var nameLength = view.getUint16(at + 28, true);
    var name = new TextDecoder().decode(bytes.subarray(at + 46, at + 46 + nameLength));
    if (name === 'word/document.xml') {
      var local = view.getUint32(at + 42, true);
      var start = local + 30 + view.getUint16(local + 26, true) + view.getUint16(local + 28, true);
      var data = bytes.subarray(start, start + size);
      if (method !== 0 && method !== 8) throw new Error('That Word document is saved in a way Jobsave can’t read. Save it again, or paste its text.');
      var xml = method === 8 ? await jtInflateRaw(data) : data;
      return jtDocxXmlText(new TextDecoder().decode(xml));
    }
    at += 46 + nameLength + view.getUint16(at + 30, true) + view.getUint16(at + 32, true);
  }
  throw new Error(notWord);
}

async function jtInflateRaw(data) {
  var inflate = new DecompressionStream('deflate-raw');
  var writer = inflate.writable.getWriter();
  writer.write(data).then(function () { return writer.close(); }).catch(function () { /* the read below fails too */ });
  var reader = inflate.readable.getReader();
  var parts = [];
  var length = 0;
  for (;;) {
    var got = await reader.read();
    if (got.done) break;
    parts.push(got.value);
    length += got.value.length;
  }
  var out = new Uint8Array(length);
  var at = 0;
  parts.forEach(function (part) { out.set(part, at); at += part.length; });
  return out;
}

/** word/document.xml as text: a line per paragraph, with its tabs and line breaks. */
function jtDocxXmlText(xml) {
  var out = '';
  var re = /<w:t(?:\s[^>]*)?>([^<]*)<\/w:t>|<w:tab\/>|<w:(?:br|cr)(?:\s[^>]*)?\/>|<\/w:p>|<w:p(?:\s[^>]*)?\/>/g;
  var m;
  while ((m = re.exec(xml))) {
    if (m[1] !== undefined) out += m[1];
    else out += m[0] === '<w:tab/>' ? '\t' : '\n';
  }
  return out
    .replace(/&(lt|gt|quot|apos|amp|#\d+|#x[0-9a-f]+);/gi, function (all, e) {
      var named = { lt: '<', gt: '>', quot: '"', apos: "'", amp: '&' }[e.toLowerCase()];
      if (named) return named;
      var code = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return code > 0 && code < 0x110000 ? String.fromCodePoint(code) : all;
    })
    .split('\n')
    .map(function (line) { return line.replace(/[^\S\t]+/g, ' ').replace(/^ +| +$/g, ''); })
    .join('\n')
    .replace(/\n{3,}/g, '\n\n')
    .trim();
}
