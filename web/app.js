'use strict';
const data = JSON.parse(document.getElementById('data').textContent);
const $ = (id) => document.getElementById(id);
const source =
  'const encoded=' + JSON.stringify(data.binary) + ';\n' + data.worker;
const workerURL = URL.createObjectURL(
  new Blob([source], { type: 'text/javascript' }),
);
$('credits').href = URL.createObjectURL(
  new Blob([data.credits], { type: 'text/plain;charset=utf-8' }),
);
let state = { clock: 0, mesh: true, angle: 29, passes: 24, flags: true };
let downloadURL;
let worker = null,
  task = 0,
  delay,
  wasRendering = false;
const canvas = $('view'),
  ctx = canvas.getContext('2d', { alpha: false });
const backdrop = new Image();
let painted = false;
backdrop.onload = () => {
  if (!painted) ctx.drawImage(backdrop, 0, 0, canvas.width, canvas.height);
};
if (data.poster) backdrop.src = data.poster;
function stop() {
  if (worker) worker.terminate();
  worker = null;
  task++;
}
function refresh() {
  for (const [id, key] of [
    ['sun', 'clock'],
    ['surface', 'mesh'],
    ['quality', 'passes'],
  ]) {
    for (const b of $(id).children)
      b.setAttribute(
        'aria-pressed',
        +b.dataset.val === Number(state[key]) ? 'true' : 'false',
      );
  }
  $('angle').value = state.angle;
  $('angleText').textContent = state.angle + '°';
  $('flags').checked = state.flags;
  $('legend').textContent =
    ['Sunrise', 'Midday', 'Dusk'][state.clock] +
    '  /  ' +
    (state.mesh ? 'Terrain mesh' : 'Original solids');
}
function start(opts, handler) {
  window.labError = '';
  stop();
  const id = task;
  function issue(msg) {
    stop();
    delete $('test').dataset.busy;
    $('test').textContent = 'Retry comparison';
    $('ready').textContent = 'Error';
    $('ready').className = 'error';
    $('result').className = 'error';
    $('result').textContent =
      msg + ' Try a browser with WebAssembly and local workers enabled.';
    $('test').disabled = false;
    window.labError = msg;
  }
  try {
    worker = new Worker(workerURL);
    worker.onmessage = ({ data: d }) => {
      if (id !== task) return;
      if (d.type === 'issue') issue(d.message);
      else handler(d);
    };
    worker.onerror = (ev) => {
      if (id === task) issue(ev.message || 'Worker unavailable');
    };
    worker.postMessage(opts);
  } catch (e) {
    issue(String(e));
  }
}
function draw(fast = false, keep = false) {
  clearTimeout(delay);
  refresh();
  $('test').disabled = false;
  $('test').textContent = 'Run comparison ↗';
  if (!keep) {
    $('result').textContent = '';
    window.comparison = null;
  }
  $('ready').textContent = 'Tracing';
  $('ready').className = '';
  const width = fast ? 224 : innerWidth < 640 ? 448 : 704,
    height = (width * 5) / 8,
    passes = fast ? 1 : state.passes;
  $('loading').max = passes;
  $('loading').value = 0;
  $('timing').textContent = 'Preparing rays';
  wasRendering = true;
  start({ ...state, width, height, passes, action: 'render' }, (d) => {
    if (d.type === 'scene')
      $('shapeCount').textContent =
        d.count.toLocaleString('en-US') + ' shapes · 1,296 elevations';
    if (d.type === 'progress') $('loading').value = d.n;
    if (d.type === 'frame') {
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      ctx.putImageData(new ImageData(d.buf, width, height), 0, 0);
      painted = true;
      $('loading').value = d.n;
      $('timing').textContent =
        d.n + ' spp · ' + (d.ms / 1000).toFixed(2) + ' s';
      $('res').textContent = width + ' × ' + height + ' · 4 bounces';
      window.lastFrame = {
        width,
        height,
        n: d.n,
        ms: d.ms,
        done: d.done,
        ...state,
      };
      if (d.done) {
        wasRendering = false;
        $('ready').textContent = 'Rendered';
        stop();
      }
    }
  });
}
function compare() {
  clearTimeout(delay);
  if ($('test').dataset.busy === 'yes') {
    delete $('test').dataset.busy;
    draw();
    return;
  }
  refresh();
  const again = wasRendering;
  $('test').dataset.busy = 'yes';
  $('test').textContent = 'Cancel comparison';
  $('result').className = '';
  $('result').textContent = 'Tracing identical samples, pair 1 of 3…';
  $('ready').textContent = 'Comparing';
  $('loading').max = 3;
  $('loading').value = 0;
  window.comparison = null;
  start({ ...state, action: 'test', width: 16, height: 10, spp: 289 }, (d) => {
    if (d.type === 'pair') {
      $('loading').value = d.k;
      $('result').textContent =
        'Checked ' + d.k + ' of 3 pairs · ' + d.record.diff + ' changed pixels';
    }
    if (d.type === 'checked') {
      stop();
      delete $('test').dataset.busy;
      $('test').textContent = 'Run again ↗';
      $('ready').textContent = 'Compared';
      $('result').className = d.changed ? 'error' : '';
      const title = document.createElement('strong');
      title.textContent = d.changed
        ? 'Pixel mismatch'
        : d.ratio.toFixed(1) + '× in this scene';
      const file = document.createElement('a');
      file.textContent = 'Save measurements';
      if (downloadURL) URL.revokeObjectURL(downloadURL);
      file.href = downloadURL = URL.createObjectURL(
        new Blob([JSON.stringify(d, null, 2)], { type: 'application/json' }),
      );
      file.download = 'rattle-wasm-comparison.json';
      $('result').replaceChildren(
        title,
        document.createTextNode(
          'Median ' +
            Math.round(d.baselineMs) +
            ' → ' +
            Math.round(d.acceleratedMs) +
            ' ms · ' +
            d.changed +
            ' of 160 pixels differ. Three pairs at 16 × 10 and 289 samples per pixel.',
        ),
        file,
      );
      window.comparison = d;
      if (again) draw(false, true);
    }
  });
}
function update(preview = false) {
  delete $('test').dataset.busy;
  draw(preview);
  if (preview) delay = setTimeout(() => draw(), 290);
}
for (const [id, key] of [
  ['sun', 'clock'],
  ['surface', 'mesh'],
  ['quality', 'passes'],
]) {
  $(id).onclick = (e) => {
    if (e.target.nodeName === 'BUTTON') {
      const n = +e.target.dataset.val;
      state[key] = key === 'mesh' ? !!n : n;
      update();
    }
  };
}
$('angle').oninput = (e) => {
  state.angle = +e.target.value;
  update(true);
};
$('flags').onchange = (e) => {
  state.flags = e.target.checked;
  update();
};
$('reset').onclick = () => {
  state = { clock: 0, mesh: true, angle: 29, passes: 24, flags: true };
  update();
};
let drag;
canvas.onpointerdown = (e) => {
  drag = [e.clientX, state.angle];
  canvas.setPointerCapture(e.pointerId);
};
canvas.onpointermove = (e) => {
  if (!drag) return;
  const a = Math.max(
    -55,
    Math.min(55, Math.round(drag[1] + (e.clientX - drag[0]) * 0.27)),
  );
  if (a !== state.angle) {
    state.angle = a;
    update(true);
  }
};
canvas.onpointerup = canvas.onpointercancel = () => {
  drag = null;
};
$('test').onclick = compare;
draw();
