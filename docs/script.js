/* Jobsave landing page: the dates in the pictures, the hero's sequence, and links that aren't known yet. */
(function () {
  'use strict';

  /* Dates in the pictures count from today, so the job just applied to says today's date.
     Without this script they show the dates written in the page. */
  var format = new Intl.DateTimeFormat('en-US', { month: 'short', day: 'numeric', year: 'numeric' });
  var now = new Date();
  var two = function (n) { return (n < 10 ? '0' : '') + n; };
  document.querySelectorAll('time[data-days]').forEach(function (t) {
    var d = new Date(now.getFullYear(), now.getMonth(), now.getDate() + Number(t.getAttribute('data-days')));
    t.textContent = format.format(d);
    t.setAttribute('datetime', d.getFullYear() + '-' + two(d.getMonth() + 1) + '-' + two(d.getDate()));
  });

  /* Links still waiting for their address (data-todo, href="#") stay where they are. */
  document.addEventListener('click', function (e) {
    var a = e.target.closest && e.target.closest('a[data-todo]');
    if (a && a.getAttribute('href') === '#') e.preventDefault();
  });

  /* The hero plays once when it comes into view (styles.css times each step), then rests on its last
     frame. With reduced motion the stylesheet shows the last frame and there is nothing to play. */
  var scene = document.querySelector('.scene');
  var replay = document.querySelector('.replay');
  if (!scene || !replay) return;
  var reduce = window.matchMedia('(prefers-reduced-motion: reduce)');
  var LENGTH = 3000;
  var timer = 0;
  var play = function () {
    scene.classList.remove('play');
    void scene.offsetWidth; /* back to the first frame before starting again */
    scene.classList.add('play');
    clearTimeout(timer);
    timer = setTimeout(function () { replay.classList.add('on'); }, LENGTH);
  };
  replay.addEventListener('click', play);
  if (reduce.matches || !('IntersectionObserver' in window)) {
    scene.classList.add('play');
    return;
  }
  var watch = new IntersectionObserver(function (entries) {
    if (!entries.some(function (e) { return e.isIntersecting; })) return;
    watch.disconnect();
    play();
  }, { threshold: 0.35 });
  watch.observe(scene);
})();
