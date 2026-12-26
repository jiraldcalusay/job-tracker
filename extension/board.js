/**
 * Jobsave extension: the board, the table's jobs in five columns, one for each stage (JT_STAGES in
 * store.js). A click opens a job's details; dragging it shows the statuses each column stands for, and
 * dropping it on one gives it that status. Used by the Jobsave page only; app.js hands it what it needs.
 */
/* how many jobs a column shows at first, and with each "Show more" */
var JT_LANE_PAGE = 50;

/**
 * `ui` (app.js): box, h, icon, statusPill, initials, isFresh(job), dateFor(job) (the card's date, or a
 * button to add one), open(id), pickStatus(button, job), setStatus(id, status), trackPointer, edgeStep,
 * width() (the window's), hold(on), which keeps the page from redrawing during a drag, and redraw(), which
 * draws the board again at once.
 * Returns { draw, clear, card }.
 */
function jtBoard(ui) {
  var h = ui.h;
  var box = ui.box;
  var jobs = [];
  var scope = null; /* the sheet, filter and search last drawn */
  var limits = {}; /* stage: how many of its jobs show, after "Show more" */
  var stop = ''; /* the job Tab goes to; the arrow keys go to the others */
  var dragged = false; /* the last press became a drag: the click that ends it opens nothing */

  var cardsOf = function (lane) { return Array.from(lane.querySelectorAll('.job-card')); };
  var card = function (id) { return cardsOf(box).find(function (c) { return c.dataset.id === id; }) || null; };
  var buttonsOf = function (c) { return Array.from(c.querySelectorAll('.card-open, .card-status, .card-add')); };
  var limitOf = function (stage) { return limits[stage] || JT_LANE_PAGE; };

  /**
   * Draw `list`, in its order. `where`: the sheet, filter and search, as text: when it changes, every column
   * is back to its first jobs. `wanted`: a job to show, however far down its column. `tip`: say in an
   * empty "To apply" how jobs get there.
   */
  function draw(list, where, wanted, tip) {
    if (where !== scope) limits = {};
    scope = where;
    jobs = list;
    var lanes = JT_STAGES.map(function (stage) {
      var mine = list.filter(function (j) { return jtStageOf(j) === stage.key; });
      var at = wanted ? mine.findIndex(function (j) { return j.id === wanted; }) : -1;
      if (at >= limitOf(stage.key)) limits[stage.key] = (Math.floor(at / JT_LANE_PAGE) + 1) * JT_LANE_PAGE;
      return laneFor(stage, mine, tip);
    });
    var had = focused();
    box.replaceChildren.apply(box, lanes);
    var first = card(stop) || box.querySelector('.job-card');
    if (first) stopAt(first);
    if (had) focusAgain(had);
  }

  function clear() {
    if (box.firstChild) box.replaceChildren();
    jobs = [];
  }

  function laneFor(stage, mine, tip) {
    var key = stage.key;
    var rest = mine.length - limitOf(key);
    var more = function () {
      var from = limitOf(key);
      limits[key] = from + JT_LANE_PAGE;
      ui.redraw();
      var next = cardsOf(box.querySelector('.lane[data-stage="' + key + '"]'))[from];
      if (next) focusOn(next, 'card-open');
    };
    return h('section', { class: 'lane', 'data-stage': key, 'aria-labelledby': 'lane-' + key },
      h('header', { class: 'lane-head' }, h('h2', { id: 'lane-' + key }, stage.label), h('span', { class: 'lane-n' }, String(mine.length))),
      h.apply(null, ['div', { class: 'lane-cards' }].concat(mine.slice(0, limitOf(key)).map(cardFor))),
      rest > 0 ? h('button', { type: 'button', class: 'link-btn lane-more', onclick: more }, 'Show ' + Math.min(rest, JT_LANE_PAGE) + ' more') : null,
      tip && key === 'saved' && !mine.length
        ? h('p', { class: 'lane-tip' }, 'Found a job to apply to later? Right-click its page and choose ', h('b', {}, 'Save for later'), '.')
        : null);
  }

  function cardFor(job) {
    var line = [job.salary, job.workSetup].filter(Boolean).join(' · ');
    var name = job.title || 'No job title';
    var company = job.company || '';
    var status = h('button', {
      type: 'button', class: 'card-status', tabindex: '-1', 'aria-haspopup': 'menu', 'aria-expanded': 'false',
      'aria-label': 'Status: ' + (job.status || 'none') + '. Change it', title: 'Change the status',
      onclick: function (e) { ui.pickStatus(e.currentTarget, job); },
    }, job.status ? ui.statusPill(job.status) : h('span', { class: 'pill menu-none' }, 'No status'));
    /* a click anywhere on it opens it, except on those two buttons, or as it's let go after a drag */
    var open = function (e) { if (!e.target.closest('.card-status, .card-add') && !(e.detail && dragged)) ui.open(job.id); };
    return h('article', { class: 'job-card' + (ui.isFresh(job) ? ' fresh' : ''), 'data-id': job.id, onclick: open },
      h('div', { class: 'card-top' },
        h('span', { class: 'card-badge' + (company ? '' : ' missing'), style: '--hue:' + jtHueOf(company), 'aria-hidden': 'true' }, company ? ui.initials(company) : '?'),
        h('span', { class: 'card-company' + (company ? '' : ' missing'), title: company.length > 24 ? company : null }, company || 'No company'),
        job.favorite ? h('span', { class: 'fav-star', role: 'img', 'aria-label': 'Favorite', title: 'Favorite' }, ui.icon('star', 'fav')) : null),
      h('button', {
        type: 'button', class: 'card-open' + (job.title ? '' : ' missing'), tabindex: '-1', 'aria-haspopup': 'dialog', title: name.length > 50 ? name : null,
      }, h('span', {}, name)),
      line ? h('p', { class: 'card-line', title: line.length > 32 ? line : null }, line) : null,
      h('div', { class: 'card-foot' }, status, ui.dateFor(job)));
  }

  /* ------------------------------------------------------------------ from the keyboard */

  /** Tab stops at one card (its buttons); the arrow keys move between them. */
  function stopAt(c) {
    stop = c.dataset.id;
    cardsOf(box).forEach(function (other) {
      buttonsOf(other).forEach(function (b) { b.tabIndex = other === c ? 0 : -1; });
    });
  }

  /** Which of a card's buttons has the focus: { id, part }, or null. */
  function focused() {
    var el = document.activeElement;
    var c = el && el.closest && box.contains(el) ? el.closest('.job-card') : null;
    return c && { id: c.dataset.id, part: ['card-status', 'card-add', 'card-open'].find(function (x) { return el.classList.contains(x); }) || 'card-open' };
  }

  /** The same one after a redraw, wherever the card is now (or the one Tab stops at, when it's gone). */
  function focusAgain(had) {
    var c = card(had.id) || box.querySelector('.job-card');
    if (c) (c.querySelector('.' + had.part) || c.querySelector('.card-open')).focus({ preventScroll: true });
  }

  function focusOn(c, part) {
    (c.querySelector('.' + part) || c.querySelector('.card-open')).focus({ preventScroll: true });
    if (c.scrollIntoView) c.scrollIntoView({ block: 'nearest', inline: 'nearest' }); /* clear of the bars: scroll-margin in app.css */
  }

  /** The card level with this one in the next column that has any, to the left (-1) or right (1). */
  function beside(c, step) {
    var lanes = Array.from(box.children);
    var lane = c.closest('.lane');
    var level = cardsOf(lane).indexOf(c);
    for (var i = lanes.indexOf(lane) + step; lanes[i]; i += step) {
      var there = cardsOf(lanes[i]);
      if (there.length) return there[Math.min(level, there.length - 1)];
    }
    return null;
  }

  box.addEventListener('keydown', function (e) {
    var c = e.target.closest('.job-card');
    if (!c || e.ctrlKey || e.metaKey || e.altKey || e.shiftKey) return;
    var all = cardsOf(c.closest('.lane'));
    var go = {
      ArrowUp: function () { return c.previousElementSibling; },
      ArrowDown: function () { return c.nextElementSibling; },
      ArrowLeft: function () { return beside(c, -1); },
      ArrowRight: function () { return beside(c, 1); },
      Home: function () { return all[0]; },
      End: function () { return all[all.length - 1]; },
    }[e.key];
    if (!go) return;
    e.preventDefault();
    var to = go();
    if (to) focusOn(to, focused().part);
  });
  box.addEventListener('focusin', function (e) {
    var c = e.target.closest('.job-card');
    if (c && c.dataset.id !== stop) stopAt(c);
  });

  /* --------------------------------------------------------------------------- dragging */

  box.addEventListener('pointerdown', function (e) {
    dragged = false;
    var c = e.target.closest('.job-card');
    if (!c || e.button !== 0 || e.pointerType === 'touch' || e.target.closest('.card-status, .card-add')) return;
    var id = c.dataset.id;
    var from = { x: e.clientX, y: e.clientY };
    var drag = null;
    ui.trackPointer(function (ev) {
      if (!drag) {
        if (Math.hypot(ev.clientX - from.x, ev.clientY - from.y) < 5) return;
        drag = begin(id, from);
        if (!drag) return;
      }
      drag.x = ev.clientX;
      drag.y = ev.clientY;
      over(drag, ev.target);
    }, function (keep) { if (drag) end(drag, keep); });
  });

  function begin(id, from) {
    var c = card(id);
    var job = jobs.find(function (j) { return j.id === id; });
    if (!c || !job) return null; /* deleted meanwhile, in another tab */
    dragged = true;
    ui.hold(true);
    var r = c.getBoundingClientRect();
    var ghost = c.cloneNode(true);
    ghost.classList.add('card-ghost');
    ghost.removeAttribute('data-id');
    ghost.setAttribute('aria-hidden', 'true');
    ghost.style.width = r.width + 'px';
    document.body.append(ghost);
    document.body.classList.add('card-moving');
    c.classList.add('moving');
    /* over each column, the statuses a job gets there, always within the window */
    var zones = JT_STAGES.map(function (stage) {
      var list = stage.statuses.map(function (s) {
        var now = jtSameStatus(s, job.status);
        return h('div', { class: 'drop-zone' + (now ? ' now' : ''), 'data-status': s }, ui.statusPill(s), now ? h('span', {}, 'Its status now') : null);
      });
      var zone = h('div', { class: 'drop-zones', 'aria-hidden': 'true' }, h.apply(null, ['div', { class: 'drop-list' }].concat(list)));
      box.querySelector('.lane[data-stage="' + stage.key + '"]').append(zone);
      return zone;
    });
    var drag = { id: id, card: c, ghost: ghost, zones: zones, zone: null, dx: from.x - r.left, dy: from.y - r.top, x: from.x, y: from.y, frame: 0 };
    /* near either side of a window too narrow for five columns, the page scrolls */
    var tick = function () {
      var step = ui.edgeStep(drag.x, 48, ui.width() - 48);
      var before = window.scrollX;
      if (step) window.scrollBy(step, 0);
      if (window.scrollX !== before) over(drag, document.elementFromPoint(drag.x, drag.y));
      drag.frame = requestAnimationFrame(tick);
    };
    drag.frame = requestAnimationFrame(tick);
    return drag;
  }

  function over(drag, target) {
    var zone = target && target.closest ? target.closest('.drop-zone') : null;
    if (zone !== drag.zone) {
      if (drag.zone) drag.zone.classList.remove('over');
      if (zone) zone.classList.add('over');
      drag.zone = zone;
    }
    drag.ghost.style.transform = 'translate(' + (drag.x - drag.dx) + 'px, ' + (drag.y - drag.dy) + 'px)';
  }

  /** Let go: on a status, the job gets it; anywhere else, or after Esc, nothing changes. */
  function end(drag, keep) {
    cancelAnimationFrame(drag.frame);
    drag.ghost.remove();
    drag.zones.forEach(function (z) { z.remove(); });
    drag.card.classList.remove('moving');
    document.body.classList.remove('card-moving');
    ui.hold(false);
    if (keep && drag.zone && !drag.zone.classList.contains('now')) ui.setStatus(drag.id, drag.zone.dataset.status);
  }

  return { draw: draw, clear: clear, card: card };
}
