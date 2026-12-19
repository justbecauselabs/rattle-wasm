'use strict';
const $ = (id) => document.getElementById(id);
const data = JSON.parse($('data').textContent);
const kinds = {
  unit: 'Normalize',
  mirror: 'Reflect',
  develop: 'Tone map',
  samples: 'Sample rays',
  cached: 'Reuse patterns',
};
const paths = {
  js: 'JS',
  translated: 'Rattle',
  rust: 'Rust',
  zero: 'Zerolang',
};
let withCopies = true,
  report = null,
  results = {},
  worker = null,
  light = 0,
  busy = false;
const busyState = (value) => {
  busy = value;
  $('start').disabled = value;
  $('size').disabled = value;
  $('save').disabled = value || !report;
  $('sun').disabled = value;
};
function renderTable() {
  $('rows').replaceChildren();
  for (const [kind, label] of Object.entries(kinds)) {
    const tr = document.createElement('tr'),
      th = document.createElement('th');
    th.scope = 'row';
    th.textContent = label;
    tr.append(th);
    const times = Object.keys(paths).map(
      (name) =>
        results[kind]?.timings[
          name !== 'js' && withCopies ? name + 'Copy' : name
        ].medianUs,
    );
    for (const us of times) {
      const td = document.createElement('td');
      td.textContent =
        us === undefined ? '—' : us.toFixed(us < 1 ? 3 : us < 100 ? 2 : 1);
      if (us !== undefined) {
        const bar = document.createElement('b');
        bar.style.width = (us / Math.max(...times)) * 86 + '%';
        td.append(bar);
        if (us === Math.min(...times)) td.className = 'low';
      }
      tr.append(td);
    }
    $('rows').append(tr);
  }
  $('note').textContent =
    (withCopies
      ? 'Wasm times include copying inputs in and results out. JS uses its existing arrays.'
      : 'Each path starts with its own inputs in memory and leaves its outputs there.') +
    ' Green marks the lowest median in each row. Shorter bars mean less time.';
  $('copy').setAttribute('aria-pressed', String(withCopies));
  $('resident').setAttribute('aria-pressed', String(!withCopies));
}
function clear() {
  results = {};
  report = null;
  window.comparison = null;
  $('progress').style.width = '0%';
  $('selection').hidden = true;
  $('save').disabled = true;
  $('status').className = '';
  $('status').textContent =
    'Ready · Runs locally in a worker. Keep this tab in front.';
  renderTable();
}
function fail(message) {
  busyState(false);
  $('sun').disabled = true;
  $('status').className = 'error';
  $('status').textContent = 'Stopped · ' + message;
  $('frame').textContent = 'Comparison unavailable';
  $('start').textContent = 'Try again';
  window.labError = message;
  worker?.terminate();
  worker = null;
}
function makeWorker() {
  const url = URL.createObjectURL(
    new Blob([data.worker], { type: 'text/javascript' }),
  );
  try {
    worker = new Worker(url);
  } finally {
    URL.revokeObjectURL(url);
  }
  worker.onerror = (e) => fail(e.message || 'Could not start this worker.');
  worker.onmessage = ({ data: m }) => {
    if (m.error) return fail(m.error);
    if (m.pixels) {
      document
        .querySelector('canvas')
        .getContext('2d')
        .putImageData(new ImageData(m.pixels, 640, 320), 0, 0);
      light = m.light;
      $('frame').textContent = report
        ? '204,800 pixels matched'
        : 'JS reference · 640 × 320';
      $('sun').disabled = busy;
    }
    if (m.kind) {
      if (m.result) {
        results[m.kind] = m.result;
        renderTable();
      }
      $('status').textContent =
        'Testing ' + kinds[m.kind].toLowerCase() + ' · Keep this tab in front.';
      $('progress').style.width = Object.keys(results).length * 18 + 3 + '%';
    }
    if (m.checking)
      $('status').textContent = 'Rendering and checking all five images…';
    if (!m.report) return;
    report = m.report;
    window.comparison = report;
    report.userAgent = navigator.userAgent;
    $('frame').textContent = '204,800 pixels matched';
    $('status').textContent =
      'Complete · ' +
      report.records.toLocaleString('en-US') +
      ' records per batch · All values and pixels matched.';
    $('progress').style.width = '100%';
    $('selection').textContent =
      'This image uses ' +
      Object.entries(report.picture.selected)
        .map(
          ([k, id]) =>
            paths[id.replace(/Copy$/, '')] +
            ' for ' +
            {
              cached: 'sampling',
              unit: 'normals',
              mirror: 'reflections',
              develop: 'tone mapping',
            }[k],
        )
        .join(', ') +
      '.';
    $('selection').hidden = false;
    $('start').textContent = 'Run again →';
    busyState(false);
  };
}
$('copy').onclick = () => {
  withCopies = true;
  renderTable();
};
$('resident').onclick = () => {
  withCopies = false;
  renderTable();
};
$('size').onchange = () => {
  clear();
  worker?.terminate();
  try {
    makeWorker();
    $('sun').disabled = true;
    worker.postMessage({ light });
  } catch (e) {
    fail(e.message);
  }
};
$('start').onclick = () => {
  clear();
  window.labError = '';
  busyState(true);
  $('status').textContent = 'Starting all three Wasm modules…';
  $('start').textContent = 'Measuring…';
  try {
    if (!worker) makeWorker();
    worker.postMessage({ encoded: data.encoded, n: Number($('size').value) });
  } catch (e) {
    fail(e.message);
  }
};
$('sun').onclick = () => {
  $('sun').disabled = true;
  worker.postMessage({ light: 1 - light });
};
$('save').onclick = () => {
  if (!report) return;
  const a = document.createElement('a');
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(report, null, 2)], { type: 'application/json' }),
  );
  a.download = 'wasm-' + report.records + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
};
document.addEventListener('visibilitychange', () => {
  if (document.hidden && busy) {
    clear();
    fail('The tab was hidden. Run again in the foreground.');
  }
});
clear();
try {
  makeWorker();
  worker.postMessage({ light: 0 });
} catch (e) {
  fail(e.message);
}
