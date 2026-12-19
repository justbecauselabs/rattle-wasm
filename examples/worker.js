'use strict';
let modules = {},
  selected = {},
  batch = 4096;

function paint(light) {
  const expected = renderStudio(Bench, {}, {}, batch, light);
  const pixels = Object.keys(selected).length
    ? renderStudio(Bench, modules, selected, batch, light)
    : expected;
  Bench.check('Selected renderer', pixels, expected);
  postMessage({ pixels, light }, [pixels.buffer]);
}

onmessage = async ({ data }) => {
  try {
    if (data.light !== undefined) {
      paint(data.light);
      return;
    }
    const { encoded, n } = data;
    const binaries = Object.fromEntries(
      Object.entries(encoded).map(([k, b64]) => [
        k,
        Uint8Array.from(atob(b64), (c) => c.charCodeAt(0)),
      ]),
    );
    const initialized = await Bench.init(binaries);
    const report = await Bench.run(
      binaries,
      n,
      (kind, result) => postMessage({ kind, result }),
      initialized,
    );
    modules = initialized.modules;
    batch = n;
    const fields = ['cached', 'unit', 'mirror', 'develop'];
    const options = (fn) => Object.fromEntries(fields.map((k) => [k, fn(k)]));
    selected = options((k) => Bench.select(report.results[k].timings));
    postMessage({ checking: true });
    const expected = renderStudio(Bench, {}, {}, batch);
    for (const name of Object.keys(modules)) {
      const pixels = renderStudio(
        Bench,
        modules,
        options(() => name + 'Copy'),
        batch,
      );
      Bench.check(name + ' image', pixels, expected);
    }
    paint(0);
    report.picture = {
      width: 640,
      height: 320,
      matchedPixelsPerPath: expected.length / 4,
      paths: ['translated', 'rust', 'zero', 'selected'],
      selected,
    };
    postMessage({ report });
  } catch (error) {
    selected = {};
    modules = {};
    postMessage({ error: error.message || String(error) });
  }
};
