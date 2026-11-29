/**
 * Job Tracker extension: line icons (24px grid, Lucide-style) for the Job Tracker page
 * and the popup. jtIcon(name) makes an <svg>; jtHydrateIcons() swaps every
 * <i data-icon="name"> placeholder in the page for its icon.
 */
var JT_ICONS = {
  plus: [['path', 'M5 12h14'], ['path', 'M12 5v14']],
  link: [['path', 'M10 13a5 5 0 0 0 7.54.54l3-3a5 5 0 0 0-7.07-7.07l-1.72 1.71'], ['path', 'M14 11a5 5 0 0 0-7.54-.54l-3 3a5 5 0 0 0 7.07 7.07l1.71-1.71']],
  search: [['circle', { cx: 11, cy: 11, r: 7.5 }], ['path', 'm21 21-4.35-4.35']],
  filter: [['path', 'M3 6h18'], ['path', 'M7 12h10'], ['path', 'M10 18h4']],
  download: [['path', 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4'], ['path', 'm7 10 5 5 5-5'], ['path', 'M12 15V3']],
  upload: [['path', 'M21 15v4a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2v-4'], ['path', 'm17 8-5-5-5 5'], ['path', 'M12 3v12']],
  settings: [['path', 'M12.22 2h-.44a2 2 0 0 0-2 2v.18a2 2 0 0 1-1 1.73l-.43.25a2 2 0 0 1-2 0l-.15-.08a2 2 0 0 0-2.73.73l-.22.38a2 2 0 0 0 .73 2.73l.15.1a2 2 0 0 1 1 1.72v.51a2 2 0 0 1-1 1.74l-.15.09a2 2 0 0 0-.73 2.73l.22.38a2 2 0 0 0 2.73.73l.15-.08a2 2 0 0 1 2 0l.43.25a2 2 0 0 1 1 1.73V20a2 2 0 0 0 2 2h.44a2 2 0 0 0 2-2v-.18a2 2 0 0 1 1-1.73l.43-.25a2 2 0 0 1 2 0l.15.08a2 2 0 0 0 2.73-.73l.22-.39a2 2 0 0 0-.73-2.73l-.15-.08a2 2 0 0 1-1-1.74v-.5a2 2 0 0 1 1-1.74l.15-.09a2 2 0 0 0 .73-2.73l-.22-.38a2 2 0 0 0-2.73-.73l-.15.08a2 2 0 0 1-2 0l-.43-.25a2 2 0 0 1-1-1.73V4a2 2 0 0 0-2-2z'], ['circle', { cx: 12, cy: 12, r: 3 }]],
  trash: [['path', 'M3 6h18'], ['path', 'M19 6v14c0 1-1 2-2 2H7c-1 0-2-1-2-2V6'], ['path', 'M8 6V4c0-1 1-2 2-2h4c1 0 2 1 2 2v2'], ['path', 'M10 11v6'], ['path', 'M14 11v6']],
  external: [['path', 'M15 3h6v6'], ['path', 'M10 14 21 3'], ['path', 'M18 13v6a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2V8a2 2 0 0 1 2-2h6']],
  chevronDown: [['path', 'm6 9 6 6 6-6']],
  chevronUp: [['path', 'm18 15-6-6-6 6']],
  chevronsUpDown: [['path', 'm7 15 5 5 5-5'], ['path', 'm7 9 5-5 5 5']],
  x: [['path', 'M18 6 6 18'], ['path', 'm6 6 12 12']],
  check: [['path', 'M20 6 9 17l-5-5']],
  checkCircle: [['circle', { cx: 12, cy: 12, r: 10 }], ['path', 'm9 12 2 2 4-4']],
  info: [['circle', { cx: 12, cy: 12, r: 10 }], ['path', 'M12 16v-4'], ['path', 'M12 8h.01']],
  alert: [['path', 'm21.73 18-8-14a2 2 0 0 0-3.48 0l-8 14A2 2 0 0 0 4 21h16a2 2 0 0 0 1.73-3'], ['path', 'M12 9v4'], ['path', 'M12 17h.01']],
  building: [['path', 'M6 22V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2v18Z'], ['path', 'M6 12H4a2 2 0 0 0-2 2v6a2 2 0 0 0 2 2h2'], ['path', 'M18 9h2a2 2 0 0 1 2 2v9a2 2 0 0 1-2 2h-2'], ['path', 'M10 6h4'], ['path', 'M10 10h4'], ['path', 'M10 14h4'], ['path', 'M10 18h4']],
  briefcase: [['path', 'M16 20V4a2 2 0 0 0-2-2h-4a2 2 0 0 0-2 2v16'], ['rect', { x: 2, y: 6, width: 20, height: 14, rx: 2 }]],
  home: [['path', 'M3 10a2 2 0 0 1 .709-1.528l7-5.999a2 2 0 0 1 2.582 0l7 5.999A2 2 0 0 1 21 10v9a2 2 0 0 1-2 2H5a2 2 0 0 1-2-2z'], ['path', 'M15 21v-8a1 1 0 0 0-1-1h-4a1 1 0 0 0-1 1v8']],
  globe: [['circle', { cx: 12, cy: 12, r: 10 }], ['path', 'M12 2a14.5 14.5 0 0 0 0 20 14.5 14.5 0 0 0 0-20'], ['path', 'M2 12h20']],
  banknote: [['rect', { x: 2, y: 6, width: 20, height: 12, rx: 2 }], ['circle', { cx: 12, cy: 12, r: 2 }], ['path', 'M6 12h.01M18 12h.01']],
  calendar: [['rect', { x: 3, y: 4, width: 18, height: 18, rx: 2 }], ['path', 'M16 2v4'], ['path', 'M8 2v4'], ['path', 'M3 10h18']],
  status: [['circle', { cx: 12, cy: 12, r: 10 }], ['circle', { cx: 12, cy: 12, r: 3.5 }]],
  user: [['path', 'M19 21v-2a4 4 0 0 0-4-4H9a4 4 0 0 0-4 4v2'], ['circle', { cx: 12, cy: 7, r: 4 }]],
  mail: [['rect', { x: 2, y: 4, width: 20, height: 16, rx: 2 }], ['path', 'm22 7-8.97 5.7a1.94 1.94 0 0 1-2.06 0L2 7']],
  clock: [['circle', { cx: 12, cy: 12, r: 10 }], ['path', 'M12 6v6l4 2']],
  notes: [['path', 'M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z'], ['path', 'M14 2v4a2 2 0 0 0 2 2h4'], ['path', 'M16 13H8'], ['path', 'M16 17H8'], ['path', 'M10 9H8']],
  fileText: [['path', 'M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z'], ['path', 'M14 2v4a2 2 0 0 0 2 2h4'], ['path', 'M16 13H8'], ['path', 'M16 17H8']],
  fileSpreadsheet: [['path', 'M15 2H6a2 2 0 0 0-2 2v16a2 2 0 0 0 2 2h12a2 2 0 0 0 2-2V7Z'], ['path', 'M14 2v4a2 2 0 0 0 2 2h4'], ['path', 'M8 13h2'], ['path', 'M14 13h2'], ['path', 'M8 17h2'], ['path', 'M14 17h2']],
  copy: [['rect', { x: 8, y: 8, width: 14, height: 14, rx: 2 }], ['path', 'M4 16c-1.1 0-2-.9-2-2V4c0-1.1.9-2 2-2h10c1.1 0 2 .9 2 2']],
  sheet: [['rect', { x: 3, y: 3, width: 18, height: 18, rx: 2 }], ['path', 'M3 9h18'], ['path', 'M3 15h18'], ['path', 'M9 9v12'], ['path', 'M15 9v12']],
  inbox: [['path', 'M22 12h-6l-2 3h-4l-2-3H2'], ['path', 'M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z']],
  pointer: [['path', 'M14 4.1 12 6'], ['path', 'm5.1 8-2.9-.8'], ['path', 'm6 12-1.9 2'], ['path', 'M7.2 2.2 8 5.1'], ['path', 'M9.04 9.69a.5.5 0 0 1 .65-.65l11 4.5a.5.5 0 0 1-.07.95l-4.35 1.04a1 1 0 0 0-.74.74l-1.04 4.35a.5.5 0 0 1-.95.07z']],
  menu: [['rect', { x: 3, y: 3, width: 18, height: 18, rx: 2 }], ['path', 'M7 8h10'], ['path', 'M7 12h10'], ['path', 'M7 16h6']],
  columns: [['rect', { x: 3, y: 3, width: 18, height: 18, rx: 2 }], ['path', 'M9 3v18'], ['path', 'M15 3v18']],
  reset: [['path', 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8'], ['path', 'M3 3v5h5']],
  help: [['circle', { cx: 12, cy: 12, r: 10 }], ['path', 'M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3'], ['path', 'M12 17h.01']],
};

function jtIcon(name, size) {
  var NS = 'http://www.w3.org/2000/svg';
  var svg = document.createElementNS(NS, 'svg');
  var attrs = { viewBox: '0 0 24 24', width: size || 16, height: size || 16, fill: 'none', stroke: 'currentColor',
    'stroke-width': '1.75', 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true', class: 'icon' };
  Object.keys(attrs).forEach(function (k) { svg.setAttribute(k, attrs[k]); });
  (JT_ICONS[name] || []).forEach(function (part) {
    var el = document.createElementNS(NS, part[0]);
    if (typeof part[1] === 'string') el.setAttribute('d', part[1]);
    else Object.keys(part[1]).forEach(function (k) { el.setAttribute(k, part[1][k]); });
    svg.appendChild(el);
  });
  return svg;
}

function jtHydrateIcons(root) {
  (root || document).querySelectorAll('i[data-icon]').forEach(function (ph) {
    var svg = jtIcon(ph.getAttribute('data-icon'), ph.getAttribute('data-size') || 16);
    if (ph.className) svg.setAttribute('class', 'icon ' + ph.className);
    ph.replaceWith(svg);
  });
}
