/**
 * Jobsave extension: what is worth a reminder, worked out from the saved jobs alone: an interview today
 * or tomorrow, and an application without a reply for a while (Settings > Reminders). The background says
 * so once a day with a notification; the Jobsave page marks the same jobs and lists them under the
 * filter's Needs follow-up. Uses store.js (jtStageOf, jtHistoryOf).
 *
 * A day is 'yyyy-mm-dd', as Date Applied and Interview Date are kept, in the computer's own time.
 */
var JT_REMIND_ALARM = 'reminders';
/* chrome.storage.local: { day }, the last day reminders were looked at */
var JT_REMIND_KEY = 'reminders';
/* not before 7 in the morning */
var JT_REMIND_HOUR = 7;
/* the choices in Settings: days without a reply */
var JT_FOLLOW_UP_DAYS = [7, 10, 14, 21, 30];
/* and after this many, a follow-up is no longer suggested */
var JT_FOLLOW_UP_UNTIL = 60;

/** A day as milliseconds (UTC midnight, so daylight saving never comes in), or NaN when it isn't one. */
function jtDayTime(day) {
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(String(day || ''));
  if (!m) return NaN;
  var at = new Date(Date.UTC(+m[1], m[2] - 1, +m[3]));
  return at.getUTCMonth() === m[2] - 1 && at.getUTCDate() === +m[3] ? at.getTime() : NaN;
}

/** Days from one day to another: negative when it is before, NaN when either isn't a day. */
function jtDaysBetween(from, to) {
  return Math.round((jtDayTime(to) - jtDayTime(from)) / 86400000);
}

function jtAddDays(day, n) {
  return new Date(jtDayTime(day) + n * 86400000).toISOString().slice(0, 10);
}

/** The day it is here at a time (a Date, or ISO text; now when left out); '' when it isn't a time. */
function jtLocalDay(at) {
  var d = at === undefined ? new Date() : new Date(at);
  return isNaN(d) ? '' : new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 10);
}

/**
 * The day a job's wait for a reply began: applied, interviewed or last followed up, whichever is later.
 * '' when it isn't waiting for one, or when that day isn't known. A day ahead (an interview) is fine: the
 * wait is then less than nothing.
 */
function jtWaitingSince(job) {
  var stage = jtStageOf(job);
  if (job.trashedAt || (stage !== 'applied' && stage !== 'interview')) return '';
  var days = [stage === 'applied' ? job.dateApplied : '', job.interviewDate].filter(function (day) { return !isNaN(jtDayTime(day)); });
  if (!days.length) return '';
  (jtHistoryOf(job.history) || []).forEach(function (x) { if (x.followUp) days.push(jtLocalDay(x.at)); });
  return days.sort().pop();
}

/** Is it time to follow the job up on `today`: `days` days or more without a reply, but not over two months? */
function jtNeedsFollowUp(job, today, days) {
  var waited = jtDaysBetween(jtWaitingSince(job), today);
  return waited >= days && waited <= JT_FOLLOW_UP_UNTIL;
}

/** Days until a job's interview: negative once it has passed, NaN without one. A job in the trash, rejected or withdrawn has none. */
function jtInterviewIn(job, today) {
  return job.trashedAt || jtStageOf(job) === 'closed' ? NaN : jtDaysBetween(today, job.interviewDate);
}

/** Days without a reply before a follow-up is suggested, from the settings. */
function jtFollowUpDays(settings) {
  var days = Math.round(Number(settings.followUpDays));
  return days >= 1 && days <= 365 ? days : JT_SETTINGS.followUpDays;
}

/**
 * What to remind about on `today`: { today, tomorrow, followUp }, lists of jobs, the switches in Settings
 * respected. `last` is the day reminders were last looked at: an application comes up only once, when it
 * has waited long enough, or on the first day after that the browser is open.
 */
function jtRemindersDue(jobs, settings, last, today) {
  var due = { today: [], tomorrow: [], followUp: [] };
  var days = jtFollowUpDays(settings);
  jobs.forEach(function (job) {
    var ahead = settings.remindInterviews ? jtInterviewIn(job, today) : NaN;
    if (ahead === 0) due.today.push(job);
    if (ahead === 1) due.tomorrow.push(job);
    if (settings.remindFollowUps && jtNeedsFollowUp(job, today, days) && !jtNeedsFollowUp(job, last, days)) due.followUp.push(job);
  });
  return due;
}
