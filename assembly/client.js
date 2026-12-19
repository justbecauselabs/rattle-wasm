'use strict';
const by = (id) => document.getElementById(id);
const runs = JSON.parse(by('runs').textContent);
const input = JSON.parse(by('data').textContent);
const script = Uint8Array.from(atob(by('worker').textContent), (x) => x.charCodeAt(0));
const url = URL.createObjectURL(new Blob([script], { type: 'text/javascript' }));
let active = 0,
  scope = 'copy',
  view = 1,
  frames,
  dusk = false,
  timer;
const tabs = (id, key, value) =>
  by(id)
    .querySelectorAll('button')
    .forEach((b) => b.setAttribute('aria-pressed', b.dataset[key] === String(value)));
const number = (x) => x.toFixed(x >= 0.1 ? 2 : 3);
const rowName = (s) =>
  s
    .replace('translated', 'Rattle')
    .replace('rust', 'Rust')
    .replace('zero', 'Zerolang')
    .replace('copy', 'with copies');
function elem(type, content, css) {
  const el = document.createElement(type);
  if (css) el.className = css;
  if (content != null) el.textContent = content;
  return el;
}
function show() {
  const run = runs[active];
  tabs('source', 'run', active);
  tabs('scope', 'scope', scope);
  by('host').textContent =
    (active === 2
      ? 'This device'
      : 'Apple M4 · ' + ['Chrome ', 'Safari '][active] + run.version + ' · Dec 19, 2026') +
    ' · ' +
    run.rounds +
    ' pairs';
  const find = (label) => run.rows.find((r) => r.label === label);
  function draw(id, list, ms) {
    const target = by(id);
    target.replaceChildren();
    for (const [label, message] of list) {
      const r = find(label),
        divisor = ms ? 1000 : 1;
      const row = elem('div', null, 'barrow');
      const bars = elem('div', null, 'chart');
      bars.setAttribute('aria-hidden', 'true');
      for (const t of [r.before, r.after]) {
        const bar = elem('i', null, t === r.after && r.speedup < 1 ? 'slow' : '');
        bar.style.width = (t / Math.max(r.before, r.after)) * 100 + '%';
        bars.append(bar);
      }
      const speed = elem('strong', r.speedup.toFixed(2) + '×', r.speedup < 1 ? 'slow' : '');
      speed.append(elem('em', r.wins + '/' + run.rounds + ' wins'));
      row.append(
        elem('b', message),
        bars,
        elem('span', number(r.before / divisor) + ' → ' + number(r.after / divisor) + (ms ? ' ms' : ' µs')),
        speed,
      );
      target.append(row);
    }
  }
  draw(
    'mainRows',
    [
      ['alpine mesh 448x280', 'Mountain · 448 × 280'],
      ['alpine mesh', 'Mesh · 128 × 80'],
      ['alpine solids', 'Solids · 128 × 80'],
      ['studio translated', 'Studio · 640 × 320'],
    ],
    true,
  );
  const list = [];
  for (const [kind, title] of [
    ['samples', 'Samples'],
    ['develop', 'Light to RGB'],
  ]) {
    for (const [port, name] of [
      ['translated', 'Rattle'],
      ['rust', 'Rust'],
      ['zero', 'Zerolang'],
    ])
      list.push([kind + ' 4096 ' + port + ' ' + scope, name + ' · ' + title]);
  }
  draw('mathRows', list, false);
  const cached = run.controls.find(
    (x) => x.label === 'original cached translated' + (scope === 'copy' ? 'Copy' : ''),
  ).us;
  const fresh = find(list[0][0]).after;
  by('control').textContent =
    'Can you reuse the same sequence? The original cached Rattle sampler took ' +
    number(cached) +
    ' µs here. Generating it again with SIMD took ' +
    number(fresh) +
    ' µs. The cached version needs a lookup table.';
  const table = elem('table');
  function add(values, tag = 'td') {
    const tr = elem('tr');
    for (const v of values) tr.append(elem(tag, v));
    table.append(tr);
  }
  add(['Workload', 'v0.2.0 (µs)', 'Tuned (µs)', 'Ratio', 'Wins'], 'th');
  for (const r of run.rows)
    add([
      rowName(r.label),
      number(r.before),
      number(r.after),
      r.speedup.toFixed(2) + '×',
      r.wins + '/' + run.rounds,
    ]);
  by('all').replaceChildren(table);
}
for (const b of by('scope').children)
  b.onclick = () => {
    scope = b.dataset.scope;
    show();
  };
for (const b of by('source').children)
  b.onclick = () => {
    active = +b.dataset.run;
    show();
  };
by('save').onclick = () => {
  const a = elem('a');
  a.href = URL.createObjectURL(
    new Blob([JSON.stringify(runs[active], null, 2)], { type: 'application/json' }),
  );
  a.download = 'wasm-' + ['chrome', 'safari', 'local'][active] + '.json';
  a.click();
  setTimeout(() => URL.revokeObjectURL(a.href), 3000);
};
for (const [key, title, name] of [
  ['translated', 'Rattle', 'rattle'],
  ['rust', 'Rust', 'rust'],
  ['zero', 'Zerolang', 'zerolang'],
  ['alpine', 'Alpine', 'alpine'],
]) {
  const file = elem('div', null, 'file');
  file.append(elem('b', title), elem('span', input.hashes[1][key].bytes.toLocaleString() + ' B Wasm'));
  for (const [text, suffix] of [
    ['Package ↓', '-0.3.0-asm.1.tgz'],
    ['Wasm ↓', '.wasm'],
  ]) {
    const a = elem('a', text);
    a.href = 'packages/' + name + '-wasm' + suffix;
    a.download = '';
    file.append(a);
  }
  by('files').append(file);
}
function paint() {
  tabs('mode', 'view', view);
  if (frames)
    by('view')
      .getContext('2d')
      .putImageData(new ImageData(frames[view], 448, 280), 0, 0);
}
for (const b of by('mode').children)
  b.onclick = () => {
    view = +b.dataset.view;
    paint();
  };
function trace() {
  by('light').disabled = by('start').disabled = true;
  by('wait').hidden = false;
  const w = new Worker(url);
  function end(message, fail) {
    w.terminate();
    by('wait').hidden = true;
    by('light').disabled = by('start').disabled = false;
    by('pixels').textContent = message;
    by('pixels').classList.toggle('error', fail);
    by('light').textContent = dusk ? 'Day ↗' : 'Dusk ↗';
  }
  w.onerror = (e) => end(e.message || 'Preview worker failed', true);
  w.onmessage = ({ data }) => {
    if (data.issue) return end(data.issue, true);
    const [a, b] = data.frames,
      diff = new Uint8ClampedArray(a.length);
    let changed = 0;
    for (let i = 0; i < a.length; i += 4) {
      diff[i + 3] = 255;
      if (a[i] !== b[i] || a[i + 1] !== b[i + 1] || a[i + 2] !== b[i + 2] || a[i + 3] !== b[i + 3]) {
        changed++;
        diff[i] = 255;
        diff[i + 2] = 164;
      }
    }
    frames = [a, b, diff];
    paint();
    end(
      changed.toLocaleString() +
        ' of 125,440 pixels differ · ' +
        (dusk ? 'Dusk' : 'Day') +
        ' · 3 samples per pixel',
      changed !== 0,
    );
  };
  w.postMessage({ ...input, preview: true, clock: dusk ? 2 : 0 });
}
by('light').onclick = () => {
  dusk = !dusk;
  trace();
};
function stop(message, fail = false) {
  if (timer) timer.terminate();
  timer = null;
  by('start').textContent = 'Run on my device →';
  by('light').disabled = false;
  by('status').textContent = message;
  by('status').classList.toggle('error', fail);
  if (fail) window.issue = message;
}
function start() {
  if (timer) return stop('Stopped. Previous measurements are unchanged.');
  window.issue = window.result = null;
  timer = new Worker(url);
  by('light').disabled = true;
  by('start').textContent = 'Stop benchmark';
  by('status').classList.remove('error');
  by('status').textContent = 'Preparing the worker…';
  timer.onerror = (e) => stop(e.message || 'Benchmark worker failed', true);
  timer.onmessage = ({ data }) => {
    if (data.issue) return stop(data.issue, true);
    if (data.progress) {
      by('status').textContent = data.progress + '…';
      return;
    }
    window.result = runs[2] = data.result;
    by('source').querySelector('[data-run="2"]').disabled = false;
    active = 2;
    show();
    stop(data.result.rows.length + ' comparisons complete. Outputs match.');
    if (!frames) trace();
  };
  timer.postMessage(input);
}
by('start').onclick = start;
show();
if (location.hash === '#run') start();
else trace();
