/* Generated from src/Job.js by `npm run build:extension`. Edit that file, not this one. */
/**
 * Job.js: pure helpers that turn raw job-page data into a clean job row.
 *
 * Nothing in this file needs a browser or Node API, so the extension (service worker and pages)
 * and the local test suite (npm test) run this exact code.
 */

/* ------------------------------------------------------------------ sites */

/**
 * Job sites we know by name. `kind` turns on link clean-up for that site.
 * `blocksServers` marks sites that answer server requests with a Cloudflare
 * bot check (checked for JobStreet and Indeed), so the server doesn't try
 * to fetch them and the page points to the Track job button instead.
 * `remote` marks sites whose jobs are done remotely: Work Setup is Remote
 * unless the posting says otherwise.
 */
var SITES_ = [
  { name: 'Upwork', kind: 'upwork', host: /(^|\.)upwork\.com$/, remote: true },
  { name: 'Jobstreet', kind: 'seek', host: /(^|\.)jobstreet\.(com|co)(\.[a-z]{2})?$/, blocksServers: true },
  { name: 'JobsDB', kind: 'seek', host: /(^|\.)jobsdb\.com$/, blocksServers: true },
  { name: 'SEEK', kind: 'seek', host: /(^|\.)seek\.(com|com\.au|co\.nz)$/, blocksServers: true },
  { name: 'Indeed', kind: 'indeed', host: /(^|\.)indeed\.(com|co\.[a-z]{2}|com\.[a-z]{2}|[a-z]{2})$/, blocksServers: true },
  { name: 'LinkedIn', kind: 'linkedin', host: /(^|\.)linkedin\.com$/ },
  { name: 'Glassdoor', kind: 'glassdoor', host: /(^|\.)glassdoor\.(com|co\.[a-z]{2}|com\.[a-z]{2}|[a-z]{2})$/ },
  { name: 'Kalibrr', kind: 'kalibrr', host: /(^|\.)kalibrr\.(com|id)$/ },
  { name: 'OnlineJobs.ph', kind: 'onlinejobs', host: /(^|\.)onlinejobs\.ph$/, remote: true },
  { name: 'Bossjob', kind: 'bossjob', host: /(^|\.)bossjob\.(com|ph)$/ },
  { name: 'Greenhouse', kind: 'greenhouse', host: /(^|\.)greenhouse\.io$/ },
  { name: 'Lever', kind: 'lever', host: /(^|\.)lever\.co$/ },
  { name: 'Workday', kind: 'workday', host: /(^|\.)myworkday(jobs|site)\.com$/ },
  { name: 'SmartRecruiters', kind: 'smartrecruiters', host: /(^|\.)smartrecruiters\.com$/ },
  { name: 'Workable', kind: 'workable', host: /(^|\.)workable\.com$/ },
  { name: 'Ashby', kind: 'ashby', host: /(^|\.)ashbyhq\.com$/ },
  { name: 'Facebook', host: /(^|\.)facebook\.com$/ },
];

/** Query parameters that only track clicks. They are dropped from saved links. */
var TRACKING_PARAM_ = /^(utm_\w+|fbclid|gclid|gbraid|wbraid|msclkid|dclid|mc_cid|mc_eid|igshid|_hsenc|_hsmi|gh_src|trk|trackingid|refid|lipi)$/i;

function siteFor_(host) {
  host = String(host || '').toLowerCase();
  for (var i = 0; i < SITES_.length; i++) if (SITES_[i].host.test(host)) return SITES_[i];
  return null;
}

/** "Jobstreet" for known sites, otherwise the domain name: careers.acme.com.ph gives "Acme". */
function sourceName_(host) {
  var site = siteFor_(host);
  if (site) return site.name;
  var parts = String(host || '').toLowerCase().replace(/^www\d*\./, '').split('.').filter(Boolean);
  if (!parts.length) return '';
  var i = parts.length - 2;
  if (i > 0 && /^(co|com|org|net|gov|edu|ac)$/.test(parts[i]) && parts[parts.length - 1].length === 2) i--;
  var label = parts[Math.max(i, 0)];
  return label.charAt(0).toUpperCase() + label.slice(1);
}

/* ------------------------------------------------------------------- urls */

/** Minimal URL parser (Apps Script has no URL class). */
function parseUrl_(s) {
  var m = /^\s*(https?):\/\/([^\/?#\s]+)([^?#\s]*)(\?[^#\s]*)?/i.exec(String(s || ''));
  if (!m) return null;
  var params = {};
  (m[4] || '').replace(/^\?/, '').split('&').forEach(function (kv) {
    if (!kv) return;
    var i = kv.indexOf('=');
    var k = safeDecode_(i < 0 ? kv : kv.slice(0, i));
    if (!(k in params)) params[k] = safeDecode_(i < 0 ? '' : kv.slice(i + 1));
  });
  var protocol = m[1].toLowerCase();
  var hostPort = m[2].toLowerCase().replace(/^[^@]*@/, '');
  var port = (/:(\d+)$/.exec(hostPort) || [])[1] || '';
  if ((protocol === 'https' && port === '443') || (protocol === 'http' && port === '80')) port = '';
  return {
    protocol: protocol,
    host: hostPort.replace(/:\d+$/, ''),
    port: port,
    path: m[3] || '/',
    query: m[4] || '',
    params: params,
  };
}

function safeDecode_(s) {
  try { return decodeURIComponent(String(s).replace(/\+/g, ' ')); } catch (e) { return String(s); }
}

/** First http(s) link inside any text, e.g. a "Check out this job: https://..." share message. */
function firstUrlIn_(text) {
  var m = /https?:\/\/[^\s<>"'`]+/i.exec(String(text || ''));
  return m ? m[0].replace(/[),.;!?\]]+$/, '') : '';
}

/**
 * The short, stable form of a job link, so the same job always gets the same link:
 *   ph.jobstreet.com/...?jobId=123      becomes  https://ph.jobstreet.com/job/123
 *   ph.indeed.com/jobs?q=...&vjk=abc    becomes  https://ph.indeed.com/viewjob?jk=abc
 *   linkedin.com/jobs/search/?currentJobId=1   becomes  https://www.linkedin.com/jobs/view/1/
 *   jobs.lever.co/acme/<id>/apply       becomes  https://jobs.lever.co/acme/<id> (see platformJob_)
 * Other sites keep their link, minus click-tracking parameters and #fragments.
 */
function canonicalJobUrl_(input) {
  var url = firstUrlIn_(input) || String(input || '').trim();
  var u = parseUrl_(url);
  if (!u) return url;
  var site = siteFor_(u.host);
  var kind = site && site.kind;
  var id;
  if (kind === 'seek') {
    id = (/\/job\/(\d{5,})/.exec(u.path) || [])[1] || digitsId_(u.params.jobId);
    if (id) return 'https://' + u.host + '/job/' + id;
  } else if (kind === 'indeed') {
    id = u.params.jk || u.params.vjk || '';
    if (/^[0-9a-f]{10,20}$/i.test(id)) return 'https://' + u.host + '/viewjob?jk=' + id.toLowerCase();
  } else if (kind === 'linkedin') {
    id = (/\/jobs\/view\/(?:[^\/?#]*?-)?(\d{6,})/.exec(u.path) || [])[1] || digitsId_(u.params.currentJobId);
    if (id) return 'https://www.linkedin.com/jobs/view/' + id + '/';
  } else if (kind === 'upwork') {
    id = upworkJobId_(u.path);
    if (id) return 'https://www.upwork.com/jobs/~' + id;
  } else {
    var named = platformJob_(kind, u);
    if (named) return named.link;
  }
  var query = u.query.replace(/^\?/, '').split('&').filter(function (kv) {
    return kv && !TRACKING_PARAM_.test(safeDecode_(kv.split('=')[0]));
  }).join('&');
  return u.protocol + '://' + u.host + (u.port ? ':' + u.port : '') + u.path + (query ? '?' + query : '');
}

function digitsId_(s) {
  return /^\d{5,}$/.test(String(s || '')) ? String(s) : '';
}

/**
 * An Upwork job's ID ("022041671804986303299", or "01" and hex in older ones) from a job's
 * address: its page (/jobs/~ID, /jobs/Title_~ID), its panel over a list (…/details/~ID), its
 * public page (/freelance-jobs/apply/Title_~ID) or the proposal form (/nx/proposals/job/~ID/apply).
 * Not a freelancer's (/freelancers/~ID) or a sent proposal's (/nx/proposals/~ID) own ID.
 */
function upworkJobId_(path) {
  var m = /\/(?:jobs?|details|apply)\/(?:[^\/?#]*_)?(?:~|%7e)(0[0-9a-f]{11,30})(?![0-9a-z])/i.exec(String(path || ''));
  return m ? m[1].toLowerCase() : '';
}

/**
 * The job an address names on a career platform or a smaller board, as { link, id }: the same for its
 * posting, its form ("/apply", "/application") and the frame a company's own site shows it in. null
 * when the address names no job, such as a list of them.
 */
function platformJob_(kind, u) {
  var site = u.protocol + '://' + u.host + (u.port ? ':' + u.port : '');
  var path = u.path.replace(/\/+$/, '');
  var named = function (m, end) { return m ? { link: site + m[0] + (end || ''), id: m[1] } : null; };
  switch (kind) {
    case 'greenhouse':
      var token = digitsId_(u.params.token);
      if (/\/embed\/job_app$/.test(path) && token) {
        return { link: site + (u.params['for'] ? '/' + encodeURIComponent(u.params['for']) + '/jobs/' + token : path + '?token=' + token), id: token };
      }
      return named(/^\/[^\/]+\/jobs\/(\d+)/.exec(path));
    case 'lever':
    case 'ashby':
      return named(/^\/[^\/]+\/([0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12})/i.exec(path));
    case 'workable':
      return named(/^(?:\/[^\/]+)?\/j\/([0-9a-z]{6,})/i.exec(path), '/') || named(/^\/view\/([0-9a-z]{10,})(?:\/[^\/]+)?/i.exec(path));
    case 'smartrecruiters':
      return named(/^\/[^\/]+\/(\d{6,})(?:-[^\/]*)?/.exec(path));
    case 'kalibrr':
      return named(/^(?:\/[a-z]{2}(?:-[a-z]{2})?)?\/c\/[^\/]+\/jobs\/(\d+)(?:\/(?!apply(?:\/|$))[^\/]+)?/i.exec(path));
    case 'onlinejobs':
      return named(/^\/jobseekers\/job\/(?:[^\/]*-)?(\d{3,})$/i.exec(path));
    case 'bossjob':
      return named(/^(?:\/[a-z]{2}(?:-[a-z]{2,4})?)?\/job\/(?:[^\/]*-)?(\d{3,})(?=\/|$)/i.exec(path));
    case 'glassdoor':
      var listing = digitsId_(u.params.jl) || digitsId_(u.params.jobListingId);
      return listing ? { link: site + (/^\/job-listing\/[^\/]+$/.test(path) ? path : '/job-listing/j') + '?jl=' + listing, id: listing } : null;
    case 'workday':
      /* /[language/]<site>/job/<place>/<Title>_<ID>[/apply/...] or .../details/<Title>_<ID>. The ID is
         the employer's own, so it goes with the employer (first in the address) */
      var parts = path.split('/');
      var from = Math.max(parts.indexOf('job'), parts.indexOf('details'));
      var at = 0;
      for (var i = from + 1; from > 0 && i < parts.length && parts[i] !== 'apply'; i++) if (/._[^_]+$/.test(parts[i])) at = i;
      if (!at) return null;
      var employer = u.host.split('.')[0];
      if (/^wd\d+$/.test(employer)) employer = parts[parts.indexOf('recruiting') + 1] || employer;
      return { link: site + parts.slice(0, at + 1).join('/'), id: employer + ':' + parts[at].split('_').pop() };
  }
  return null;
}

/**
 * Identity used to spot duplicates: "seek:81234567", "indeed:abc123...", or the cleaned link.
 * "" when the link names no job, such as Indeed's home page.
 */
function jobKey_(url) {
  var c = canonicalJobUrl_(url);
  var u = parseUrl_(c);
  if (!u) return normKey_(c);
  var site = siteFor_(u.host);
  var kind = site && site.kind;
  var m;
  if (kind === 'seek' && (m = /\/job\/(\d+)/.exec(u.path))) return 'seek:' + m[1];
  if (kind === 'indeed' && u.params.jk) return 'indeed:' + u.params.jk.toLowerCase();
  /* Indeed's home and search pages without a job ID: two jobs saved from there aren't the same one */
  if (kind === 'indeed' && /^(\/(m\/)?(jobs\/?)?)?$|^\/q-[^\/]*\.html$/i.test(u.path)) return '';
  if (kind === 'linkedin' && (m = /\/jobs\/view\/(\d+)/.exec(u.path))) return 'linkedin:' + m[1];
  if (kind === 'upwork' && (m = upworkJobId_(u.path))) return 'upwork:' + m;
  if ((m = platformJob_(kind, u))) return kind + ':' + m.id.toLowerCase();
  /* a company's own page for its job on Greenhouse or Ashby */
  if (digitsId_(u.params.gh_jid)) return 'greenhouse:' + u.params.gh_jid;
  if (/^[0-9a-f-]{36}$/i.test(u.params.ashby_jid || '')) return 'ashby:' + u.params.ashby_jid.toLowerCase();
  /* nor from any other site's address without a job number: a home page or a list, with the job open
     beside or over it */
  if (kind && kind !== 'indeed') return '';
  return (u.host.replace(/^www\./, '') + u.path.replace(/\/+$/, '') + u.query).toLowerCase();
}

/* ------------------------------------------------------------------- text */

function cleanText_(s) {
  return String(s == null ? '' : s).replace(/[\s\u200b\u200e\u200f\ufeff]+/g, ' ').trim();
}

/** Lower-case letters and digits only: "Job Posting Link" gives "jobpostinglink". */
function normKey_(s) {
  return String(s == null ? '' : s).toLowerCase().replace(/[^a-z0-9]/g, '');
}

var ENTITIES_ = {
  amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', ndash: '\u2013', mdash: '\u2014',
  lsquo: '\u2018', rsquo: '\u2019', ldquo: '\u201c', rdquo: '\u201d', hellip: '\u2026',
  bull: '\u2022', middot: '\u00b7', copy: '\u00a9', reg: '\u00ae', trade: '\u2122', peso: '\u20b1',
};

function decodeEntities_(s) {
  return String(s == null ? '' : s).replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, function (m, e) {
    if (e.charAt(0) === '#') {
      var n = /^#x/i.test(e) ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : m;
    }
    var v = ENTITIES_[e.toLowerCase()];
    return v === undefined ? m : v;
  });
}

/** The most of a posting's text kept with a job (store.js keeps the same limit). */
var DESCRIPTION_MAX_ = 12000;

/** A posting's text as saved with the job: tidy lines, at most one blank line in a row, capped. */
function cleanDescription_(s) {
  var text = decodeEntities_(s).split('\n').map(cleanText_).join('\n').replace(/\n{3,}/g, '\n\n').trim();
  if (text.length <= DESCRIPTION_MAX_) return text;
  return text.slice(0, DESCRIPTION_MAX_ - 2).replace(/\s+\S*$/, '') + ' …';
}

function stripTags_(html) {
  return decodeEntities_(String(html || '')
    .replace(/<(script|style|noscript)\b[\s\S]*?<\/\1>/gi, ' ')
    .replace(/<br\s*\/?>|<\/(p|div|li|h\d|tr)>/gi, '\n')
    .replace(/<[^>]+>/g, ' '));
}

function cleanTitle_(s) {
  return cleanText_(decodeEntities_(s))
    .replace(/\s*(with verification|\(verified job\))$/i, '') /* LinkedIn's screen-reader note */
    .replace(/\s*[-\u2013]\s*job post$/i, '')
    .replace(/^(job|position|role)\s*:\s*/i, '')
    .replace(/\s*[|\u2013-]\s*(jobstreet|jobsdb|seek|indeed(\.com)?|linkedin|glassdoor)\s*$/i, '')
    .slice(0, 300);
}

function cleanCompany_(s) {
  return cleanText_(decodeEntities_(s))
    .replace(/\s*\d(\.\d)?\s*(out of 5( stars)?|\u2605+)\s*$/i, '')
    .replace(/^(company|employer|hiring company)\s*:\s*/i, '')
    .slice(0, 200);
}

/**
 * The company a posting introduces with its own website, as Upwork clients often do: "We're
 * Brightlane (brightlane.io), a proptech startup". The site has to be named after the company, so a
 * tool it mentions ("we use Stripe (stripe.com)") doesn't count. "" if there's none.
 */
function namedCompany_(text) {
  var s = cleanText_(decodeEntities_(String(text || '').slice(0, 3000)));
  var re = /(?:^|\b(?:[Ww]e(?:'|\u2019)re|[Ww]e are|[Jj]oin(?: us at)?|At|About|[Cc]ompany:)\s+)((?:[A-Z][\w&'\u2019.-]*\s+){0,3}[A-Z][\w&'\u2019.-]*)\s*\(\s*(?:https?:\/\/)?((?:[A-Za-z0-9-]+\.)+[A-Za-z]{2,})\/?\s*\)/g;
  for (var m; (m = re.exec(s));) {
    var labels = m[2].toLowerCase().replace(/-/g, '').split('.').slice(0, -1);
    /* the words before the brackets, from the first ("We're Brightlane" at the start) or a later one */
    var words = m[1].split(/\s+/);
    for (var k = 0; k < words.length; k++) {
      var name = normKey_(words.slice(k).join(' '));
      for (var i = 0; i < labels.length && name.length >= 3; i++) {
        var label = labels[i];
        if (label === 'www' || label.length < 3) continue;
        if (name.indexOf(label) === 0 || label.indexOf(name) === 0 || label.slice(-name.length) === name) return words.slice(k).join(' ');
      }
    }
  }
  return '';
}

/* ----------------------------------------------------------------- salary */

var CURRENCY_SYMBOLS_ = {
  PHP: '\u20b1', USD: '$', SGD: 'S$', MYR: 'RM', IDR: 'Rp', HKD: 'HK$', THB: '\u0e3f', AUD: 'A$',
  NZD: 'NZ$', EUR: '\u20ac', GBP: '\u00a3', INR: '\u20b9', JPY: '\u00a5', CAD: 'C$',
};

/**
 * Tidy a salary label to match the sheet's style ("₱60,000 – ₱80,000"):
 * en dash between amounts, ₱ for PHP, and no suffix for monthly pay
 * (other periods stay: "per hour", "per year").
 */
function formatSalary_(text) {
  var s = cleanText_(decodeEntities_(text));
  if (!s || !/\d/.test(s) || s.length > 120) return '';
  s = s.replace(/^(salary(?:\s+range)?|pay(?:\s+range)?|compensation|base pay)\s*[:\-\u2013]?\s*/i, '');
  s = s.replace(/^(\d[\d,]*(?:\.\d+)?(?:\s?[kKmM]\b)?)(?:\s*(?:to|[\-\u2013\u2014])\s*(\d[\d,]*(?:\.\d+)?(?:\s?[kKmM]\b)?))?\s*PHP\b/i,
    function (match, lo, hi) { return '\u20b1' + lo + (hi ? ' \u2013 \u20b1' + hi : ''); });
  s = s.replace(/\bPHP\s?(?=\d)/gi, '\u20b1').replace(/(^|[\s(\u2013-])P\s?(?=\d{1,3}(,\d{3})+)/g, '$1\u20b1');
  // Indeed puts the job type on the same line: "PHP 300 - PHP 434 an hour - Permanent, Full-time".
  s = s.replace(/\s*[\-\u2013\u2014|\u00b7]\s*(?:full[- ]?time|part[- ]?time|permanent|temporary|contract|internship|freelance|regular|probationary|project[- ]based|casual|seasonal|fixed[- ]term)\b.*$/i, '');
  // Glassdoor's "(Employer est.)", and what comes after the pay: "$150K - $200K • Offers Equity".
  s = s.replace(/\s*\((?:employer|glassdoor) est\.?\)/i, '').replace(/\s*•.*$/, '');
  // "₱18-30K" is ₱18K to ₱30K, and "₱50,000 PHP" says it twice.
  s = s.replace(/(^|[^\d.,])(\d{1,3})(\s?[-\u2013]\s?\d{1,3})([kK])\b/, '$1$2$4$3$4').replace(/^(\u20b1.*\d[kKmM]?)\s*PHP\b/i, '$1');
  // "₱18K - 30K": the currency on both amounts, as everywhere else (not on the hours in "₱500 - 8 hours").
  s = s.replace(/^((?:S|A|C|HK|NZ)?\$|[\u20b1\u20ac\u00a3\u20b9\u00a5\u0e3f]|RM|Rp)(\s?)(\d[\d,.]*[kKmM]?\s*[-\u2013]\s*)(?=\d[\d,.]*[kKmM]?\s*(?:$|[\/(+]|(?:per|an?|p\.?a|usd|php|[a-z]+ly)\b))/i, '$1$2$3$1$2');
  // "$100K/yr - $120K/yr": take the period off each amount and say it once at the end.
  var unit = '';
  s = s.replace(/(\d(?:\s?[kKmM]\b)?)\s*\/\s*(mo|mon|month|yr|year|hr|hour|wk|week|day)\b\.?/gi, function (m, num, u) {
    unit = u;
    return num;
  });
  if (unit) s += ' /' + unit;
  s = s.replace(/(\d(?:[\d,.]*\d)?(?:\s?[kKmM]\b)?)\s*(?:\u2013|\u2014|-|\bto\b)\s*(?=[^\d\s]{0,4}\s?\d)/g, '$1 \u2013 ');
  s = s.replace(/\s*(?:\/\s*mo(?:n|nth)?\.?|\bper\s+mo(?:nth)?\.?|\ba\s+month|\bmonthly)\s*$/i, '');
  s = s.replace(/\s*(?:\ban?\s+|\bper\s+|\/\s*)(hour|hr|day|week|wk|year|yr)\b\.?\s*$/i, function (m, u) {
    return ' per ' + ({ hr: 'hour', yr: 'year', wk: 'week' }[u.toLowerCase()] || u.toLowerCase());
  });
  return cleanText_(s).replace(/^(\S+) \u2013 \1(?=\s|$)/, '$1'); /* "$125,000 - $125,000" */
}

/** Salary from structured data (schema.org JobPosting) in the same style. */
function formatSalaryData_(sd) {
  if (!sd || typeof sd !== 'object') return '';
  var code = String(sd.currency || '').toUpperCase();
  var sym = CURRENCY_SYMBOLS_[code] || (code ? code + ' ' : '');
  var fmt = function (n) { var a = formatAmount_(n); return a ? sym + a : ''; };
  var lo = fmt(sd.min), hi = fmt(sd.max), one = fmt(sd.value);
  var s = lo && hi && lo !== hi ? lo + ' \u2013 ' + hi : (lo || hi || one);
  if (!s) return '';
  var per = { HOUR: ' per hour', DAY: ' per day', WEEK: ' per week', YEAR: ' per year' };
  return s + (per[String(sd.unit || '').toUpperCase()] || '');
}

function formatAmount_(n) {
  n = Number(String(n == null ? '' : n).replace(/,/g, ''));
  if (!isFinite(n) || n <= 0) return '';
  var parts = (Math.round(n * 100) / 100).toString().split('.');
  return parts[0].replace(/\B(?=(\d{3})+(?!\d))/g, ',') + (parts[1] ? '.' + (parts[1] + '0').slice(0, 2) : '');
}

/* ----------------------------------------------------------------- emails */

var EMAIL_RE_ = /[A-Z0-9._%+-]+@[A-Z0-9-]+(?:\.[A-Z0-9-]+)*\.[A-Z]{2,24}/gi;
/* not a job site's own, a no-reply, or one for other matters that postings end with: privacy, security,
   "to request an accommodation" */
var EMAIL_IGNORE_RE_ = /[@.](jobstreet|seek|jobsdb|indeed|linkedin|glassdoor|example|sentry|wixpress|googleusercontent)\.|^(no-?reply|donotreply|do-not-reply|abuse|security|dpo|legal|compliance)@|^[^@]*(privacy|accommodat|accessib|gdpr|data-?protection|phishing|fraud|scam)[^@]*@|\.(png|jpe?g|gif|svg|webp)$/i;

function emailsIn_(text) {
  return (String(text || '').match(EMAIL_RE_) || []).filter(function (e) { return !EMAIL_IGNORE_RE_.test(e); }).slice(0, 5);
}

function pickEmail_(list) {
  for (var i = 0; i < (list || []).length; i++) {
    var e = cleanText_(list[i]).replace(/^mailto:/i, '');
    if (/^[^@\s]+@[^@\s]+\.[a-z]{2,24}$/i.test(e) && !EMAIL_IGNORE_RE_.test(e)) return e;
  }
  return '';
}

/* ------------------------------------------------------------------ dates */

/** "2026-11-28" if valid, otherwise "". */
function isoDate_(s) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(s || '').trim());
  if (!m) return '';
  var d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  return d.getUTCMonth() === +m[2] - 1 && d.getUTCDate() === +m[3] ? m[0] : '';
}

/** Google Sheets date number (days since 1899-12-30) for "yyyy-mm-dd", or null. */
function dateSerial_(iso) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(iso || ''));
  if (!m) return null;
  return Math.round((Date.UTC(+m[1], +m[2] - 1, +m[3]) - Date.UTC(1899, 11, 30)) / 86400000);
}

/* ------------------------------------------------------ schema.org postings */

/** Find a schema.org JobPosting inside parsed JSON-LD (handles arrays and @graph). */
function findPosting_(o, depth) {
  depth = depth || 0;
  if (!o || typeof o !== 'object' || depth > 5) return null;
  if (Array.isArray(o)) {
    for (var i = 0; i < o.length; i++) {
      var hit = findPosting_(o[i], depth + 1);
      if (hit) return hit;
    }
    return null;
  }
  var type = o['@type'];
  if (type === 'JobPosting' || (Array.isArray(type) && type.indexOf('JobPosting') >= 0)) return o;
  return findPosting_(o['@graph'], depth + 1) || findPosting_(o.mainEntity, depth + 1);
}

function humanizeJobType_(t) {
  var map = { FULL_TIME: 'Full time', PART_TIME: 'Part time', CONTRACTOR: 'Contract', TEMPORARY: 'Temporary', INTERN: 'Internship', VOLUNTEER: 'Volunteer', PER_DIEM: 'Per diem' };
  return (Array.isArray(t) ? t : [t]).filter(Boolean).map(function (x) {
    x = String(x).trim();
    return map[x.toUpperCase()] || x.replace(/_/g, ' ').toLowerCase().replace(/^\w/, function (c) { return c.toUpperCase(); });
  }).join(', ');
}

/** "On-site", "Remote" or "Hybrid" from a site's words for it ("WFH", "Hybrid work in Taguig"); "" if none. */
function workSetup_(text) {
  var t = cleanText_(text).toLowerCase().replace(/\b(no|not|non)[ -](fully )?(remote|wfh|work[ -]from[ -]home|hybrid)\b/g, '');
  if (/\bhybrid\b/.test(t)) return 'Hybrid';
  var remote = /\b(remote(ly)?|work(ing)?[ -]from[ -]home|wfh|home[ -]based|telecommut\w*)\b/.test(t);
  var onsite = /\b(on[ -]?site|in[ -](the[ -])?office|office[ -]based|in[ -]person|face[ -]to[ -]face)\b/.test(t);
  if (remote && onsite) return 'Hybrid';
  return remote ? 'Remote' : onsite ? 'On-site' : '';
}

/* a setup said outright: "full onsite", "100% WFH", "remote position", "hybrid set-up", "the role is remote" */
var SAID_SETUP_ = [
  /\b(?:full(?:y)?|100 ?%|pure(?:ly)?|permanent(?:ly)?)[ -](on[ -]?site|remote|hybrid|wfh|work[ -]from[ -]home)\b(?![ -](?:teams?|workforce|colleagues|clients|employees|staff|users))/g,
  /\b(on[ -]?site|remote|wfh|work[ -]from[ -]home)(?:[ -]work)?[ -](?:set[ -]?up|arrangement|schedule|position|role(?!-)|job(?![ -](?:sites?|areas?)))\b/g,
  /\b(hybrid)(?:[ -]work(?:ing)?)?[ -](?:set[ -]?up|arrangement|schedule)\b/g,
  /\b(?:role|position|job) is (?:an? |fully |100% )*(on[ -]?site|remote|hybrid)\b(?! (?:of|between))/g,
];

/**
 * The setup that running text says outright, or "" if it says none or says different ones (hybrid
 * wins, as hybrid jobs mention the others). "Not a remote position" and the like don't count.
 */
function saidWorkSetup_(text) {
  var found = {};
  String(text || '').toLowerCase().split(/[.;!?\n|•]+/).forEach(function (line) {
    line = cleanText_(line);
    SAID_SETUP_.forEach(function (re) {
      re.lastIndex = 0;
      for (var m; (m = re.exec(line));) {
        if (!/\b(no|not|never|without)\b|n['’]t\b/.test(line.slice(0, m.index))) found[workSetup_(m[1])] = true;
      }
    });
  });
  var setups = Object.keys(found);
  return found.Hybrid ? 'Hybrid' : setups.length === 1 ? setups[0] : '';
}

/**
 * The setup a title states: said outright ("Full Onsite"), set apart ("(Hybrid, Taguig)",
 * "- Remote"), last ("Developer Remote"), "WFH", or "Onsite" anywhere. Not "Hybrid Cloud
 * Engineer", "Remote Sensing" or "On-site SEO".
 */
function titleWorkSetup_(title) {
  var t = cleanText_(title).replace(/\b(no|not|non)[ -](fully )?(remote|wfh|work[ -]from[ -]home|hybrid|on[ -]?site)\b/gi, '');
  var said = saidWorkSetup_(t);
  if (said) return said;
  var words = [];
  var apart = /(?:^|[(\[\-–|,\/]) *(remote|hybrid|on[ -]?site)(?: (?:work|set[ -]?up|role))? *(?=$|[)\]\-–|,\/])/gi;
  for (var m; (m = apart.exec(t));) words.push(m[1]);
  var other = [/\b(remote|hybrid|on-?site) *[)\]]?$/i.exec(t), /\b(wfh|work[ -]from[ -]home)\b/i.exec(t)];
  other.forEach(function (hit) { if (hit) words.push(hit[1]); });
  if (words.length) return workSetup_(words.join(' / '));
  return /\bon-?site\b(?![ -](seo|search|optimi))/i.test(t) ? 'On-site' : '';
}

/** Pull the fields we use out of a schema.org JobPosting object. */
function fromJobPosting_(p) {
  if (!p || typeof p !== 'object') return {};
  var org = Array.isArray(p.hiringOrganization) ? p.hiringOrganization[0] : p.hiringOrganization;
  var company = typeof org === 'string' ? org : (org && org.name) || '';

  var sal = p.baseSalary || p.estimatedSalary;
  if (Array.isArray(sal)) sal = sal[0];
  var salaryData = null;
  if (sal && typeof sal === 'object') {
    var v = Array.isArray(sal.value) ? sal.value[0] : sal.value;
    salaryData = v && typeof v === 'object'
      ? { currency: sal.currency || v.currency, min: v.minValue, max: v.maxValue, value: v.value, unit: v.unitText || sal.unitText }
      : { currency: sal.currency, value: v, unit: sal.unitText };
  } else if (typeof sal === 'number' || typeof sal === 'string') {
    salaryData = { value: sal, currency: p.salaryCurrency };
  }

  var place = Array.isArray(p.jobLocation) ? p.jobLocation[0] : p.jobLocation;
  var addr = place && typeof place === 'object' ? (place.address || place) : place;
  var location = '';
  if (typeof addr === 'string') location = addr;
  else if (addr && typeof addr === 'object') {
    location = [addr.addressLocality, addr.addressRegion].filter(function (x) { return typeof x === 'string' && x; }).join(', ');
  }
  if (!location && /TELECOMMUTE/i.test(String(p.jobLocationType || ''))) location = 'Remote';

  return {
    title: decodeEntities_(p.title || p.name || ''),
    company: decodeEntities_(company),
    location: decodeEntities_(location),
    workType: humanizeJobType_(p.employmentType),
    remote: /TELECOMMUTE/i.test(String(p.jobLocationType || '')),
    salaryData: salaryData,
    emails: emailsIn_(stripTags_(p.description || '')),
  };
}

/* ------------------------------------------------------- server-side pages */

/** Read job details from a page's HTML (used when the server fetches a pasted link). */
function parseJobHtml_(html, url) {
  html = String(html || '');
  var host = (parseUrl_(url) || {}).host || '';
  return {
    url: url,
    posting: findJobPostingInHtml_(html),
    fallback: {
      title: metaContent_(html, 'og:title') || metaContent_(html, 'twitter:title') || tagText_(html, 'h1') || tagText_(html, 'title'),
      company: siteFor_(host) ? '' : metaContent_(html, 'og:site_name'),
    },
  };
}

function findJobPostingInHtml_(html) {
  var re = /<script\b[^>]*type\s*=\s*["']?application\/ld\+json["']?[^>]*>([\s\S]*?)<\/script>/gi;
  var m;
  while ((m = re.exec(html))) {
    var hit = findPosting_(parseJsonLoose_(m[1]));
    if (hit) return hit;
  }
  return null;
}

/** JSON.parse that tolerates HTML comment wrappers and raw line breaks inside strings. */
function parseJsonLoose_(s) {
  s = String(s || '').trim().replace(/^<!--|-->$/g, '').replace(/^\/\/\s*<!\[CDATA\[|\/\/\s*\]\]>$/g, '').trim();
  try { return JSON.parse(s); } catch (e) { /* try again below */ }
  try { return JSON.parse(s.replace(/[\u0000-\u001f]+/g, ' ')); } catch (e) { return null; }
}

function metaContent_(html, name) {
  var re = /<meta\b[^>]*>/gi;
  var m;
  while ((m = re.exec(html))) {
    var key = attr_(m[0], 'property') || attr_(m[0], 'name') || attr_(m[0], 'itemprop');
    if (key && key.toLowerCase() === name) return cleanText_(decodeEntities_(attr_(m[0], 'content')));
  }
  return '';
}

function attr_(tag, name) {
  var m = new RegExp('\\s' + name + '\\s*=\\s*(?:"([^"]*)"|\'([^\']*)\'|([^\\s>]+))', 'i').exec(tag);
  if (!m) return '';
  return m[1] !== undefined ? m[1] : (m[2] !== undefined ? m[2] : m[3]);
}

function tagText_(html, tag) {
  var m = new RegExp('<' + tag + '\\b[^>]*>([\\s\\S]*?)</' + tag + '>', 'i').exec(html);
  return m ? cleanText_(stripTags_(m[1])) : '';
}

/** True when a response is a bot check / block page rather than the job page. */
function looksBlocked_(code, headers, html) {
  var h = {};
  Object.keys(headers || {}).forEach(function (k) { h[k.toLowerCase()] = String(headers[k]); });
  if (h['cf-mitigated'] || code === 999) return true;
  var head = String(html || '').slice(0, 6000);
  if (/<title>\s*(just a moment|attention required|access denied|please verify|security check|are you a (robot|human))/i.test(head)) return true;
  return (code === 403 || code === 429 || code === 503) &&
    /cloudflare|captcha|challenge|akamai|perimeterx|datadome/i.test(head + ' ' + (h.server || ''));
}

/* -------------------------------------------------------- the row itself */

/**
 * Raw details (from the Track job button or a fetched page) to a clean job.
 * Order of trust per field: what the site shows on the page, then the page's
 * structured data (JSON-LD), then generic page titles.
 *   raw: { url, title, company, location, workType, workSetup (the site's badge), setupNote (a labelled
 *          line in the description), setupText (its lines that mention a setup), salary, emails[],
 *          posting, fallback{title,company,location}, ... }
 *   opts: { today: 'yyyy-mm-dd', defaultStatus }
 */
function normalizeJob_(raw, opts) {
  raw = raw || {};
  opts = opts || {};
  var p = fromJobPosting_(raw.posting);
  var fb = raw.fallback || {};
  var link = canonicalJobUrl_(raw.url || raw.link || '');
  var host = (parseUrl_(link) || {}).host || '';
  var site = siteFor_(host);
  var title = cleanTitle_(raw.title || p.title || fb.title);
  var location = cleanText_(raw.location || p.location || fb.location).slice(0, 200);
  return {
    company: cleanCompany_(raw.company || p.company || fb.company || namedCompany_(raw.description)),
    title: title,
    source: cleanText_(raw.source) || sourceName_(host),
    link: link,
    salary: formatSalary_(raw.salary) || formatSalaryData_(p.salaryData),
    dateApplied: isoDate_(raw.dateApplied) || opts.today || '',
    status: cleanText_(raw.status) || opts.defaultStatus || '',
    contactPerson: cleanText_(raw.contactPerson).slice(0, 200),
    contactEmail: pickEmail_([raw.contactEmail].concat(raw.emails || [], p.emails || [])),
    interviewDate: isoDate_(raw.interviewDate),
    notes: String(raw.notes || '').trim().slice(0, 5000),
    location: location,
    workType: cleanText_(raw.workType || p.workType).slice(0, 100),
    workSetup: workSetup_(raw.workSetup) || workSetup_(location) || workSetup_(raw.setupNote) ||
      (p.remote ? 'Remote' : '') || titleWorkSetup_(title) || saidWorkSetup_(raw.setupText) ||
      (site && site.remote ? 'Remote' : ''),
    description: cleanDescription_(raw.description),
  };
}

/** A job the user edited in the form: trust it, just trim, cap and tidy the link. */
function sanitizeJob_(job) {
  job = job || {};
  var s = function (v, max) { return cleanText_(v).slice(0, max); };
  return {
    company: s(job.company, 200),
    title: s(job.title, 300),
    source: s(job.source, 100),
    link: job.link ? canonicalJobUrl_(job.link) : '',
    salary: s(job.salary, 120),
    dateApplied: isoDate_(job.dateApplied),
    status: s(job.status, 100),
    contactPerson: s(job.contactPerson, 200),
    contactEmail: s(job.contactEmail, 200),
    interviewDate: isoDate_(job.interviewDate),
    notes: String(job.notes || '').trim().slice(0, 5000),
    location: s(job.location, 200),
    workType: s(job.workType, 100),
    workSetup: s(job.workSetup, 40),
  };
}

/* ------------------------------------------------------- column matching */

/** Header names (normalised) that each job field goes into. First match wins. */
var FIELDS_ = {
  company: ['company', 'companyname', 'employer', 'organization', 'organisation'],
  title: ['jobtitle', 'title', 'position', 'role', 'jobname'],
  source: ['source', 'site', 'platform', 'jobboard', 'foundon', 'via'],
  link: ['jobpostinglink', 'postinglink', 'joblink', 'jobpostingurl', 'joburl', 'link', 'url', 'posting'],
  salary: ['salaryrange', 'salary', 'pay', 'payrange', 'compensation', 'rate'],
  dateApplied: ['dateapplied', 'applieddate', 'applied', 'applicationdate', 'appliedon', 'date'],
  status: ['status', 'applicationstatus', 'stage'],
  contactPerson: ['contactperson', 'contact', 'contactname', 'recruiter', 'hiringmanager'],
  contactEmail: ['contactemail', 'email', 'emailaddress', 'recruiteremail'],
  interviewDate: ['interviewdate', 'interview', 'interviewschedule', 'interviewon'],
  notes: ['notes', 'note', 'remarks', 'comments', 'comment'],
  workSetup: ['worksetup', 'workarrangement', 'workingarrangement', 'worksetting', 'workmode', 'workmodel', 'workplacetype'],
};

var DATE_FIELDS_ = { dateApplied: true, interviewDate: true };

/** Map header names to fields: { fieldCol: { company: 0, title: 1, ... }, count }. */
function mapColumns_(names) {
  var keys = (names || []).map(normKey_);
  var taken = {};
  var fieldCol = {};
  var count = 0;
  Object.keys(FIELDS_).forEach(function (field) {
    FIELDS_[field].some(function (alias) {
      for (var i = 0; i < keys.length; i++) {
        if (!taken[i] && keys[i] === alias) {
          taken[i] = true;
          fieldCol[field] = i;
          count++;
          return true;
        }
      }
      return false;
    });
  });
  return { fieldCol: fieldCol, count: count };
}
