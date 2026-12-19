// SPDX-License-Identifier: Apache-2.0
// Shared by the browser worker and Node. Times are microseconds per batch.
'use strict';
const Bench = (() => {
  const MAX = 16384;
  const kinds = {
    unit: [Float64Array, 3, Float64Array, 3, 0],
    mirror: [Float64Array, 6, Float64Array, 3, 0],
    develop: [Float64Array, 3, Uint8Array, 3, 1],
    samples: [Uint16Array, 17, Uint16Array, 16, 2],
    cached: [Uint16Array, 17, Uint16Array, 16, 2],
  };
  const patterns = new Uint16Array(289 * 16);
  const js = {
    unit(a, b) {
      for (let i = 0; i < a.length; i += 3) {
        const x = a[i],
          y = a[i + 1],
          z = a[i + 2],
          len = Math.sqrt(x * x + y * y + z * z);
        b[i] = x / len;
        b[i + 1] = y / len;
        b[i + 2] = z / len;
      }
    },
    mirror(a, b) {
      for (let i = 0, j = 0; i < a.length; i += 6, j += 3) {
        const x = a[i],
          y = a[i + 1],
          z = a[i + 2],
          u = a[i + 3],
          v = a[i + 4],
          w = a[i + 5];
        const k = 2 * (x * u + y * v + z * w);
        b[j] = x - k * u;
        b[j + 1] = y - k * v;
        b[j + 2] = z - k * w;
      }
    },
    develop(a, b) {
      for (let i = 0; i < a.length; i++) {
        const v = a[i];
        b[i] = 255 * (v / (v + 0.03125)) + 0.5;
      }
    },
    cached(a, b) {
      for (let i = 0, j = 0; i < a.length; i += 17, j += 16) {
        const offset = a[i] * 16;
        for (let k = 0; k < 16; k++)
          b[j + k] = patterns[offset + k] + a[i + k + 1];
      }
    },
    samples(a, b) {
      for (let i = 0, j = 0; i < a.length; i += 17, j += 16) {
        const row = (a[i] / 17) | 0,
          start = a[i] % 17;
        for (let k = 0; k < 16; k++) {
          b[j + k] = (((row * k + start) % 17) * 17 + row) * 227 + a[i + k + 1];
        }
      }
    },
  };

  function fixture(kind, n, seed = 0x75aa3491) {
    if (!Number.isInteger(n) || n < 0 || n > MAX)
      throw RangeError('Record count outside supported range');
    const [Input, width] = kinds[kind],
      a = new Input(n * width);
    let state = seed;
    function random() {
      state = (Math.imul(1664525, state) + 1013904223) >>> 0;
      return state / 4294967296;
    }
    for (let i = 0; i < a.length; i += width) {
      if (kind === 'samples' || kind === 'cached') {
        a[i] = (i / width) % 289;
        for (let j = 1; j <= 16; j++) a[i + j] = random() * 65536;
      } else if (kind === 'develop') {
        for (let j = 0; j < 3; j++) a[i + j] = random() ** 4 * 4;
      } else {
        for (let j = 0; j < width; j++) a[i + j] = 2 * random() - 1;
        if (kind === 'mirror') {
          const s = Math.sqrt(a[i + 3] ** 2 + a[i + 4] ** 2 + a[i + 5] ** 2);
          for (let j = 3; j < 6; j++) a[i + j] /= s;
        }
      }
    }
    // Include exact axes, black, the half-tone boundary, wrapping and extremes.
    if (n) {
      if (kind === 'unit') a.set([0, 0, -1]);
      if (kind === 'mirror') a.set([1, -2, 0, 0, 1, 0]);
      if (kind === 'develop') a.set([0, 1 / 32, 1e8]);
      if (kind === 'samples' || kind === 'cached') {
        a[1] = 0;
        a[2] = 65535;
      }
    }
    return a;
  }

  function check(label, actual, expected) {
    if (actual.length !== expected.length)
      throw Error(label + ' length mismatch');
    for (let i = 0; i < actual.length; i++) {
      if (!Number.isFinite(expected[i]) || !Object.is(actual[i], expected[i])) {
        throw Error(
          label +
            ' at ' +
            i +
            ' got ' +
            actual[i] +
            ', expected ' +
            expected[i],
        );
      }
    }
  }

  function seedTable() {
    const seeds = new Uint16Array(289 * 17);
    for (let j = 0; j < 289; j++) seeds[j * 17] = j;
    js.samples(seeds, patterns);
  }
  seedTable();

  async function init(binaries) {
    const modules = {},
      startup = {};
    for (const name of ['translated', 'rust', 'zero']) {
      const bytes = binaries[name],
        start = performance.now();
      const { instance, module } = await WebAssembly.instantiate(bytes);
      const ms = performance.now() - start;
      if (WebAssembly.Module.imports(module).length)
        throw Error('Unexpected import');
      modules[name] = instance.exports;
      startup[name] = { bytes: bytes.byteLength, instantiateMs: ms };
    }
    const seeds = new Uint16Array(289 * 17);
    for (let j = 0; j < 289; j++) seeds[j * 17] = j;
    const start = performance.now();
    js.samples(seeds, patterns);
    startup.js = { tableMs: performance.now() - start };
    for (const [name, w] of Object.entries(modules)) {
      const zero = name === 'zero',
        buf = w.memory.buffer;
      const input = new Uint16Array(
        buf,
        zero ? 0 : w.input(true),
        seeds.length,
      );
      const output = new Uint16Array(
        buf,
        zero ? 0xc0000 : w.output(2),
        patterns.length,
      );
      const table = new Uint16Array(
        buf,
        zero ? 0x140000 : w.table(),
        patterns.length,
      );
      const t = performance.now();
      input.set(seeds);
      w.samples(289);
      table.set(output);
      startup[name].tableMs = performance.now() - t;
      check(name + ' table', table, patterns);
    }
    return { modules, startup };
  }

  // The same input copy, kernel call and output copy serve the benchmark and the picture.
  function bind(modules, kind, n, id) {
    if (id === 'js') return js[kind];
    const name = id.replace(/Copy$/, '');
    const w = modules[name],
      zero = name === 'zero',
      mem = w.memory.buffer;
    const [Input, width, Output, outWidth, tag] = kinds[kind];
    const input = new Input(mem, zero ? 0 : w.input(tag === 2), n * width);
    const output = new Output(
      mem,
      zero ? 0xc0000 : w.output(tag),
      n * outWidth,
    );
    const kernel = w[kind];
    const copy = (source, result) => {
      input.set(source);
      kernel(n);
      result.set(output);
    };
    return Object.assign(copy, { input, output, kernel });
  }

  function cases(modules, kind, n, seed) {
    const [, , Output, outWidth] = kinds[kind];
    const source = fixture(kind, n, seed),
      reference = new Output(n * outWidth);
    const jsKernel = js[kind];
    // A cached path must always match the direct formula.
    (kind === 'cached' ? js.samples : jsKernel)(source, reference);
    const result = new Output(reference.length);
    const variants = [
      { id: 'js', run: () => jsKernel(source, result), result },
    ];
    for (const name of Object.keys(modules)) {
      const copy = bind(modules, kind, n, name);
      const { input, output, kernel } = copy;
      const copied = new Output(reference.length);
      input.set(source);
      variants.push({ id: name, run: () => kernel(n), result: output });
      variants.push({
        id: name + 'Copy',
        run: () => copy(source, copied),
        result: copied,
      });
    }
    for (const v of variants) {
      // Poison the destination before each standalone check to expose partial writes.
      v.result.fill(Output === Float64Array ? NaN : 91);
      v.run();
      check(kind + ' / ' + v.id, v.result, reference);
    }
    return { variants, reference, source };
  }

  function elapsed(run, count) {
    const t = performance.now();
    for (let i = 0; i < count; i++) run();
    return performance.now() - t;
  }
  function calibrate(run) {
    // Give even coarse browser clocks several ticks per measurement.
    let count = 1,
      ms;
    do {
      ms = elapsed(run, count);
      if (ms >= 8) break;
      count *= 2;
      if (count > 16777216) throw Error('Timer resolution too coarse');
    } while (true);
    return Math.max(1, Math.ceil((count * 14) / ms));
  }
  function median(values) {
    const sorted = values.slice().sort((a, b) => a - b),
      i = sorted.length >> 1;
    return (sorted[i - 1] + sorted[i]) / 2; // two complete, opposed rotations
  }
  async function run(binaries, n, progress = () => {}, initialized) {
    if (!Number.isInteger(n) || n < 1 || n > MAX)
      throw RangeError('Invalid batch size');
    const { modules, startup } = initialized || (await init(binaries));
    const report = {
      version: 1,
      records: n,
      seed: 0x75aa3491,
      startup,
      units: 'microseconds per batch',
      results: {},
    };
    for (const kind of Object.keys(kinds)) {
      progress(kind);
      const { variants, reference } = cases(modules, kind, n, report.seed);
      const timings = {};
      for (const { id, run } of variants) {
        const warm = calibrate(run);
        elapsed(run, warm);
        timings[id] = { repeats: calibrate(run), us: [] };
      }
      // Each path gets every starting position twice, once in each direction.
      const m = variants.length;
      for (const dir of [1, -1])
        for (let turn = 0; turn < m; turn++) {
          for (let j = 0; j < m; j++) {
            const v = variants[(turn + dir * j + m) % m],
              row = timings[v.id];
            const duration = elapsed(v.run, row.repeats);
            if (!(duration > 0)) throw Error('Timer unavailable');
            row.us.push((duration * 1000) / row.repeats);
            check(kind + ' / ' + v.id, v.result, reference);
          }
        }
      for (const row of Object.values(timings)) row.medianUs = median(row.us);
      report.results[kind] = { values: reference.length, timings };
      progress(kind, report.results[kind]);
    }
    return report;
  }
  // Use a Wasm path in the picture only if it consistently beats JS including copies.
  function select(timings) {
    const best = ['translatedCopy', 'rustCopy', 'zeroCopy']
      .filter((id) => {
        const t = timings[id],
          js = timings.js;
        return (
          t.medianUs < 0.95 * js.medianUs &&
          t.us.filter((x, i) => x < js.us[i]).length >= 10
        );
      })
      .sort((a, b) => timings[a].medianUs - timings[b].medianUs);
    return best[0] || 'js';
  }
  return { MAX, kinds, js, init, fixture, cases, check, run, bind, select };
})();
if (typeof module !== 'undefined') module.exports = Bench;
