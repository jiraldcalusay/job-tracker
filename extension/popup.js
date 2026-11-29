/* Job Tracker extension: toolbar popup. Uses icons.js. */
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
  $('#last').hidden = !s.last;
  if (s.last) {
    $('#lastTitle').textContent = s.last.title || s.last.company || 'Job';
    $('#lastMeta').textContent = s.last.title ? s.last.company || '' : '';
  }
}

function refresh() {
  return ask({ type: 'status' }).then(render).catch(function (e) { note('err', e.message); });
}

function setAdding(on) {
  $('#addBtn').disabled = on;
  $('#addBtn').querySelector('span').textContent = on ? 'Adding…' : 'Add this job';
}

$('#addBtn').addEventListener('click', function () {
  setAdding(true);
  note('', '');
  ask({ type: 'add-active-tab' })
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
    .then(function (s) { note('ok', 'Removed from Job Tracker.'); render(s); })
    .catch(function (e) { note('err', e.message); })
    .then(function () { $('#undoBtn').disabled = false; });
});

$('#openApp').addEventListener('click', function () {
  ask({ type: 'open-app' }).then(function () { window.close(); });
});

jtHydrateIcons(document);
refresh();
