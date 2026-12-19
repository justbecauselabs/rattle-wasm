// No speed thresholds in CI. Check fixed examples, boundaries and complete pictures.
const assert = require('node:assert/strict');
const { readFileSync } = require('node:fs');
const { createHash } = require('node:crypto');
const Bench = require('../examples/suite.js');
const studio = require('../examples/studio.js');
const binary = require('../examples/bench.cjs');

const html = readFileSync('docs/compare.html', 'utf8');
const data = JSON.parse(
  html.match(/<script id="data"[^>]*>([\s\S]*?)<\/script>/)[1],
);
assert.equal(
  data.worker,
  ['suite', 'studio', 'worker']
    .map((k) => readFileSync('examples/' + k + '.js', 'utf8'))
    .join('\n'),
);
for (const [key, value] of Object.entries(binary))
  assert.deepEqual(Buffer.from(data.encoded[key], 'base64'), value);
assert.ok(data.credits.includes('Anthropic PBC'));
assert.ok(html.includes(readFileSync('examples/client.js', 'utf8')));
assert.ok(html.includes(readFileSync('examples/style.css', 'utf8')));
assert.doesNotMatch(
  html,
  /__(DATA|STYLE|CLIENT)__|<script[^>]+src=|<link[^>]+stylesheet/i,
);
const receipt = JSON.parse(
  readFileSync('examples/results/zero-validation.json', 'utf8'),
);
assert.equal(receipt.ok, true);
assert.equal(
  receipt.facts.sha256,
  'sha256:' + createHash('sha256').update(binary.zero).digest('hex'),
);
assert.equal(receipt.facts.profile, 'zerolang-wasm32-browser-v1');
assert.equal(receipt.facts.allPaddedSizes, true);
assert.deepEqual(receipt.disagreements, []);

async function main() {
  const { modules } = await Bench.init(binary);
  let checked = 0;
  for (const n of [0, 1, 2, 17, 32, 288, 289, 290, 4096, 16383, 16384]) {
    for (const kind of Object.keys(Bench.kinds)) {
      for (const seed of [1, 0x75aa3491, 0xffffffff]) {
        const { reference, variants, source } = Bench.cases(
          modules,
          kind,
          n,
          seed,
        );
        checked += reference.length * variants.length;
        // Run once more to catch stale inputs, overwritten patterns and shared output bugs.
        for (const v of variants) {
          v.run();
          Bench.check(kind + ' replay', v.result, reference);
        }
        assert.deepEqual(source, Bench.fixture(kind, n, seed));
      }
    }
  }
  assert.throws(() => Bench.fixture('unit', -1), RangeError);
  assert.throws(() => Bench.fixture('unit', 16385), RangeError);
  assert.throws(() => Bench.check('sign', [-0], [0]));
  assert.throws(() => Bench.check('finite', [NaN], [NaN]));
  for (const id of ['js', ...Object.keys(modules)]) {
    const one = (kind, a) => {
      const [T, , U, width] = Bench.kinds[kind];
      const out = new U(width);
      Bench.bind(modules, kind, 1, id)(new T(a), out);
      return Array.from(out);
    };
    assert.deepEqual(one('unit', [3, 4, 0]), [0.6, 0.8, 0]);
    assert.deepEqual(one('mirror', [1, -2, 3, 0, 1, 0]), [1, 2, 3]);
    assert.deepEqual(one('develop', [0, 1 / 32, 1e8]), [0, 128, 255]);
    const wrap = Array.from(
      { length: 16 },
      (_, i) => ((288 - 17 * i) * 227 - 1) & 65535,
    );
    for (const kind of ['samples', 'cached'])
      assert.deepEqual(one(kind, [288, ...Array(16).fill(65535)]), wrap);
  }
  const timing = (m, wins = 14) => ({
    medianUs: m,
    us: Array.from({ length: 14 }, (_, i) => (i < wins ? m : 110)),
  });
  const trial = {
    js: timing(100),
    translatedCopy: timing(95),
    rustCopy: timing(91, 9),
    zeroCopy: timing(140),
  };
  assert.equal(Bench.select(trial), 'js');
  assert.equal(
    Bench.select({ ...trial, zeroCopy: timing(90, 10) }),
    'zeroCopy',
  );
  assert.equal(
    Bench.select({
      ...trial,
      translatedCopy: timing(70),
      rustCopy: timing(65),
    }),
    'rustCopy',
  );
  for (const light of [0, 1]) {
    const reference = studio(Bench, {}, {}, 4096, light);
    assert.equal(reference.length, 640 * 320 * 4);
    for (const name of Object.keys(modules)) {
      const choice = Object.fromEntries(
        ['cached', 'mirror', 'develop', 'unit'].map((k) => [k, name + 'Copy']),
      );
      Bench.check(
        name + ' image',
        studio(Bench, modules, choice, light ? 16384 : 32, light),
        reference,
      );
    }
  }
  for (const w of Object.values(modules)) {
    for (const k of Object.keys(Bench.kinds)) {
      assert.throws(() => w[k](16385), WebAssembly.RuntimeError);
      assert.throws(() => w[k](-1), WebAssembly.RuntimeError);
    }
  }
  console.log(
    'Matched',
    checked,
    'output values per pass, deterministic replay, and 6 × 204,800 pixels.',
  );
}
main().catch((e) => {
  console.error(e);
  process.exitCode = 1;
});
