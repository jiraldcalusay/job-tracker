/* Jobsave extension: toolbar popup. Uses icons.js. */
var $ = function (sel) { return document.querySelector(sel); };

function ask(msg) {
  return chrome.runtime.sendMessage(msg).then(function (res) {
    if (res && res.error) throw new Error(res.error);
    return res || {};
  });
}

function note(kind, text) {
  var el = $('#addMsg');
  el.hidden = !text;
  el.className = 'alert' + (kind ? ' ' + kind : '');
  el.replaceChildren();
  if (!text) return;
  var lead = { ok: 'checkCircle', warn: 'alert', err: 'alert' }[kind];
  if (lead) el.append(jtIcon(lead));
  var span = document.createElement('span');
  span.className = 'alert-text';
  span.textContent = text;
  el.append(span);
}

function render(s) {
  $('#count').textContent = s.count + (s.count === 1 ? ' job' : ' jobs');
  $('#autoApply').checked = !!s.autoOnApply;
  if (s.sheets) renderSheets(s.sheets);
  $('#last').hidden = !s.last;
  if (s.last) {
    $('#lastTitle').textContent = s.last.title || s.last.company || 'Job';
    $('#lastMeta').textContent = s.last.title ? s.last.company || '' : '';
  }
}

/* "Save jobs to": a choice for each sheet, with the one open on the Jobsave page chosen.
   Its button shows the chosen name (cut short with an ellipsis) and the Jobsave page's chevron;
   an older Chrome draws its usual dropdown and leaves the button out. */
function renderSheets(sheets) {
  var pick = $('#sheetPick');
  var names = JSON.stringify(sheets.list);
  if (pick.dataset.sheets !== names) {
    var button = pick.querySelector('button');
    if (!button) {
      button = document.createElement('button');
      button.append(document.createElement('selectedcontent'), jtIcon('chevronDown', 14));
    }
    pick.replaceChildren.apply(pick, [button].concat(sheets.list.map(function (x) { return new Option(x.name, x.id); })));
    pick.dataset.sheets = names;
  }
  pick.value = sheets.active;
}

function refresh() {
  return ask({ type: 'status' }).then(render).catch(function (e) { note('err', e.message); });
}

function setAdding(on) {
  $('#addBtn').disabled = on;
  $('#addBtn').querySelector('span').textContent = on ? 'Adding…' : 'Add this job';
}

/* a sheet just chosen is kept before a job is added */
var choosing = Promise.resolve();

$('#sheetPick').addEventListener('change', function () {
  note('', '');
  choosing = ask({ type: 'set-sheet', id: $('#sheetPick').value })
    .then(render)
    .catch(function (e) { note('err', e.message); return refresh(); });
});

$('#addBtn').addEventListener('click', function () {
  setAdding(true);
  note('', '');
  choosing
    .then(function () { return ask({ type: 'add-active-tab' }); })
    .then(function (r) {
      note(r.tone === 'ok' ? 'ok' : r.tone === 'err' ? 'err' : 'warn', [r.heading, r.line].filter(Boolean).join(': '));
      return refresh();
    })
    .catch(function (e) { note('err', e.message); })
    .then(function () { setAdding(false); });
});

$('#autoApply').addEventListener('change', function () {
  ask({ type: 'set-auto', value: $('#autoApply').checked }).catch(function (e) { note('err', e.message); });
});

$('#undoBtn').addEventListener('click', function () {
  $('#undoBtn').disabled = true;
  ask({ type: 'undo-last' })
    .then(function (s) { note('ok', 'Removed from Jobsave.'); render(s); })
    .catch(function (e) { note('err', e.message); })
    .then(function () { $('#undoBtn').disabled = false; });
});

$('#openApp').addEventListener('click', function () {
  ask({ type: 'open-app' }).then(function () { window.close(); });
});

jtHydrateIcons(document);
refresh();
