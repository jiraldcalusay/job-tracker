/* Jobsave landing page: the dates in the pictures, the hero's sequence, and links that aren't known yet. */
(function () {
  'use strict';

  /* Dates in the pictures count from today, so the job just applied to says today's date.
     Without this script they show the dates written in the page.
     data-days: that many days from today; data-short leaves out this year, as the board does.
     data-week: the Sunday of the week that many weeks from this one, as Stats names them. */
  var format = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  var brief = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric' });
  var now = new Date();
  var two = function (n) { return (n < 10 ? '0' : '') + n; };
  document.querySelectorAll('time[data-days], time[data-week]').forEach(function (t) {
    var week = t.getAttribute('data-week');
    var days = week === null ? Number(t.getAttribute('data-days')) : 7 * Number(week) - now.getDay();
    var d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + days);
    var short = week !== null || (t.hasAttribute('data-short') && d.getFullYear() === now.getFullYear());
    t.textContent = (short ? brief : format).format(d);
    t.setAttribute('datetime', d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()));
  });

  /* Links still waiting for their address (data-todo, href="#") stay where they are. */
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[data-todo]');
    if (a && a.getAttribute('href') === '#') e.preventDefault();
  });

  /* The hero plays on a loop while it is in view (styles.css times each step): the sequence, a rest on its
     last frame, a short beat on the first, then again. Out of view it stops. With reduced motion the
     stylesheet shows the last frame and there is nothing to play. */
  var scene = document.querySelector('.scene');
  if (!scene) return;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  if (reduce.matches || !('IntersectionObserver' in window)) {
    scene.classList.add('play');
    return;
  }
  var LENGTH = 3000; /* the sequence */
  var HOLD = 3200; /* resting on the last frame */
  var GAP = 700; /* on the first frame, before it starts again */
  var timer = 0;
  var play = function () {
    scene.classList.remove('play');
    void scene.offsetWidth; /* back to the first frame before starting */
    scene.classList.add('play');
    timer = setTimeout(function () {
      scene.classList.remove('play'); /* the first frame, with no transitions to get there */
      timer = setTimeout(play, GAP);
    }, LENGTH + HOLD);
  };
  new IntersectionObserver(function (entries) {
    var seen = entries.some(function (e) { return e.isIntersecting; });
    clearTimeout(timer);
    timer = 0;
    if (seen) play();
    else scene.classList.add('play'); /* resting on the last frame while away */
  }, { threshold: 0.35 }).observe(scene);
})();
