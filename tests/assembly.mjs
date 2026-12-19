import { createHash } from 'node:crypto';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { runInNewContext } from 'node:vm';
const page = readFileSync('docs/assembly/index.html', 'utf8');
const part = (id) =>
  page
    .split('<script id="' + id + '"')[1]
    .split('</script>')[0]
    .split('>')[1];
const input = JSON.parse(part('data')),
  runs = JSON.parse(part('runs'));
assert.equal(runs.length, 2);
for (const [side, version] of ['0.2.0', '0.3.0-asm.1'].entries()) {
  for (const [key, name] of Object.entries({
    translated: 'rattle',
    zero: 'zerolang',
    rust: 'rust',
    alpine: 'alpine',
  })) {
    const pkg = name + '-wasm';
    const bytes = Buffer.from(input.binaries[side][key], 'base64');
    assert.deepEqual(bytes, readFileSync('docs/pkg/v' + version + '/' + pkg + '/' + pkg + '.wasm'));
    if (side) assert.deepEqual(bytes, readFileSync('docs/assembly/packages/' + pkg + '.wasm'));
    const sha = createHash('sha256').update(bytes).digest('hex');
    assert.equal(input.hashes[side][key].sha256, sha);
    for (const run of runs) assert.equal(run.hashes[side][key].sha256, sha);
  }
}
const median = (times) => {
  const a = [...times].sort((a, b) => a - b);
  return (a[5] + a[6]) / 2;
};
for (const run of runs) {
  assert.equal(run.rows.length, 43);
  for (const r of run.rows) {
    const [a, b] = r.times;
    assert.equal(a.length, 12);
    assert.equal(b.length, 12);
    assert.equal(r.before, median(a));
    assert.equal(r.after, median(b));
    assert.equal(r.wins, a.filter((t, i) => t > b[i]).length);
    assert.equal(r.speedup, r.before / r.after);
  }
}
let message;
const self = { postMessage: (x) => (message = x) };
runInNewContext(Buffer.from(part('worker'), 'base64').toString(), {
  self,
  atob,
  performance,
  navigator: { userAgent: 'CI' },
});
async function execute(params) {
  message = null;
  await self.onmessage({ data: { ...input, ...params } });
  assert.ok(message && !message.issue, message?.issue);
  return message;
}
let last;
for (const clock of [0, 2]) {
  const { frames } = await execute({ preview: true, clock });
  const [a, b] = frames.map((v) => Buffer.from(v));
  assert.equal(a.length, 448 * 280 * 4);
  assert.deepEqual(a, b);
  if (last) assert.ok(!last.equals(a), 'Changing the light must change the image');
  last = a;
}
const { result } = await execute({ rounds: 2, sizes: [4096] });
assert.equal(result.studioChecks, 12);
assert.equal(result.rows.length, 19);
console.log('Published Wasm bytes, 86 archived comparisons, both lighting presets and worker smoke passed.');
