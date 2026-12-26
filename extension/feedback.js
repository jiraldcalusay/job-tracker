/**
 * Jobsave extension: sending the Feedback form's message to Jobsave's inbox. It goes to a function in
 * Jobsave's database, which checks it, limits how much one person can send, and mails it
 * (supabase/feedback.sql). Only the public key goes with it, not a sign-in, so a message isn't tied to
 * an account. When it can't be sent (no function yet, no connection, too many messages) the form keeps
 * the text and offers an email instead. Used by the Jobsave page only; app.js draws the form.
 */
var JT_FEEDBACK = {
  email: 'jobsave.app@gmail.com',
  kinds: { problem: 'A problem', idea: 'An idea', other: 'Something else' },
  /* as in feedback.sql */
  min: 10,
  max: 2000,
  detailsMax: 300,
  /* why a message wasn't sent, by the answer's code */
  why: {
    message: 'Please write between 10 and 2,000 characters.',
    email: 'That doesn’t look like an email address.',
    limit: 'You’ve sent a few messages already. Please wait a while before the next one, or email it.',
    full: 'Jobsave has had a lot of messages today. Please try again tomorrow, or email it.',
    offline: 'Your message couldn’t be sent. Check your internet connection and try again, or email it.',
    other: 'Your message can’t be sent from here right now. You can email it instead.',
  },
};

/** An email address, as strictly as feedback.sql checks one. */
function jtIsEmail(text) {
  return text.length <= 254 && /^[^\s@<>()[\],;:"\\]+@[^\s@<>()[\],;:"\\.]+(\.[^\s@<>()[\],;:"\\.]+)+$/.test(text);
}

/**
 * What goes with a message while its box is ticked, on one line, as the form shows it: versions, the
 * computer's system and language, and the window's size. Nothing about the jobs.
 */
function jtFeedbackDetails() {
  var agent = navigator.userAgentData;
  var brands = (agent && agent.brands) || [];
  /* browsers list a made-up "Not A Brand" too, and what they're built on */
  var brand = brands.find(function (b) { return !/brand|chromium/i.test(b.brand); }) || brands.find(function (b) { return /chromium/i.test(b.brand); });
  var old = /(Edg|OPR|Chrome)\/(\d+)/.exec(navigator.userAgent) || [];
  var browser = brand ? brand.brand + ' ' + brand.version : old[1] ? old[1].replace('Edg', 'Edge') + ' ' + old[2] : '';
  return [
    'Jobsave ' + chrome.runtime.getManifest().version,
    browser,
    (agent && agent.platform) || navigator.platform,
    navigator.language,
    'window ' + window.innerWidth + ' × ' + window.innerHeight + ' at ' + Math.round((window.devicePixelRatio || 1) * 100) + '%',
  ].filter(Boolean).join(' · ').slice(0, JT_FEEDBACK.detailsMax);
}

/** The message as an email in the person's own mail app, for when it can't be sent from here. */
function jtFeedbackMail(m) {
  var subject = 'Jobsave: ' + ({ problem: 'a problem', idea: 'an idea' }[m.kind] || 'a message');
  var address = function (body) {
    return 'mailto:' + JT_FEEDBACK.email + '?subject=' + encodeURIComponent(subject) + '&body=' + encodeURIComponent(body);
  };
  var whole = address(jtFeedbackText(m));
  /* Windows opens addresses of up to about 2,000 characters; a longer message is pasted (it's copied too) */
  return whole.length <= 1900 ? whole : address('(Your message was copied. Paste it here.)');
}

function jtFeedbackText(m) {
  return m.message.trim() + (m.details ? '\n\n--\n' + m.details : '');
}

/** Send { kind, message, email, details }. Returns 'sent', or a code: one of JT_FEEDBACK.why's, or another. */
async function jtSendFeedback(m) {
  var code = await jtPostFeedback(m);
  if (code !== 'busy') return code;
  /* another message was being taken at that moment */
  await new Promise(function (done) { setTimeout(done, 1200); });
  return jtPostFeedback(m);
}

async function jtPostFeedback(m) {
  if (!JT_CLOUD.url || !JT_CLOUD.anonKey) return 'setup';
  var stop = new AbortController();
  var timer = setTimeout(function () { stop.abort(); }, 20000);
  try {
    var res = await fetch(JT_CLOUD.url + '/rest/v1/rpc/send_feedback', {
      method: 'POST',
      headers: { apikey: JT_CLOUD.anonKey, 'Content-Type': 'application/json' },
      body: JSON.stringify({ p_kind: m.kind, p_message: m.message.trim(), p_reply_to: m.email.trim(), p_details: m.details }),
      signal: stop.signal,
    });
    if (!res.ok) return res.status === 404 ? 'setup' : 'failed'; /* not set up yet, or switched off */
    var answer = await res.json();
    return answer && answer.ok ? 'sent' : (answer && answer.code) || 'failed';
  } catch (e) {
    return 'offline';
  } finally {
    clearTimeout(timer);
  }
}
