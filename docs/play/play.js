import { snowScene, marbleScene } from './scenes.js';
const $ = (id) => document.getElementById(id),
  view = $('view'),
  ctx = view.getContext('2d', { alpha: false });
const motion = window.matchMedia('(prefers-reduced-motion: reduce)');
let paused = motion.matches,
  globe = true,
  setting = 1,
  n = 1800,
  scene = null,
  version = 0,
  ptr = null;
let last = 0,
  dirty = true,
  request = null,
  worker,
  loaded = '',
  failed = false;
const frames = new Map(),
  pending = new Set();
const engines = {
  'rattle-wasm': () => import('../pkg/v0.2.0/rattle-wasm/index.js'),
  'rust-wasm': () => import('../pkg/v0.2.0/rust-wasm/index.js'),
  'zerolang-wasm': () => import('../pkg/v0.2.0/zerolang-wasm/index.js'),
};
function status() {
  const ready = scene && (!globe || frames.has(setting));
  $('state').textContent = failed
    ? 'Could not load the scene. Try Reset.'
    : !scene
      ? 'Loading Wasm…'
      : !ready
        ? 'Tracing the mountain…'
        : loaded +
          ' · ' +
          (paused ? 'Paused' : globe ? 'Drag to swirl' : 'Drag and throw');
  $('action').disabled = !scene;
  $('save').disabled = !ready;
  $('pause').textContent = paused ? '▶' : 'Ⅱ';
  $('pause').title = paused ? 'Play animation' : 'Pause animation';
  $('pause').setAttribute('aria-label', $('pause').title);
  view.dataset.ready = ready ? 'yes' : 'no';
  view.dataset.backend = loaded;
}
function paint() {
  if (!request && !document.hidden)
    request = requestAnimationFrame((now) => {
      request = null;
      if (!scene) return;
      const dt =
        paused || last === 0 ? 0 : Math.min(0.033, (now - last) / 1000);
      last = now;
      if (!paused || dirty) scene.draw(ctx, dt, n, setting);
      dirty = false;
      if (!paused) paint();
    });
}
function redraw() {
  dirty = true;
  paint();
}
function fail(err) {
  failed = true;
  scene = null;
  status();
  console.error(err);
  if (worker) worker.terminate();
  worker = null;
  pending.clear();
}
function light() {
  if (!globe || !scene) return;
  if (frames.has(setting)) {
    scene.paint(frames.get(setting), setting);
  } else if (!pending.has(setting)) {
    if (!worker) {
      worker = new Worker(new URL('./mountain.js', import.meta.url), {
        type: 'module',
      });
      worker.onmessage = ({ data }) => {
        if (data.error) {
          fail(data.error);
          return;
        }
        frames.set(data.clock, data.frame);
        pending.delete(data.clock);
        if (globe && setting === data.clock) light();
      };
      worker.onerror = (e) => fail(e.message);
    }
    pending.add(setting);
    worker.postMessage(setting);
  }
  status();
  redraw();
}
function choose(i) {
  setting = i;
  [...$('options').children].forEach((el, j) =>
    el.setAttribute('aria-pressed', String(i === j)),
  );
  if (globe) light();
  else redraw();
}
async function init(reset) {
  const v = ++version;
  scene = null;
  ptr = null;
  last = 0;
  failed = false;
  loaded = '';
  if (reset) {
    globe = location.hash !== '#marbles';
    paused = motion.matches;
    const title = globe ? 'Snow globe' : 'Mirror marbles';
    $('title').textContent = title;
    document.title = title + ' · Wasm playground · Just Because Labs';
    $('number').textContent = globe ? '01' : '02';
    $('globe').toggleAttribute('aria-current', globe);
    $('marbles').toggleAttribute('aria-current', !globe);
    (globe ? $('globe') : $('marbles')).setAttribute('aria-current', 'page');
    $('guide').textContent = globe
      ? 'Shake a pocket-sized mountain. Sweep your finger through the snow to send the flakes spinning.'
      : 'Grab a marble and fling it across the room. Switch on gravity to watch the stack tumble.';
    $('action').textContent = globe ? 'Shake the globe' : 'Launch marbles';
    view.setAttribute(
      'aria-label',
      title +
        '. ' +
        $('guide').textContent +
        ' Press Space to ' +
        $('action').textContent.toLowerCase() +
        '.',
    );
    $('measure').textContent = globe ? 'Snowflakes' : 'Marbles';
    $('option').textContent = globe ? 'Light' : 'Gravity';
    const [min, max, step, value] = globe
      ? [100, 3600, 100, 1800]
      : [3, 18, 1, 10];
    Object.assign($('density'), { min, max, step, value });
    n = value;
    $('value').textContent = n.toLocaleString('en-US');
    $('tech').textContent = globe
      ? 'Trace once, shake often.'
      : 'Reflections in motion.';
    $('detail').textContent = globe
      ? 'The Alpine package traces the mountain in a worker. Your math engine generates the flake positions. Each light setting is cached.'
      : 'Your math engine shades each finish once and reflects the velocities of all wall contacts in one batch per physics step.';
    const options = globe ? ['Dawn', 'Noon', 'Dusk'] : ['Float', 'Drop'];
    $('options').replaceChildren(
      ...options.map((value, i) => {
        const button = document.createElement('button');
        button.textContent = value;
        button.onclick = () => choose(i);
        return button;
      }),
    );
    choose(globe ? 1 : 0);
  }
  status();
  try {
    const name = $('backend').value,
      api = await engines[name](),
      engine = await api.create();
    if (v !== version) return;
    scene = globe ? snowScene(engine) : marbleScene(engine);
    loaded = $('backend').selectedOptions[0].textContent;
    if (globe) light();
    status();
    redraw();
  } catch (err) {
    if (v === version) fail(err);
  }
}
function burst() {
  if (!scene) return;
  paused = false;
  last = 0;
  scene.burst(n);
  status();
  redraw();
}
$('pause').onclick = () => {
  paused = !paused;
  last = 0;
  status();
  redraw();
};
$('action').onclick = burst;
$('backend').onchange = () => init(false);
$('reset').onclick = () => init(true);
$('density').oninput = () => {
  n = +$('density').value;
  $('value').textContent = n.toLocaleString('en-US');
  scene?.up?.();
  redraw();
};
$('save').onclick = () =>
  view.toBlob((blob) => {
    if (!blob) return;
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = globe ? 'snow-globe.png' : 'mirror-marbles.png';
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 3000);
  });
const pos = (e) => {
  const r = view.getBoundingClientRect();
  return {
    x: ((e.clientX - r.left) * 960) / r.width,
    y: ((e.clientY - r.top) * 800) / r.height,
    id: e.pointerId,
  };
};
view.onpointerdown = (e) => {
  if (!scene || ptr) return;
  ptr = pos(e);
  view.setPointerCapture(ptr.id);
  if (globe) scene.drag(ptr.x, ptr.y, 0, -22);
  else scene.down(ptr.x, ptr.y, n);
  paused = false;
  status();
  redraw();
};
view.onpointermove = (e) => {
  if (!ptr || ptr.id !== e.pointerId || !scene) return;
  const p = pos(e);
  scene.drag(p.x, p.y, p.x - ptr.x, p.y - ptr.y);
  ptr = p;
};
view.onlostpointercapture = (e) => {
  if (ptr?.id === e.pointerId) {
    ptr = null;
    scene?.up?.();
  }
};
view.onkeydown = (e) => {
  if (e.code === 'Space') {
    e.preventDefault();
    burst();
  }
};
document.addEventListener('visibilitychange', () => {
  last = 0;
  if (!document.hidden) redraw();
});
window.addEventListener('hashchange', () => init(true));
const preferred = new URLSearchParams(location.search).get('engine');
if (Object.hasOwn(engines, preferred)) $('backend').value = preferred;
init(true);
