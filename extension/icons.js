/**
 * Jobsave extension: line icons (24px grid, Lucide-style) for the Jobsave page
 * and the popup. jtIcon(name) makes an <svg>; jtHydrateIcons() swaps every
 * <i data-icon="name"> placeholder in the page for its icon.
 */
var JT_ICONS = {
  /* a little bolder than the other icons, so it doesn't look thin on its own */
  plus: [['path', { d: 'M5 12h14M12 5v14', 'stroke-width': '2.4' }]],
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
  chevronLeft: [['path', 'm15 18-6-6 6-6']],
  chevronRight: [['path', 'm9 18 6-6-6-6']],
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
  paste: [['rect', { x: 8, y: 2, width: 8, height: 4, rx: 1 }], ['path', 'M16 4h2a2 2 0 0 1 2 2v14a2 2 0 0 1-2 2H6a2 2 0 0 1-2-2V6a2 2 0 0 1 2-2h2']],
  pencil: [['path', 'M21.17 6.81a1 1 0 0 0-3.98-3.98L3.84 16.17a2 2 0 0 0-.5.83l-1.32 4.35a.5.5 0 0 0 .62.62l4.35-1.32a2 2 0 0 0 .83-.5z'], ['path', 'm15 5 4 4']],
  /* Move to (another sheet): an arrow that turns. At 16px a unit is 2/3 of a pixel, so a straight line at a multiple
     of 3 falls between two pixels and looks blurry (a table grid did); these are at 0.75 + 1.5n, on whole pixels. */
  moveTo: [['path', 'M3.75 20.25v-8a4 4 0 0 1 4-4h12.5'], ['path', 'm15.75 12.75 4.5-4.5-4.5-4.5']],
  /* the page's views, on whole pixels too: rows, columns of cards, bars */
  table: [['rect', { x: 2.25, y: 3.75, width: 19.5, height: 16.5, rx: 2.25 }], ['path', 'M2.25 9.75h19.5'], ['path', 'M2.25 15.75h19.5'], ['path', 'M8.25 9.75v10.5']],
  board: [['rect', { x: 2.25, y: 3.75, width: 6, height: 16.5, rx: 1.5 }], ['rect', { x: 11.25, y: 3.75, width: 6, height: 10.5, rx: 1.5 }], ['path', 'M21.75 5.25v6']],
  chart: [['path', 'M3.75 20.25v-7.5'], ['path', 'M9.75 20.25V3.75'], ['path', 'M15.75 20.25v-10.5'], ['path', 'M21.75 20.25v-4.5']],
  bookmark: [['path', 'M18.75 21.75 12 17.25l-6.75 4.5V4.5a2.25 2.25 0 0 1 2.25-2.25h9a2.25 2.25 0 0 1 2.25 2.25z']],
  /* the feedback form */
  message: [['path', 'M21.75 14.25a2.25 2.25 0 0 1-2.25 2.25H8.25l-4.5 4.5v-15a2.25 2.25 0 0 1 2.25-2.25h13.5a2.25 2.25 0 0 1 2.25 2.25z']],
  bell: [['path', 'M18 8.25a6 6 0 0 0-12 0c0 6.75-2.25 8.25-2.25 8.25h16.5S18 15 18 8.25'], ['path', 'M13.73 20.25a2 2 0 0 1-3.46 0']],
  calendarPlus: [['path', 'M20.25 12.75v-6.75a2.25 2.25 0 0 0-2.25-2.25H6a2.25 2.25 0 0 0-2.25 2.25v12a2.25 2.25 0 0 0 2.25 2.25h6.75'], ['path', 'M15.75 2.25v3'], ['path', 'M8.25 2.25v3'], ['path', 'M3.75 9.75h16.5'], ['path', 'M18.75 15.75v6'], ['path', 'M15.75 18.75h6']],
  reply: [['path', 'm8.25 15.75-4.5-4.5 4.5-4.5'], ['path', 'M20.25 18.75v-3.5a4 4 0 0 0-4-4H3.75']],
  archive: [['rect', { x: 2.25, y: 3.75, width: 19.5, height: 4.5, rx: 1.5 }], ['path', 'M3.75 8.25v9.75a2.25 2.25 0 0 0 2.25 2.25h12a2.25 2.25 0 0 0 2.25-2.25V8.25'], ['path', 'M9.75 12.75h4.5']],
  inbox: [['path', 'M22 12h-6l-2 3h-4l-2-3H2'], ['path', 'M5.45 5.11 2 12v6a2 2 0 0 0 2 2h16a2 2 0 0 0 2-2v-6l-3.45-6.89A2 2 0 0 0 16.76 4H7.24a2 2 0 0 0-1.79 1.11z']],
  pointer: [['path', 'M14 4.1 12 6'], ['path', 'm5.1 8-2.9-.8'], ['path', 'm6 12-1.9 2'], ['path', 'M7.2 2.2 8 5.1'], ['path', 'M9.04 9.69a.5.5 0 0 1 .65-.65l11 4.5a.5.5 0 0 1-.07.95l-4.35 1.04a1 1 0 0 0-.74.74l-1.04 4.35a.5.5 0 0 1-.95.07z']],
  menu: [['rect', { x: 3, y: 3, width: 18, height: 18, rx: 2 }], ['path', 'M7 8h10'], ['path', 'M7 12h10'], ['path', 'M7 16h6']],
  columns: [['rect', { x: 3, y: 3, width: 18, height: 18, rx: 2 }], ['path', 'M9 3v18'], ['path', 'M15 3v18']],
  reset: [['path', 'M3 12a9 9 0 1 0 9-9 9.75 9.75 0 0 0-6.74 2.74L3 8'], ['path', 'M3 3v5h5']],
  help: [['circle', { cx: 12, cy: 12, r: 10 }], ['path', 'M9.09 9a3 3 0 0 1 5.83 1c0 2-3 3-3 3'], ['path', 'M12 17h.01']],
  palette: [['path', 'M12 3a9 9 0 1 0 0 18c1 0 1.7-.8 1.7-1.7 0-.4-.2-.8-.4-1.1-.3-.3-.4-.7-.4-1.1 0-.9.8-1.7 1.7-1.7H16a5 5 0 0 0 5-5c0-4-4-7.4-9-7.4z'],
    ['circle', { cx: 7.5, cy: 11.5, r: 1 }], ['circle', { cx: 10.5, cy: 7.5, r: 1 }], ['circle', { cx: 15, cy: 8.5, r: 1 }]],
  database: [['ellipse', { cx: 12, cy: 5, rx: 8, ry: 3 }], ['path', 'M4 5v14c0 1.7 3.6 3 8 3s8-1.3 8-3V5'], ['path', 'M4 12c0 1.7 3.6 3 8 3s8-1.3 8-3']],
  /* a window with a card in its bottom right corner, where the confirmation card shows */
  cardCorner: [['path', 'M21 9V6a2 2 0 0 0-2-2H4a2 2 0 0 0-2 2v10c0 1.1.9 2 2 2h4'], ['rect', { x: 12, y: 13, width: 10, height: 7, rx: 2 }]],
  star: [['path', 'M12 3.1 14.23 9.83 21.32 9.87 15.61 14.07 17.76 20.83 12 16.7 6.24 20.83 8.39 14.07 2.68 9.87 9.77 9.83z']],
  heart: [['path', 'M19 14c1.49-1.46 3-3.21 3-5.5A5.5 5.5 0 0 0 16.5 3c-1.76 0-3 .5-4.5 2-1.5-1.5-2.74-2-4.5-2A5.5 5.5 0 0 0 2 8.5c0 2.3 1.5 4.05 3 5.5l7 7Z']],
  /* writing with AI (Job details, the row menu) */
  sparkles: [['path', 'M9.94 15.5A2 2 0 0 0 8.5 14.06l-6.14-1.58a.5.5 0 0 1 0-.96L8.5 9.94A2 2 0 0 0 9.94 8.5l1.58-6.14a.5.5 0 0 1 .96 0l1.58 6.14a2 2 0 0 0 1.44 1.44l6.14 1.58a.5.5 0 0 1 0 .96l-6.14 1.58a2 2 0 0 0-1.44 1.44l-1.58 6.14a.5.5 0 0 1-.96 0z'],
    ['path', 'M20 3v4'], ['path', 'M22 5h-4']],
  messages: [['path', 'M14 9a2 2 0 0 1-2 2H6l-4 4V4a2 2 0 0 1 2-2h8a2 2 0 0 1 2 2z'], ['path', 'M18 9h2a2 2 0 0 1 2 2v11l-4-4h-6a2 2 0 0 1-2-2v-1']],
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
