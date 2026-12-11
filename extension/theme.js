/**
 * Jobsave extension: the color mode of its pages (Settings > Theme), set before the page is
 * drawn. The choice is "system" (light or dark as the computer is set), "light" or "dark".
 * base.css holds the colors, by data-mode on <html>. Older saved choices such as "slate-dark"
 * (from when there were several themes) count as their mode.
 */
(function () {
  var KEY = 'jtTheme'; /* a copy in this page's storage: chrome.storage answers after the first paint */
  var root = document.documentElement;
  var system = window.matchMedia ? window.matchMedia('(prefers-color-scheme: dark)') : null;
  var choice = 'system';
  try { choice = localStorage.getItem(KEY) || 'system'; } catch (e) { /* storage turned off */ }

  function apply(next) {
    choice = next || 'system';
    var m = /(light|dark)$/.exec(choice);
    var mode = m ? m[1] : system && system.matches ? 'dark' : 'light';
    var switching = root.getAttribute('data-mode') && root.getAttribute('data-mode') !== mode;
    /* switching light and dark: the new colors at once, not faded in by the hover transitions */
    if (switching) root.setAttribute('data-switching', '');
    root.setAttribute('data-mode', mode);
    if (switching) {
      void root.offsetHeight; /* draws the new colors while transitions are off */
      requestAnimationFrame(function () { requestAnimationFrame(function () { root.removeAttribute('data-switching'); }); });
    }
    /* the browser's own parts (scrollbars, date pickers) follow too */
    var meta = document.querySelector('meta[name="color-scheme"]');
    if (meta) meta.setAttribute('content', mode);
    try { localStorage.setItem(KEY, choice); } catch (e) { /* storage turned off */ }
  }

  apply(choice);
  if (system && system.addEventListener) system.addEventListener('change', function () { apply(choice); });
  if (window.chrome && chrome.storage) {
    chrome.storage.sync.get({ theme: 'system' }).then(function (s) { if (s.theme !== choice) apply(s.theme); });
    chrome.storage.onChanged.addListener(function (changes, area) {
      if (area === 'sync' && changes.theme) apply(changes.theme.newValue);
    });
  }
  window.jtTheme = { apply: apply };
})();
