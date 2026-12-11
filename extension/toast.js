/* Draws the card in a page. Loaded by background.js (importScripts), which injects it into job sites, and by app.html, which shows a sample in Settings. */
/**
 * The card in the corner of the page, in the Jobsave page's style (same colors,
 * buttons and company badge). Runs inside the page (injected), so it
 * must be self-contained. Shadow DOM keeps the site's styles out of it; it is
 * closed, so the site's scripts can't read it or click its buttons.
 */
function jobTrackerToast(view, fontData, once, parent) {
  /* a page that already showed this card (a step of a one-page form) keeps it as it is, even closed */
  if (once && window.jobTrackerCardId === view.id) return false;
  window.jobTrackerCardId = view.id;
  var ID = 'job-tracker-extension-toast';
  var old = document.getElementById(ID);
  if (old) old.remove();
  /* add Geist from the bytes (nothing is fetched, so a site's security policy can't block it),
     under our own name so it never mixes with a font of the site's */
  if (fontData && window.FontFace && document.fonts && !window.jobTrackerFontAdded) {
    try {
      var binary = atob(fontData);
      var bytes = new Uint8Array(binary.length);
      for (var n = 0; n < binary.length; n++) bytes[n] = binary.charCodeAt(n);
      var face = new FontFace('JobTrackerGeist', bytes.buffer, { weight: '100 900' });
      document.fonts.add(face);
      face.load().catch(function () {});
      window.jobTrackerFontAdded = true;
    } catch (e) { /* the system font is the fallback */ }
  }
  var host = document.createElement('div');
  host.id = ID;
  host.style.cssText = 'all:initial;position:fixed;right:20px;bottom:20px;z-index:2147483647;';
  var root = host.attachShadow({ mode: 'closed' });
  var style = document.createElement('style');
  var FONT = '"JobTrackerGeist",ui-sans-serif,system-ui,-apple-system,"Segoe UI",Roboto,sans-serif';
  style.textContent = [
    ':host{all:initial}',
    '*{box-sizing:border-box;margin:0;padding:0}',
    '.card{width:360px;max-width:calc(100vw - 40px);padding:14px;border-radius:14px;background:#fff;color:#171717;border:1px solid #ebebeb;',
    'box-shadow:0 2px 6px rgba(0,0,0,.05),0 16px 40px rgba(0,0,0,.14);font:13.5px/1.45 ' + FONT + ';text-align:left;',
    '-webkit-font-smoothing:antialiased;animation:in .18s ease-out}',
    '@keyframes in{from{transform:translateY(8px);opacity:0}to{transform:none;opacity:1}}',
    '.head{display:flex;align-items:center;gap:10px}',
    '.mark{flex:none;display:grid;place-items:center;width:24px;height:24px;border-radius:7px;background:#2563eb;color:#fff}',
    '.mark.logo{width:28px;height:28px;border-radius:7px;background:#253FAD;color:#BFD6FF}',
    '.mark.check{background:#eff5ff;color:#1d4ed8}.mark.info{background:#fff6e5;color:#8a5300}.mark.alert{background:#fff0f0;color:#b42318}',
    '.heading{flex:1;min-width:0;font-size:14px;font-weight:600;letter-spacing:-.01em}',
    '.titles{flex:1;min-width:0}',
    '.where{display:flex;align-items:center;gap:5px;margin-top:1px;color:#5c5c5c;font-size:12.5px;line-height:1.35}',
    '.where span{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}.where .label{flex:none}',
    '.close{flex:none;display:grid;place-items:center;width:28px;height:28px;margin:-2px 0;border:0;border-radius:7px;background:transparent;color:#8f8f8f;cursor:pointer}',
    '.close:hover{background:#f4f4f5;color:#171717}',
    '.job{display:flex;gap:10px;margin-top:12px;padding:10px 12px;border:1px solid #ebebeb;border-radius:10px;background:#fafafa}',
    '.avatar{flex:none;display:grid;place-items:center;width:22px;height:22px;margin-top:1px;border-radius:6px;font-size:10.5px;line-height:1;letter-spacing:.02em;',
    'background:hsl(var(--hue) 55% 93%);color:hsl(var(--hue) 42% 32%)}',
    '.avatar.none{background:#f4f4f5;color:#8f8f8f}',
    '.what{flex:1;min-width:0}.title,.meta{overflow:hidden;text-overflow:ellipsis;white-space:nowrap}',
    '.title{font-weight:500}.meta{color:#5c5c5c;font-size:12.5px}',
    '.text{margin-top:8px;color:#5c5c5c;font-size:13px}',
    '.actions{display:flex;flex-wrap:wrap;justify-content:flex-end;gap:8px;margin-top:12px}',
    '.btn{height:34px;padding:0 12px;border:1px solid #dedede;border-radius:8px;background:#fff;color:#171717;box-shadow:0 1px 2px rgba(0,0,0,.04);font:500 13.5px/1 ' + FONT + ';cursor:pointer}',
    '.btn:hover{background:#f8f8f8}.btn.primary{background:#171717;border-color:#171717;color:#fff}.btn.primary:hover{background:#333}',
    '.btn:disabled{opacity:.55;cursor:default}button:focus-visible{outline:2px solid #2563eb;outline-offset:2px}',
    '.card.mini{width:auto;max-width:min(360px,calc(100vw - 40px));padding:8px 8px 8px 10px;border-radius:12px}',
    '.mini .head{gap:8px}.mini .heading{white-space:nowrap;font-size:13.5px}',
    '.mini .mark.logo{width:22px;height:22px;border-radius:6px}.mini .mark.logo svg{width:22px;height:22px}',
    '.mini .btn{height:28px;padding:0 10px;font-size:13px;margin-left:4px}.mini .close{margin:0}',
    '.mini .text{margin:6px 2px 2px}',
  ].join('');
  var DARK = [
    '.card{background:#111;color:#ededed;border-color:#242424;box-shadow:0 16px 40px rgba(0,0,0,.6)}',
    '.mark{background:#3b82f6}.mark.check{background:#0f1b33;color:#93c5fd}.mark.info{background:#2a1f08;color:#f5c062}.mark.alert{background:#2c1111;color:#ff8a80}',
    '.close{color:#737373}.close:hover{background:#1b1b1b;color:#ededed}.job{background:#151515;border-color:#242424}',
    '.avatar{background:hsl(var(--hue) 30% 18%);color:hsl(var(--hue) 55% 72%)}.avatar.none{background:#1b1b1b;color:#737373}.meta,.text,.where{color:#a3a3a3}',
    '.btn{background:#111;color:#ededed;border-color:#333}.btn:hover{background:#171717}.btn.primary{background:#ededed;border-color:#ededed;color:#0a0a0a}.btn.primary:hover{background:#fff}',
  ].join('');
  /* view.mode: 'dark' or 'light' always, otherwise (system) as the computer is set */
  style.textContent += view.mode === 'dark' ? DARK : view.mode === 'light' ? '' : '@media (prefers-color-scheme: dark){' + DARK + '}';
  root.appendChild(style);

  var make = function (tag, cls, text) {
    var n = document.createElement(tag);
    if (cls) n.className = cls;
    if (text) n.textContent = text;
    return n;
  };
  /* Line icons and the logo's J from src/Brand.js (on its blue tile, colors above), kept inline for page injection. */
  var PATHS = { logo: 'M33.5 7.28H47V23L40.25 18.4 33.5 23ZM33.5 27H47V41.7C47 53.6 39.9 60 28.1 60C20.9 60 15 57.3 11.2 51.8L20.3 44.6C22.4 47.4 24.8 48.7 28 48.7C31.7 48.7 33.5 46.5 33.5 42.2Z', check: 'M20 6 9 17l-5-5', info: 'M12 11v8M12 5h.01', alert:'M12 5v8M12 19h.01', close: 'M18 6 6 18M6 6l12 12' };
  var icon = function (name, width) {
    var NS = 'http://www.w3.org/2000/svg';
    var svg = document.createElementNS(NS, 'svg');
    var attrs = { viewBox: '0 0 24 24', width: '15', height: '15', fill: 'none', stroke: 'currentColor',
      'stroke-width': width, 'stroke-linecap': 'round', 'stroke-linejoin': 'round', 'aria-hidden': 'true' };
    /* the J centred, 60% of the tile's height */
    if (name === 'logo') Object.assign(attrs, { viewBox: '-14.83 -10.29 87.87 87.87', width: '28', height: '28', fill: 'currentColor', stroke: 'none' });
    Object.keys(attrs).forEach(function (k) { svg.setAttribute(k, attrs[k]); });
    var path = document.createElementNS(NS, 'path');
    path.setAttribute('d', PATHS[name]);
    svg.appendChild(path);
    return svg;
  };
  var mini = view.style === 'minimal'; /* Settings: one line, no job details */
  var card = make('div', 'card ' + view.tone + (mini ? ' mini' : ''));
  card.setAttribute('role', 'status');
  var head = make('div', 'head');
  var mark = make('span', 'mark ' + view.icon);
  mark.appendChild(icon(view.icon, '2.4'));
  head.appendChild(mark);
  var heading = make('div', 'heading', view.heading);
  if (view.sheet && !mini) {
    /* the sheet the job went into (or is already in), under the heading */
    var titles = make('div', 'titles');
    var where = make('div', 'where');
    where.title = 'Sheet';
    where.appendChild(make('span', 'label', 'Sheet:'));
    where.appendChild(make('span', 'name', view.sheet));
    titles.appendChild(heading);
    titles.appendChild(where);
    head.appendChild(titles);
  } else head.appendChild(heading);
  var buttons = [];
  var action = function (a) {
    var b = make('button', a.primary ? 'btn primary' : 'btn', a.label);
    b.type = 'button';
    b.addEventListener('click', function () {
      buttons.forEach(function (x) { x.disabled = true; });
      try {
        chrome.runtime.sendMessage(a.msg);
        /* opening the list leaves nothing to show here; the others get a new card */
        if (a.msg.type === 'open-app') host.remove();
      } catch (e) { b.textContent = 'Reload the page and try again'; }
    });
    buttons.push(b);
    return b;
  };
  if (mini) (view.actions || []).forEach(function (a) { head.appendChild(action(a)); });
  var close = make('button', 'close');
  close.type = 'button';
  close.setAttribute('aria-label', 'Close');
  close.appendChild(icon('close', '2'));
  close.addEventListener('click', function () { host.remove(); });
  head.appendChild(close);
  card.appendChild(head);

  var p = view.preview;
  if (mini) {
    if (view.line) card.appendChild(make('p', 'text', view.line));
  } else if (p) {
    var row = make('div', 'job');
    /* the company's initials badge, colored like in the table */
    var words = p.company.split(/\s+/).filter(function (w) { return /[a-z0-9]/i.test(w); });
    var avatar = make('span', words.length ? 'avatar' : 'avatar none', words.length ? (words[0][0] + (words[1] ? words[1][0] : '')).toUpperCase() : '?');
    avatar.style.setProperty('--hue', String(p.hue));
    row.appendChild(avatar);
    var what = make('div', 'what');
    what.appendChild(make('div', 'title', p.title || p.company || p.link));
    if (p.title && p.company) what.appendChild(make('div', 'meta', p.company));
    row.appendChild(what);
    card.appendChild(row);
  } else if (view.line) {
    card.appendChild(make('p', 'text', view.line));
  }

  var actions = make('div', 'actions');
  if (!mini) (view.actions || []).forEach(function (a) { actions.appendChild(action(a)); });
  if (actions.childNodes.length) card.appendChild(actions);
  root.appendChild(card);
  /* `parent`: inside an open modal dialog (Settings' Test), which would otherwise cover the card */
  (parent || document.body || document.documentElement).appendChild(host);

  var timer = null;
  var arm = function () { clearTimeout(timer); timer = setTimeout(function () { host.remove(); }, view.tone === 'err' ? 15000 : mini ? 5000 : 8000); };
  card.addEventListener('mouseenter', function () { clearTimeout(timer); });
  card.addEventListener('mouseleave', arm);
  arm();
  return location.protocol === 'about:' ? 'blank' : true;
}
