/**
 * Jobsave extension: Stats, how the search is going, from the open sheet's jobs (not those in its trash):
 * how many applications, how many heard back, what's coming up, and which sites answer. jtStats counts
 * and jtDrawStats draws; nothing leaves the browser. Used by the Jobsave page only. Uses store.js and
 * remind.js.
 */
var JT_STATS_WEEKS = 12;
/* the most sources listed (the rest add up to "Other"), and jobs in each part of Coming up */
var JT_STATS_SOURCES = 8;
var JT_STATS_NEXT = 5;
/* how many days ahead an interview is coming up */
var JT_SOON_DAYS = 14;

/* ------------------------------------------------------------------------ counting */

var JT_STAGE_ORDER = ['saved', 'applied', 'interview', 'offer'];
/* closed with an answer, though a no; "No response" and "Withdrawn" aren't one */
var JT_REFUSED = /reject|declin|unsuccessful|not selected|not hired|no offer|failed/i;

/** The changes of status in a job's history, oldest first. */
function jtStatusChanges(job) {
  return (jtHistoryOf(job.history) || []).filter(function (x) { return !x.followUp; });
}

/**
 * How far a job got ('saved', 'applied', 'interview' or 'offer'), from its status, those it had before
 * and its dates: rejected after an interview still got to the interview. One that's back at "To apply"
 * hasn't been applied to.
 */
function jtReached(job) {
  if (jtStageOf(job) === 'saved') return 'saved';
  var far = isNaN(jtDayTime(job.interviewDate)) ? (job.dateApplied ? 1 : 0) : 2;
  jtStatusChanges(job).map(function (x) { return x.status; }).concat(String(job.status || '')).forEach(function (s) {
    if (!s) return;
    far = Math.max(far, JT_STAGE_ORDER.indexOf(jtStageOf({ status: s })), JT_REFUSED.test(s) ? 1 : 0);
    if (/\boffer|\bhired/i.test(s) && !/\b(no|not)\b/i.test(s)) far = 3; /* "Offer declined" is closed */
  });
  return JT_STAGE_ORDER[far];
}

/** Is it a reply: an interview, an offer or a no? */
function jtIsReply(status) {
  var stage = jtStageOf({ status: status });
  return stage === 'interview' || stage === 'offer' || JT_REFUSED.test(status);
}

/** Has an application been answered? */
function jtHeardBack(job) {
  var reached = jtReached(job);
  return reached === 'interview' || reached === 'offer' ||
    (reached === 'applied' && (JT_REFUSED.test(job.status) || jtStatusChanges(job).some(function (x) { return JT_REFUSED.test(x.status); })));
}

/** Days from applying to the first reply, by when its status was changed; NaN when that isn't known. */
function jtReplyDays(job) {
  var changes = jtStatusChanges(job);
  var i = changes.findIndex(function (x) { return jtIsReply(x.status); });
  if (i < 1) return NaN; /* none, or saved with that status, some time after it came */
  var days = jtDaysBetween(job.dateApplied, jtLocalDay(changes[i].at));
  return days >= 0 ? days : NaN;
}

function jtMedian(list) {
  var sorted = list.slice().sort(function (a, b) { return a - b; });
  var mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 ? sorted[mid] : Math.round((sorted[mid - 1] + sorted[mid]) / 2);
}

/**
 * The numbers Stats shows. `days`: how many without a reply before a follow-up is suggested (Settings).
 * Weeks run from Sunday, like the calendar's.
 */
function jtStats(jobs, days, today) {
  jobs = jobs.filter(function (j) { return !j.trashedAt; });
  var applied = jobs.filter(function (j) { return jtReached(j) !== 'saved'; });
  var heard = applied.filter(jtHeardBack);
  var reached = function (stage) { return applied.filter(function (j) { return JT_STAGE_ORDER.indexOf(jtReached(j)) >= JT_STAGE_ORDER.indexOf(stage); }).length; };
  var replies = applied.map(jtReplyDays).filter(function (n) { return !isNaN(n); });

  var sunday = jtAddDays(today, -new Date(jtDayTime(today)).getUTCDay());
  var weeks = [];
  for (var i = JT_STATS_WEEKS - 1; i >= 0; i--) weeks.push({ start: jtAddDays(sunday, -7 * i), n: 0 });
  var undated = 0;
  var earlier = 0;
  applied.forEach(function (j) {
    var since = jtDaysBetween(weeks[0].start, j.dateApplied);
    if (isNaN(since)) undated++;
    else if (since < 0) earlier++;
    else if (weeks[Math.floor(since / 7)]) weeks[Math.floor(since / 7)].n++; /* not a date after this week */
  });

  var ahead = jobs.map(function (j) { return { job: j, days: jtInterviewIn(j, today) }; })
    .filter(function (x) { return x.days >= 0; })
    .sort(function (a, b) { return a.days - b.days; });
  var followUp = jobs.filter(function (j) { return jtNeedsFollowUp(j, today, days); })
    .map(function (j) { return { job: j, days: jtDaysBetween(jtWaitingSince(j), today) }; })
    .sort(function (a, b) { return b.days - a.days; });

  return {
    today: today,
    jobs: jobs.length,
    applied: applied.length,
    heard: heard.length,
    interviews: reached('interview'),
    offers: reached('offer'),
    /* still open and without a reply */
    waiting: applied.filter(function (j) { return jtStageOf(j) !== 'closed' && !jtHeardBack(j); }).length,
    /* of a few replies there's no "usual" */
    replyDays: replies.length >= 3 ? jtMedian(replies) : null,
    weeks: weeks,
    undated: undated,
    earlier: earlier,
    sources: jtSourceStats(applied),
    ahead: ahead,
    soon: ahead.filter(function (x) { return x.days <= JT_SOON_DAYS; }),
    followUp: followUp,
  };
}

/** Applications and replies by source, most applications first: [{ name, applied, heard }]. */
function jtSourceStats(applied) {
  var by = new Map();
  applied.forEach(function (j) {
    var name = String(j.source || '').trim() || 'No source';
    var key = name.toLowerCase();
    if (!by.has(key)) by.set(key, { name: name, applied: 0, heard: 0 });
    by.get(key).applied++;
    if (jtHeardBack(j)) by.get(key).heard++;
  });
  var list = Array.from(by.values()).sort(function (a, b) { return b.applied - a.applied || a.name.localeCompare(b.name); });
  if (list.length <= JT_STATS_SOURCES + 1) return list;
  var rest = list.splice(JT_STATS_SOURCES);
  return list.concat({
    name: rest.length + ' others',
    applied: rest.reduce(function (n, x) { return n + x.applied; }, 0),
    heard: rest.reduce(function (n, x) { return n + x.heard; }, 0),
  });
}

/** The chart's scale: whole numbers in even steps, at most four of them, up to at least 4. */
function jtAxis(most) {
  var step = 1;
  for (var i = 0; Math.ceil(most / step) > 4; i++) step = [1, 2, 5][i % 3] * Math.pow(10, Math.floor(i / 3));
  return { step: step, top: Math.max(4, step * Math.ceil(most / step)) };
}

/* ------------------------------------------------------------------------- drawing */

var JT_DAY_TEXT = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', timeZone: 'UTC' });
var JT_DAY_YEAR_TEXT = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric', timeZone: 'UTC' });
var JT_WEEKDAY_TEXT = new Intl.DateTimeFormat('en-US', { weekday: 'short', month: 'short', day: 'numeric', timeZone: 'UTC' });

/** A day in few letters: "Dec 21", with the year when it isn't `today`'s; what was typed when it isn't a day. */
function jtShortDay(day, today) {
  var at = jtDayTime(day);
  if (isNaN(at)) return String(day || '');
  return (!today || day.slice(0, 4) === today.slice(0, 4) ? JT_DAY_TEXT : JT_DAY_YEAR_TEXT).format(at);
}

/** "Dec 20 – 26", or "Nov 29 – Dec 5". */
function jtWeekName(start) {
  var end = jtAddDays(start, 6);
  return jtShortDay(start) + ' – ' + (end.slice(0, 7) === start.slice(0, 7) ? String(+end.slice(8)) : jtShortDay(end));
}

/* the chart shown as a table instead, until the page closes */
var jtWeeksAsTable = false;

/**
 * Draw them in `box`. `ui`: h and icon (app.js), open(id) for a job's details, followUps() for the list
 * of jobs to follow up. Drawn again only when something in it changed, so a redraw takes no focus.
 */
function jtDrawStats(box, stats, ui) {
  var next = function (x) { return [x.job.id, x.job.title, x.job.company, x.days]; };
  var text = JSON.stringify([stats, stats.ahead.map(next), stats.followUp.map(next)], function (key, value) { return key === 'job' ? undefined : value; });
  if (box.dataset.drawn === text) return;
  box.dataset.drawn = text;
  var h = ui.h;
  var many = function (n, word) { return n + ' ' + word + (n === 1 ? '' : 's'); };
  var share = function (n) { return Math.round((n / stats.applied) * 100) + '%'; };

  var tile = function (label, value, note) {
    return h('div', { class: 'stat-tile' }, h('p', { class: 'stat-label' }, label), h('p', { class: 'stat-value' }, String(value)), h('p', { class: 'stat-note' }, note || ''));
  };
  var week = stats.weeks[stats.weeks.length - 1].n;
  var tiles = h('div', { class: 'stat-tiles' },
    tile('Applications', stats.applied, week ? week + ' this week' : 'None yet this week'),
    tile('Heard back', stats.heard, !stats.applied ? '' : share(stats.heard) + (stats.replyDays === null ? ' of applications' : stats.replyDays < 2 ? ', usually within a day' : ', usually in about ' + stats.replyDays + ' days')),
    tile('Interviews', stats.interviews, stats.ahead.length ? stats.ahead.length + ' coming up' : 'None coming up'),
    tile('Offers', stats.offers, stats.offers ? share(stats.offers) + ' of applications' : ''),
    tile('No reply yet', stats.waiting, stats.followUp.length
      ? h('button', { type: 'button', class: 'link-btn', 'data-key': 'follow-up', onclick: ui.followUps }, stats.followUp.length + ' to follow up')
      : stats.waiting ? 'None to follow up yet' : ''));

  var heading = function (id, words) {
    var more = Array.prototype.slice.call(arguments, 2);
    return h.apply(null, ['div', { class: 'stat-head' }, h('h2', { id: id }, words)].concat(more));
  };

  var weeksCard = h('section', { class: 'stat-card weeks', 'aria-labelledby': 'weeksHead' });
  var drawWeeks = function (focus) {
    var toggle = h('button', { type: 'button', class: 'link-btn', 'data-key': 'as-table', onclick: function () {
      jtWeeksAsTable = !jtWeeksAsTable;
      drawWeeks(true);
    } }, jtWeeksAsTable ? 'Show as chart' : 'Show as table');
    var left = [
      stats.earlier ? many(stats.earlier, 'earlier application') : '',
      stats.undated ? (stats.earlier ? stats.undated : many(stats.undated, 'application')) + ' without a date' : '',
    ].filter(Boolean).join(' and ');
    var one = stats.earlier + stats.undated === 1;
    weeksCard.replaceChildren(
      heading('weeksHead', 'Applications a week', toggle),
      jtWeeksAsTable ? jtWeeksTable(stats, h) : jtWeeksChart(stats, h, many),
      h('p', { class: 'fine' }, 'The last ' + JT_STATS_WEEKS + ' weeks, by date applied.' + (left ? ' ' + left[0].toUpperCase() + left.slice(1) + (one ? ' isn’t shown.' : ' aren’t shown.') : '')),
    );
    if (focus) toggle.focus();
  };
  drawWeeks();

  var nextItem = function (x, when, what) {
    return h('li', {}, h('button', { type: 'button', class: 'next-item', 'data-key': 'next-' + x.job.id, onclick: function () { ui.open(x.job.id); } },
      h('span', { class: 'next-job' }, h('b', {}, x.job.title || x.job.company || 'Untitled job'), x.job.title && x.job.company ? h('span', {}, x.job.company) : null),
      h('span', { class: 'next-when ' + what }, when)));
  };
  var nothing = !stats.soon.length && !stats.followUp.length;
  var extra = stats.soon.length - JT_STATS_NEXT;
  var nextCard = h('section', { class: 'stat-card next', 'aria-labelledby': 'nextHead' },
    heading('nextHead', 'Coming up'),
    nothing ? h('p', { class: 'next-none' }, 'No interviews in the next two weeks, and nothing to follow up.') : null,
    stats.soon.length ? h('h3', {}, 'Interviews') : null,
    stats.soon.length ? h.apply(null, ['ul', { class: 'next-list' }].concat(stats.soon.slice(0, JT_STATS_NEXT).map(function (x) {
      return nextItem(x, x.days === 0 ? 'Today' : x.days === 1 ? 'Tomorrow' : JT_WEEKDAY_TEXT.format(jtDayTime(x.job.interviewDate)), 'interview');
    }))) : null,
    extra > 0 ? h('p', { class: 'fine' }, 'And ' + extra + ' more.') : null,
    stats.followUp.length ? h('h3', {}, 'To follow up') : null,
    stats.followUp.length ? h.apply(null, ['ul', { class: 'next-list' }].concat(stats.followUp.slice(0, JT_STATS_NEXT).map(function (x) {
      return nextItem(x, many(x.days, 'day'), 'wait');
    }))) : null,
    stats.followUp.length > JT_STATS_NEXT
      ? h('p', { class: 'fine' }, h('button', { type: 'button', class: 'link-btn', 'data-key': 'all-follow-ups', onclick: ui.followUps }, 'Show all ' + stats.followUp.length))
      : null);

  var most = Math.max.apply(null, [1].concat(stats.sources.map(function (s) { return s.applied; })));
  var sources = !stats.sources.length ? null : h('section', { class: 'stat-card', 'aria-labelledby': 'sourcesHead' },
    heading('sourcesHead', 'Where you applied'),
    h('table', { class: 'stat-table sources' },
      h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Source'), h('th', { scope: 'col' }, 'Applications'), h('th', { scope: 'col' }, 'Heard back'))),
      h.apply(null, ['tbody', {}].concat(stats.sources.map(function (s) {
        return h('tr', {},
          h('th', { scope: 'row', title: s.name }, s.name),
          h('td', {}, h('span', { class: 'src-track' },
            h('span', { class: 'src-bar', style: '--part:' + s.applied / most, 'aria-hidden': 'true' }), h('span', { class: 'src-n' }, String(s.applied)))),
          h('td', {}, String(s.heard) + ' ', h('span', { class: 'dim' }, '(' + Math.round((s.heard / s.applied) * 100) + '%)')));
      })))));

  /* the keyboard stays where it was: on a job, a week, or one of the buttons */
  var had = box.contains(document.activeElement) ? document.activeElement.dataset.key : '';
  box.replaceChildren(h.apply(null, ['div', { class: 'stats-in' }].concat(
    tiles,
    stats.applied ? null : h('p', { class: 'stats-first' }, 'These numbers start with your first application.'),
    h('div', { class: 'stats-cols' }, weeksCard, nextCard),
    sources || [])));
  var back = had && Array.from(box.querySelectorAll('[data-key]')).find(function (el) { return el.dataset.key === had; });
  if (back) back.focus({ preventScroll: true });
}

/**
 * Applications a week, a column for each. The highest and the latest have their number over them; every
 * other one shows it when the pointer is anywhere in its strip, or the keyboard is on it (one tab stop,
 * then the arrow keys).
 */
function jtWeeksChart(stats, h, many) {
  var weeks = stats.weeks;
  var last = weeks.length - 1;
  var most = Math.max.apply(null, weeks.map(function (w) { return w.n; }));
  var axis = jtAxis(most);
  var high = weeks.findIndex(function (w) { return w.n === most; });
  var lines = [];
  for (var v = 0; v <= axis.top; v += axis.step) {
    lines.push(h('div', { class: 'wk-line' + (v ? '' : ' base'), style: 'bottom:' + (v / axis.top) * 100 + '%' }, h('span', {}, String(v))));
  }
  var columns = weeks.map(function (w, i) {
    var name = i === last ? 'This week' : jtWeekName(w.start);
    var height = (w.n / axis.top) * 100;
    return h('div', { class: 'wk-col', role: 'img', tabindex: i === last ? '0' : '-1', 'data-key': 'week-' + i, 'aria-label': name + ': ' + many(w.n, 'application') },
      w.n ? h('span', { class: 'wk-bar', style: 'height:' + height + '%' }) : null,
      w.n && (i === high || i === last) ? h('span', { class: 'wk-n', style: 'bottom:' + height + '%' }, String(w.n)) : null,
      h('span', { class: 'wk-tip' + (i < 2 ? ' start' : i > last - 2 ? ' end' : ''), style: 'bottom:' + height + '%' }, h('b', {}, many(w.n, 'application')), name));
  });
  var plot = h.apply(null, ['div', { class: 'wk-plot', role: 'group', 'aria-label': 'Applications a week, for the last ' + weeks.length + ' weeks', onkeydown: function (e) {
    var at = columns.indexOf(document.activeElement);
    var to = { ArrowLeft: at - 1, ArrowRight: at + 1, Home: 0, End: last }[e.key];
    if (at < 0 || to === undefined) return;
    e.preventDefault();
    if (!columns[to]) return;
    columns[at].tabIndex = -1;
    columns[to].tabIndex = 0;
    columns[to].focus();
  } }].concat(lines, columns));
  return h('div', { class: 'wk-chart' }, plot,
    h.apply(null, ['div', { class: 'wk-names', 'aria-hidden': 'true' }].concat(weeks.map(function (w) { return h('span', {}, jtShortDay(w.start)); }))));
}

/** The same as a table, the latest week first. */
function jtWeeksTable(stats, h) {
  return h('table', { class: 'stat-table' },
    h('thead', {}, h('tr', {}, h('th', { scope: 'col' }, 'Week'), h('th', { scope: 'col' }, 'Applications'))),
    h.apply(null, ['tbody', {}].concat(stats.weeks.slice().reverse().map(function (w, i) {
      return h('tr', {}, h('th', { scope: 'row' }, i ? jtWeekName(w.start) : 'This week'), h('td', {}, String(w.n)));
    }))));
}
