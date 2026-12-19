// This worker is concatenated after the pinned suite, scene and package helpers.
'use strict';
const median = (xs) => {
  const a = [...xs].sort((a, b) => a - b),
    i = a.length >> 1;
  return (a[i] + a[a.length - 1 - i]) / 2;
};
function requireEqual(label, a, b) {
  if (a.length !== b.length) throw Error(label + ' length');
  for (let i = 0; i < a.length; i++) if (a[i] !== b[i]) throw Error(label + ' mismatch at ' + i);
}
function block(fn, count) {
  const t = performance.now();
  let out;
  for (let i = 0; i < count; i++) out = fn(i);
  return { us: (1000 * (performance.now() - t)) / count, out };
}
function calibrate(fn) {
  for (let n = 1; n < 16777216; n *= 2) {
    const { us } = block(fn, n);
    if (n * us >= 6000) return Math.max(1, Math.ceil(12000 / us));
  }
  throw Error('Timer did not advance');
}
async function run({ binaries, hashes, rounds = 12, sizes = [4096, 32, 16384] }) {
  if (rounds % 2 || rounds < 2) throw Error('Need even pairs');
  const rows = [],
    controls = [],
    pictures = [],
    startup = [],
    start = performance.now();
  const binariesOf = binaries.map((set) =>
    Object.fromEntries(
      Object.entries(set).map(([key, value]) => [key, Uint8Array.from(atob(value), (c) => c.charCodeAt(0))]),
    ),
  );
  const progress = (text) => self.postMessage({ progress: text });
  function compare(label, pair, verify, iterations) {
    const times = [[], []];
    verify(pair.map((fn) => fn(0)));
    // Both members see the same input, in alternating order. For the fast
    // kernels independently target a measurable interval in both runtimes.
    const count = iterations ? [iterations, iterations] : pair.map(calibrate);
    for (let r = 0; r < rounds; r++) {
      const out = [];
      const first = (rows.length + r) % 2;
      for (const i of [first, 1 - first]) {
        const sample = block(pair[i], count[i]);
        times[i].push(sample.us);
        out[i] = sample.out;
      }
      verify(out);
    }
    const [before, after] = times.map(median);
    if (!after || !before) throw Error('Insufficient clock resolution for ' + label);
    const wins = times[0].filter((t, i) => t > times[1][i]).length;
    rows.push({ label, count, times, before, after, speedup: before / after, wins });
  }
  function control(label, fn) {
    const n = calibrate(fn);
    const times = Array.from({ length: 6 }, () => block(fn, n).us);
    controls.push({ label, n, times, us: median(times) });
  }
  progress('Checking component math');
  const suites = [];
  for (const bytes of binariesOf) {
    const suite = await Bench.init(bytes);
    startup.push(suite.startup);
    suites.push(suite.modules);
  }
  const packages = [
    await createMath(binariesOf[0].translated),
    await createTunedMath(binariesOf[1].translated),
  ];
  const assemblyOnly = await createMath(binariesOf[1].translated);
  for (const n of sizes) {
    for (const kind of ['samples', 'develop']) {
      progress(kind + ' · ' + n + ' records');
      const cases = suites.map((m) => Bench.cases(m, kind, n, 0x75aa3491));
      const label = kind + ' ' + n;
      const reference = cases[0].reference;
      for (const id of ['translated', 'rust', 'zero']) {
        for (const suffix of ['', 'Copy']) {
          const group = cases.map((c) => c.variants.find((v) => v.id === id + suffix));
          compare(
            label + ' ' + id + (suffix ? ' copy' : ' resident'),
            group.map((v) => v.run),
            () => group.forEach((v) => requireEqual(label, v.result, reference)),
          );
        }
      }
      if (n === 4096) {
        const source = cases[0].source;
        compare(
          label + ' translated process',
          packages.map((api) => () => api.process(kind, source)),
          (result) => result.forEach((a) => requireEqual(label, a, reference)),
        );
        if (kind === 'develop') {
          compare(
            label + ' translated process (Wasm only)',
            [packages[0], assemblyOnly].map((api) => () => api.process(kind, source)),
            (result) => result.forEach((a) => requireEqual(label, a, reference)),
          );
        }
        control(label + ' typed JS', cases[0].variants[0].run);
        if (kind === 'samples') {
          const cached = Bench.cases(suites[0], 'cached', n, 0x75aa3491);
          for (const id of ['translated', 'translatedCopy', 'rust', 'zero']) {
            const v = cached.variants.find((v) => v.id === id);
            control('original cached ' + id, v.run);
            requireEqual(id, v.result, reference);
          }
        }
      }
    }
  }
  for (const [mesh, width, height, spp] of [
    [false, 128, 80, 2],
    [true, 128, 80, 2],
    [true, 448, 280, 1],
  ]) {
    const label = 'alpine ' + (mesh ? 'mesh' : 'solids') + (width === 448 ? ' 448x280' : '');
    progress(label);
    const frames = binariesOf.map((set, i) => {
      const t = performance.now();
      const w = new WebAssembly.Instance(new WebAssembly.Module(set.alpine)).exports;
      alpineScene(w, { width, height, angle: 29, clock: 0, mesh, flags: true });
      const frame = () => {
        w.prepare(1);
        if (w.trace(0, width * height, 0, spp) !== 1) throw Error('Trace refused');
        return new Uint8Array(w.memory.buffer, w.pixels(), 4 * width * height).slice();
      };
      frame();
      startup[i][label] = { firstSceneTraceCopyMs: performance.now() - t };
      return frame;
    });
    compare(label, frames, ([a, b]) => requireEqual(label, a, b), 1);
    pictures.push({ label, width, height, pixels: frames[1]() });
  }
  progress('Checking two lighting conditions across all ports');
  let studioChecks = 0;
  const choices = (id) => ({ unit: id, mirror: id, develop: id, cached: id });
  for (const light of [0, 1]) {
    const js = renderStudio(Bench, {}, {}, 4096, light);
    for (const id of ['translated', 'rust', 'zero'])
      for (const suite of suites) {
        const image = renderStudio(Bench, suite, choices(id), 4096, light);
        requireEqual(id, image, js);
        studioChecks++;
        if (id === 'translated' && suite === suites[1])
          pictures.push({ label: 'studio ' + light, width: 640, height: 320, pixels: image });
      }
  }
  progress('Timing the complete studio render');
  compare(
    'studio translated',
    suites.map((m) => () => renderStudio(Bench, m, choices('translated'), 4096, 0)),
    ([a, b]) => requireEqual('studio', a, b),
    1,
  );
  const result = {
    ua: navigator.userAgent,
    rounds,
    hashes,
    rows,
    controls,
    startup,
    studioChecks,
    elapsedMs: performance.now() - start,
  };
  self.postMessage({ result, pictures });
}
// Render both originals and candidates before timing. Never substitute
// the reference image when a pixel differs.
function preview({ binaries, mesh = true, clock = 0, angle = 29 }) {
  const width = 448,
    height = 280,
    spp = 3;
  const frames = binaries.map((set) => {
    const bytes = Uint8Array.from(atob(set.alpine), (c) => c.charCodeAt(0));
    const w = new WebAssembly.Instance(new WebAssembly.Module(bytes)).exports;
    alpineScene(w, { width, height, angle, clock, mesh, flags: true });
    if (!w.prepare(1) || !w.trace(0, width * height, 0, spp)) throw Error('Cannot trace this scene');
    return new Uint8ClampedArray(w.memory.buffer, w.pixels(), 4 * width * height).slice();
  });
  self.postMessage(
    { frames },
    frames.map((f) => f.buffer),
  );
}
self.onmessage = async ({ data }) => {
  try {
    if (data.preview) preview(data);
    else await run(data);
  } catch (err) {
    self.postMessage({ issue: String(err) });
  }
};
