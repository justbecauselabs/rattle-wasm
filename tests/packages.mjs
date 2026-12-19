import assert from 'node:assert/strict';
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import { createRequire } from 'node:module';
const require = createRequire(import.meta.url),
  Bench = require('../examples/suite.js');
const dir = resolve(process.env.RELEASE_DIR || 'build/release');
const tag = process.env.PACKAGE_VERSION || '0.2.0',
  temp = await mkdtemp(join(tmpdir(), 'graphics-ports-'));
const names = ['rattle-wasm', 'rust-wasm', 'zerolang-wasm', 'alpine-wasm'];
try {
  const sums = await readFile(join(dir, 'SHA256SUMS'), 'utf8');
  for (const row of sums.trim().split('\n')) {
    const [hash, name] = row.split('  ');
    assert.match(name, /^[A-Za-z0-9._-]+$/);
    assert.equal(
      createHash('sha256')
        .update(await readFile(join(dir, name)))
        .digest('hex'),
      hash,
    );
  }
  await writeFile(
    join(temp, 'package.json'),
    '{"type":"module","private":true}',
  );
  execFileSync(
    'npm',
    [
      'install',
      '--ignore-scripts',
      '--offline',
      '--no-audit',
      '--no-fund',
      '--no-package-lock',
      ...names.map((n) => join(dir, n + '-' + tag + '.tgz')),
    ],
    { cwd: temp, stdio: 'pipe', timeout: 60000 },
  );
  for (const name of names) {
    const path = join(temp, 'node_modules', '@justbecauselabs', name);
    const js = await readFile(join(path, 'index.js'));
    const bytes = await readFile(join(dir, name + '.wasm'));
    const folder = join('docs/pkg', 'v' + tag, name);
    assert.deepEqual(js, await readFile(join(folder, 'index.js')));
    assert.deepEqual(bytes, await readFile(join(folder, name + '.wasm')));
    assert.deepEqual(bytes, await readFile(join(path, name + '.wasm')));
    for (const f of ['README.md', 'NOTICE', 'LICENSE', 'index.d.ts'])
      assert.ok((await readFile(join(path, f))).length);
    const file = join(temp, name + '.mjs');
    await writeFile(file, "export * from '@justbecauselabs/" + name + "';");
    const { create, backend } = await import(pathToFileURL(file));
    assert.equal(backend, name);
    const m = await create(),
      copy = await create(bytes);
    if (name === 'alpine-wasm') {
      const a = m.render({ width: 40, height: 25, samples: 2, clock: 2 });
      assert.equal(a.data.length, 4000);
      assert.deepEqual(
        copy.render({ width: 40, height: 25, samples: 2, clock: 2 }),
        a,
      );
      assert.notDeepEqual(
        m.render({ width: 40, height: 25, samples: 2, clock: 1 }).data,
        a.data,
      );
      for (const opts of [
        { samples: 0 },
        { width: 1281 },
        { height: -1 },
        { angle: NaN },
        { clock: 5 },
      ])
        assert.throws(() => m.render(opts), RangeError);
    } else {
      for (const [kind, [, , Type, width]] of Object.entries(Bench.kinds)) {
        for (const n of [0, 1, 289, 4096, 16384]) {
          const source = Bench.fixture(kind, n),
            expected = new Type(n * width);
          Bench.js[kind === 'cached' ? 'samples' : kind](source, expected);
          const result = m.process(kind, source);
          assert.deepEqual(result, expected);
          const job = copy.batch(kind, n);
          job.input.set(source);
          assert.deepEqual(job.run(), expected);
          m.batch(kind, n).output.fill(0);
          assert.deepEqual(result, expected);
        }
      }
      assert.throws(() => m.batch('unit', 16385), RangeError);
      assert.throws(() => m.process('unit', new Float64Array(3)), RangeError);
      assert.throws(
        () => m.process('develop', new Float64Array([NaN, 1, 2])),
        RangeError,
      );
      assert.throws(() => m.process('mirror', new Float64Array(4)), TypeError);
      assert.throws(
        () => m.process('cached', new Uint16Array(17).fill(289)),
        RangeError,
      );
      assert.throws(() => m.batch('constructor', 0), RangeError);
    }
    console.log(name, 'installed and tested', bytes.length, 'bytes');
  }
} finally {
  await rm(temp, { recursive: true, force: true });
}
