// Compare final RGBA bytes. Include the unmodified full-sample path for the solids.
const vm = require('node:vm'),
  fs = require('node:fs'),
  crypto = require('node:crypto'),
  assert = require('node:assert/strict');
vm.runInThisContext(fs.readFileSync('web/scene.js', 'utf8'));
const w = new WebAssembly.Instance(
  new WebAssembly.Module(fs.readFileSync('build/rattle.wasm')),
).exports;
function test(width, height, spp, angle, clock, mesh, flags) {
  const opts = { width, height, angle, clock, mesh, flags };
  const details = alpineScene(w, opts);
  function read() {
    return Buffer.from(
      new Uint8Array(w.memory.buffer, w.pixels(), 4 * width * height),
    );
  }
  w.prepare(0);
  assert.equal(
    spp === 289 && !mesh ? w.reference() : w.trace(0, width * height, 0, spp),
    1,
  );
  const a = read();
  w.prepare(1);
  let p = 0;
  for (const q of [1, 4, 12, 24, 48, 96, 160, 224, 289].filter(
    (x) => x <= spp,
  )) {
    const batch = Math.max(1, Math.floor(58000 / (width * (q - p))));
    for (let j = 0; j < height; j += batch)
      assert.equal(
        w.trace(j * width, Math.min(height, j + batch) * width, p, q),
        1,
      );
    p = q;
  }
  assert.equal(p, spp);
  const b = read();
  let diff = 0,
    max = 0;
  for (let i = 0; i < b.length; i += 4) {
    let d = 0;
    for (let j = 0; j < 4; j++) d = Math.max(d, Math.abs(a[i + j] - b[i + j]));
    if (d > 0) diff++;
    max = Math.max(max, d);
  }
  const sha = (buf) => crypto.createHash('sha256').update(buf).digest('hex');
  const result = {
    ...opts,
    spp,
    ...details,
    pixels: width * height,
    diff,
    max,
    baseline: sha(a),
    accelerated: sha(b),
  };
  if (spp === 289) {
    const expected = mesh
      ? 'a436eb7baa2fe34c68a80a30439445ee8521fdd6a24b3fc9a0784df1571d6c5c'
      : 'd864a8294359472e2ccba6bec50c0d0106a65cbf23e9e3b140d31965000c141c';
    assert.equal(result.baseline, expected, 'full-sequence reference changed');
  }
  console.log(JSON.stringify(result));
  if (diff) process.exitCode = 1;
}
for (const mesh of [false, true]) {
  test(16, 10, 289, 29, 0, mesh, true);
  test(160, 100, 4, -37, 2, mesh, false);
  test(224, 140, 1, 11, 1, mesh, true);
}
test(704, 440, 1, 29, 0, true, true);
test(448, 280, 1, -55, 1, true, false);
