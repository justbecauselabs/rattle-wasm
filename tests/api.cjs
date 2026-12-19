const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { runInThisContext } = require('node:vm');
const binary = new WebAssembly.Module(readFileSync('build/rattle.wasm'));
assert.deepEqual(WebAssembly.Module.imports(binary), []);
const w = new WebAssembly.Instance(binary).exports;
assert.equal(w.pixels(), 0);
assert.equal(w.prepare(1), 0);
for (const [x, y] of [
  [0, 10],
  [1, 0],
  [-1, 1],
  [1281, 1],
  [40, 961],
])
  assert.equal(w.setup(x, y, 0), 0);
assert.equal(w.setup(12, 8, 511), 1);
assert.equal(w.camera(65537, 1, 0, 0, 0, 1, 1, 0, 0, 0, 1, 0), 0);
assert.equal(w.lights(4, 3, 9, -1, 0, 0), 0);
assert.equal(w.object(0, 0, 0, 0, -1, 0, 0, 0, 0, 0), 0);
assert.equal(w.object(1, 0, 0, 0, 0, 3, 4, 0, 0, 0), 0);
assert.equal(w.object(0, 0, 0, 0, 1, 0, 0, 0, 256, 0), 0);
for (const args of [
  [0, 0, 0, 1],
  [0, 97, 0, 1],
  [0, 1, 0, 290],
  [0, 1, 1, 1],
  [0, 1, 0, 65537],
])
  assert.equal(w.trace(...args), 0);
runInThisContext(readFileSync('web/scene.js', 'utf8'));
alpineScene(w, { width: 12, height: 8, mesh: true });
assert.equal(w.reference(), 0);
assert.equal(w.prepare(1), 1);
assert.equal(w.trace(0, 96, 0, 4), 1);
const pixels = () =>
  new Uint8Array(w.memory.buffer, w.pixels(), 96 * 4).slice();
const before = pixels();
assert.ok(before.every((v, i) => i % 4 !== 3 || v === 255));
assert.ok(new Set(before).size > 8);
assert.equal(w.prepare(1), 1);
assert.equal(w.trace(0, 96, 0, 1), 1);
assert.equal(w.trace(0, 96, 1, 4), 1);
assert.deepEqual(pixels(), before);
console.log('Wasm API, range checks and progressive rendering passed');
