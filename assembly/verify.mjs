import assert from 'node:assert/strict';
import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
import { runInThisContext } from 'node:vm';
const script = (name) => readFileSync('build/base/' + name + '.js', 'utf8');
const B = runInThisContext(script('suite') + '\nBench');
const scene = runInThisContext(script('scene') + '\nalpineScene');
const dirs = ['build/base/', 'build/'];
const names = ['translated', 'rust', 'zero'];
const bytes = (dir, name) => readFileSync(dir + name + '.wasm');
const compile = (dir, name) => new WebAssembly.Module(bytes(dir, name));
const instance = (dir, name) => new WebAssembly.Instance(compile(dir, name)).exports;
const info = { mathValues: 0, pixels: 0, frames: [] };
for (const name of [...names, 'alpine']) {
  const [a, b] = dirs.map((d) => compile(d, name));
  assert.deepEqual(WebAssembly.Module.imports(b), []);
  const abi = (m) =>
    WebAssembly.Module.exports(m)
      .map((e) => e.kind + ' ' + e.name)
      .sort();
  assert.deepEqual(abi(a), abi(b));
}
const suites = await Promise.all(
  dirs.map(
    async (dir) => (await B.init(Object.fromEntries(names.map((name) => [name, bytes(dir, name)])))).modules,
  ),
);
function compare(kind, input) {
  const [, width, Output, outWidth] = B.kinds[kind];
  const n = input.length / width,
    expected = new Output(n * outWidth);
  B.js[kind === 'cached' ? 'samples' : kind](input, expected);
  for (const modules of suites)
    for (const name of names) {
      const job = B.bind(modules, kind, n, name);
      const buf = job.output.buffer;
      const end = job.output.byteOffset + job.output.byteLength;
      const guard =
        n < 16384
          ? new Uint8Array(buf, end, Math.min(Output.BYTES_PER_ELEMENT * outWidth, buf.byteLength - end))
          : new Uint8Array();
      guard.fill(0xa5);
      job.output.fill(Output === Float64Array ? NaN : 91);
      job.input.set(input);
      job.kernel(n);
      B.check(kind + ' ' + name, job.output, expected);
      assert.ok(
        guard.every((x) => x === 0xa5),
        'tail overwrite ' + kind,
      );
      info.mathValues += expected.length;
    }
}
for (const kind of Object.keys(B.kinds)) {
  for (const n of [0, 1, 2, 3, 4, 5, 6, 7, 8, 9, 15, 16, 17, 31, 32, 33, 288, 289, 290, 4096, 16383, 16384]) {
    compare(kind, B.fixture(kind, n, 0xd6cf2024 + n));
  }
}
const boundary = new Float64Array(256 * 3);
// Test the two adjacent representable inputs around each output transition.
for (let i = 0; i < 255; i++) {
  const f = new Float64Array([(0.03125 * (i + 0.5)) / (255 - i - 0.5)]);
  const bits = new BigUint64Array(f.buffer);
  boundary[3 * i + 1] = f[0];
  bits[0]--;
  boundary[3 * i] = f[0];
  bits[0] += 2n;
  boundary[3 * i + 2] = f[0];
}
boundary.set([-0, Number.MIN_VALUE, Number.MAX_VALUE], 765);
compare('develop', boundary);
for (let k = 1; k <= 6; k++) {
  const x = B.fixture('samples', 16384, k);
  for (let i = 0; i < x.length; i += 17) x[i] = x[i + 1] % 289;
  compare('samples', x);
  compare('cached', x);
}
for (const name of names) {
  for (const kind of ['samples', 'develop']) {
    const raw = instance('build/', name);
    for (const n of [-1, 16385]) assert.throws(() => raw[kind](n), WebAssembly.RuntimeError);
  }
  const job = B.bind(suites[1], 'samples', 1, name);
  for (const bad of [289, 0xffff]) {
    job.input[0] = bad;
    assert.throws(() => job.kernel(1), WebAssembly.RuntimeError);
  }
}
const renderers = dirs.map((d) => instance(d, 'alpine'));
const sha = (b) => createHash('sha256').update(b).digest('hex');
for (const mesh of [false, true])
  for (const [width, height, spp, angle, clock, flags] of [
    [16, 10, 289, 29, 0, true],
    [160, 100, 4, -37, 2, false],
    [224, 140, 1, 11, 1, true],
    [704, 440, 1, 29, 0, true],
    [448, 280, 1, -55, 1, false],
    ...Array.from({ length: 12 }, (_, i) => [55, 37, 3, 29 * i - 150, i % 3, i % 2 === 0]),
  ]) {
    const opts = { width, height, angle, clock, mesh, flags };
    const [a, b] = renderers.map((w, which) => {
      scene(w, opts);
      assert.equal(w.prepare(1), 1);
      let p = 0;
      for (const q of (which ? [1, 4, 12, 24, 48, 96, 160, 224].filter((x) => x < spp) : []).concat(spp)) {
        const stride = which ? 7 : height;
        for (let y = 0; y < height; y += stride)
          assert.equal(w.trace(y * width, Math.min(y + stride, height) * width, p, q), 1);
        p = q;
      }
      return Buffer.from(w.memory.buffer, w.pixels(), width * height * 4);
    });
    assert.ok(a.equals(b), 'pixel mismatch ' + JSON.stringify(opts));
    info.frames.push({ ...opts, spp, sha256: sha(a) });
    info.pixels += a.length / 4;
  }
writeFileSync('build/parity.json', JSON.stringify(info, null, 2) + '\n');
console.log({ ...info, frames: info.frames.length });
