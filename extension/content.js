/**
 * Jobsave extension: content script on job sites.
 *
 * When you click an Apply button, it reads the job from the page right away
 * (before the site moves on to its application form) and hands it to the
 * extension, which adds it to your list if "Add jobs when I click Apply" is
 * on. extractor.js (loaded first) provides trackJobBookmarklet_().
 */

/* "Apply", "Apply now", "Apply with Indeed", "Quick apply", "Easy Apply", "Apply on company site", ... */
var JOB_TRACKER_APPLY_TEXT = /^(easy |quick |1-click |one-click |express )?apply( now| here| online| today)?( (with|using)( your)? (indeed|linkedin|seek|jobstreet|jobsdb|resume|cv)( apply| resume| profile)?| for (this|the) (job|position|role)| on (the )?(company|employer)('s)? (site|website)| on company site| externally)?$/i;
/* Known Apply buttons: SEEK/JobStreet, Indeed, LinkedIn, SmartRecruiters ("I'm interested"), Workday */
var JOB_TRACKER_APPLY_MARKERS = '[data-automation="job-detail-apply"], #indeedApplyButton, .jobs-apply-button, [data-sr-track^="apply"], [data-automation-id="adventureButton"]';
/* "Apply" inside menus and search filters is not a job application */
var JOB_TRACKER_NOT_HERE = '[role="menu"], [role="listbox"], form[role="search"], [data-automation*="filter" i], [data-testid*="filter" i]';
/* nor is a filter itself: LinkedIn's "Easy Apply" is a radio button when signed in ("Easy Apply filter.", not
   "Easy Apply to Filter Technician at Acme"), and a link to the same search with f_AL=true when not */
var JOB_TRACKER_TOGGLE = '[role="radio"], [role="checkbox"], [role="switch"], [aria-checked], [aria-label$="filter" i], [aria-label$="filter." i], a[href*="f_AL="]:not([href*="/jobs/view/"])';
/* The last steps on the career platforms, for an application that began without Apply (the form is
   under the posting) or on a page Jobsave can't see: sent as `late`, so a job already saved shows nothing */
var JOB_TRACKER_SUBMIT_TEXT = /^(?:submit|send)(?: my| your| this| the)? application$/i;
var JOB_TRACKER_SUBMIT_SITES = /(^|\.)(greenhouse\.io|lever\.co|ashbyhq\.com|workable\.com|smartrecruiters\.com|myworkday(jobs|site)\.com)$/i;
/* Workday's ways to start, in the dialog its Apply opens */
var JOB_TRACKER_LATE_MARKERS = '[data-automation-id="applyManually"], [data-automation-id="autofillWithResume"], [data-automation-id="useMyLastApplication"]';
/* in a pop-up a bare "Apply" applies settings or filters, but "Apply now" or "Apply with Indeed" are real */
var JOB_TRACKER_POPUP = '[role="dialog"], [aria-modal="true"]';
var JOB_TRACKER_CLICKABLE = 'a, button, [role="button"], input[type="submit"], input[type="button"]';
var jobTrackerLastSent = 0;

/** The Apply button or link that `target` is part of, or null. */
function jobTrackerApplyButton(target) {
  var el = target && target.closest ? target.closest(JOB_TRACKER_CLICKABLE) : null;
  if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true' || el.closest(JOB_TRACKER_NOT_HERE)) return null;
  if (el.matches(JOB_TRACKER_TOGGLE)) return null;
  if (el.matches(JOB_TRACKER_APPLY_MARKERS)) return el;
  var host = window.location.hostname;
  /* OnlineJobs.ph: a job's page has one form, which goes to its application */
  if (/(^|\.)onlinejobs\.ph$/i.test(host) && /^\/jobseekers\/job\//.test(window.location.pathname) && el.matches('form[action$="/apply"] [type="submit"], form[action$="/apply"] button:not([type="button"])')) return el;
  /* Lever's list: every "Apply" there only opens the posting */
  if (/(^|\.)lever\.co$/i.test(host) && !/\/[0-9a-f]{8}-/i.test(window.location.pathname)) return null;
  var popup = !!el.closest(JOB_TRACKER_POPUP);
  var labels = [el.innerText, el.textContent, el.value, el.getAttribute('aria-label'), el.getAttribute('title')];
  if (/(^|\.)linkedin\.com$/i.test(host) && /^\/jobs\//.test(window.location.pathname)) {
    /* New LinkedIn buttons include an external-link SVG label, or identify the
       action as "Apply to <job title>" instead of using the old button class. */
    var plain = el.cloneNode(true);
    Array.prototype.forEach.call(plain.querySelectorAll('svg, img, [aria-hidden="true"]'), function (n) { n.remove(); });
    labels.push(plain.textContent);
    if (!popup && /^(?:easy\s+)?apply\s+to\s+.+/i.test(el.getAttribute('aria-label') || '')) return el;
  }
  for (var i = 0; i < labels.length; i++) {
    var label = String(labels[i] || '').replace(/\(.*?\)/g, ' ').replace(/,?\s*opens (in )?(a )?new (tab|window)/i, ' ').replace(/[\s​]+/g, ' ').trim();
    if (label && label.length <= 40 && JOB_TRACKER_APPLY_TEXT.test(label) && !(popup && /^apply$/i.test(label))) return el;
  }
  return null;
}

/** The button that sends an application on a career platform (see JOB_TRACKER_SUBMIT_TEXT), or null. */
function jobTrackerSubmitButton(target) {
  var el = target && target.closest ? target.closest(JOB_TRACKER_CLICKABLE) : null;
  if (!el || el.disabled || el.getAttribute('aria-disabled') === 'true' || !JOB_TRACKER_SUBMIT_SITES.test(window.location.hostname)) return null;
  if (el.matches(JOB_TRACKER_LATE_MARKERS)) return el;
  var said = [el.innerText, el.textContent, el.value, el.getAttribute('aria-label')].some(function (label) {
    return JOB_TRACKER_SUBMIT_TEXT.test(String(label || '').replace(/\s+/g, ' ').trim());
  });
  return said ? el : null;
}

/** What was clicked: the button or link, even when it is part of a web component (shadow DOM). */
function jobTrackerTarget(e) {
  var path = e.composedPath ? e.composedPath() : [];
  for (var i = 0; i < path.length; i++) {
    if (path[i].nodeType === 1 && path[i].matches(JOB_TRACKER_CLICKABLE)) return path[i];
  }
  return e.target;
}

/** Read the job and tell the extension. Returns the message it sent (or null). */
function jobTrackerOnClick(target) {
  var applyButton = jobTrackerApplyButton(target);
  var late = !applyButton;
  if (late) applyButton = jobTrackerSubmitButton(target);
  if (!applyButton || Date.now() - jobTrackerLastSent < 4000) return null;
  var job = null;
  /* the button tells which job it is; if this frame can't show the job, the extension reads the
     page as the right-click menu does */
  try { job = trackJobBookmarklet_(applyButton); } catch (e) { /* job stays null */ }
  jobTrackerLastSent = Date.now();
  var msg = late ? { type: 'apply-clicked', job: job, late: true } : { type: 'apply-clicked', job: job };
  try { chrome.runtime.sendMessage(msg); } catch (e) { /* the extension was reloaded; this page needs a refresh */ }
  return msg;
}

/* at the window, so a page that stops the click on its way can't hide it */
window.addEventListener('click', function (e) { if (e.isTrusted) jobTrackerOnClick(jobTrackerTarget(e)); }, true);
window.addEventListener('auxclick', function (e) { if (e.isTrusted && e.button === 1) jobTrackerOnClick(jobTrackerTarget(e)); }, true);
