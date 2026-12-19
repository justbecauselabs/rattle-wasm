// Write the actual path tracer's RGBA buffer as a PNG, without canvas or a GPU.
const { crc32, deflateSync } = require('node:zlib');
const { readFileSync, writeFileSync } = require('node:fs');
const { runInThisContext } = require('node:vm');
const assert = require('node:assert/strict');
const wasm = new WebAssembly.Instance(
  new WebAssembly.Module(readFileSync('build/rattle.wasm')),
).exports;
runInThisContext(readFileSync('web/scene.js', 'utf8'));
const width = 704,
  height = 440;
const samples = Number(process.argv[2] || 48);
const output = process.argv[3] || 'assets/ridge.png';
assert.ok(Number.isInteger(samples) && samples >= 1 && samples <= 289);
const scene = alpineScene(wasm, {
  width,
  height,
  mesh: true,
  angle: 29,
  clock: 0,
  flags: true,
});
assert.equal(wasm.prepare(1), 1);
assert.equal(wasm.trace(0, width * height, 0, samples), 1);
const pixels = Buffer.from(
  wasm.memory.buffer,
  wasm.pixels(),
  width * height * 4,
);
function int(x) {
  const p = Buffer.alloc(4);
  p.writeUInt32BE(x);
  return p;
}
function chunk(name, data) {
  const full = Buffer.concat([Buffer.from(name), data]);
  return Buffer.concat([int(data.length), full, int(crc32(full))]);
}
const scanlines = Buffer.alloc(height * (4 * width + 1));
for (let y = 0; y < height; y++)
  pixels.copy(
    scanlines,
    y * (4 * width + 1) + 1,
    y * 4 * width,
    (y + 1) * 4 * width,
  );
writeFileSync(
  output,
  Buffer.concat([
    Buffer.from('89504e470d0a1a0a', 'hex'),
    chunk(
      'IHDR',
      Buffer.concat([int(width), int(height), Buffer.from([8, 6, 0, 0, 0])]),
    ),
    chunk('IDAT', deflateSync(scanlines)),
    chunk('IEND', Buffer.alloc(0)),
  ]),
);
console.log({ width, height, samples, ...scene });
