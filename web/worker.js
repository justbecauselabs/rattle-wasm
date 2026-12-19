const tell = (type, data = {}) => postMessage({ type, ...data });
const now = () => performance.now();
let wasm;
function bytes(w, h) {
  return new Uint8ClampedArray(
    wasm.memory.buffer,
    wasm.pixels(),
    4 * w * h,
  ).slice();
}
function run(o) {
  const { width: w, height: h, passes } = o;
  const start = now(),
    s = alpineScene(wasm, o);
  wasm.prepare(1);
  const setup = now() - start;
  tell('scene', { ...s, setup });
  let p = 0;
  for (const last of [1, 4, 12, 24, 48, 96, 160, 224, 289].filter(
    (p) => p <= passes,
  )) {
    const batch = Math.max(1, Math.floor(58000 / (w * (last - p))));
    let checkpoint = now();
    for (let row = 0; row < h; row += batch) {
      const b = Math.min(h, row + batch);
      if (!wasm.trace(row * w, b * w, p, last)) throw Error('Render failed');
      if (now() - checkpoint > 160) {
        tell('progress', { n: p + ((last - p) * b) / h });
        checkpoint = now();
      }
    }
    p = last;
    const buf = bytes(w, h);
    postMessage(
      { type: 'frame', n: last, buf, ms: now() - start, done: last === passes },
      [buf.buffer],
    );
  }
}
function check(opt) {
  const { width: w, height: h, spp } = opt;
  const setupStart = now(),
    info = alpineScene(wasm, opt),
    setup = now() - setupStart;
  const time = (fast) => {
    const start = now();
    wasm.prepare(fast ? 1 : 0);
    const t = now();
    const ok =
      !fast && !opt.mesh && spp === 289
        ? wasm.reference()
        : wasm.trace(0, w * h, 0, spp);
    const stop = now();
    if (!ok) throw Error('Invalid comparison scene');
    return {
      pixels: bytes(w, h),
      build: t - start,
      compute: stop - t,
      total: stop - start,
    };
  };
  const records = [];
  // Tiny preflight for both paths. No variable sample counts or early convergence.
  for (const fast of [0, 1]) {
    wasm.prepare(fast);
    wasm.trace(0, Math.min(12, w * h), 0, 3);
  }
  for (const k of [0, 1, 2]) {
    const a = k === 1 ? null : time(false),
      b = time(true),
      ref = a || time(false);
    let diff = 0,
      worst = 0;
    for (let i = 0; i < ref.pixels.length; i += 4) {
      let d = 0;
      for (let j = 0; j < 4; j++)
        d = Math.max(d, Math.abs(ref.pixels[i + j] - b.pixels[i + j]));
      if (d > 0) diff++;
      if (d > worst) worst = d;
    }
    const record = {
      order: k === 1 ? 'BA' : 'AB',
      diff,
      worst,
      a: ref.total,
      b: b.total,
      referenceMs: ref.compute,
      fastMs: b.compute,
      indexMs: b.build,
    };
    records.push(record);
    tell('pair', { k: k + 1, record });
  }
  const med = (key) => records.map((x) => x[key]).sort((a, b) => a - b)[1];
  const a = med('a'),
    b = med('b');
  const result = {
    ...opt,
    ...info,
    setup,
    records,
    baselineMs: a,
    acceleratedMs: b,
    ratio: a / b,
    changed: Math.max(...records.map((x) => x.diff)),
  };
  tell('checked', result);
}
self.onmessage = async ({ data: d }) => {
  try {
    const bin = Uint8Array.from(atob(encoded), (c) => c.charCodeAt(0));
    wasm = (await WebAssembly.instantiate(bin)).instance.exports;
    if (d.action === 'test') check(d);
    else run(d);
  } catch (error) {
    tell('issue', { message: String(error) });
  }
};
