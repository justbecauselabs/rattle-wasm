import { readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
const read = (f) => readFileSync(f, 'utf8');
const hashes = [];
const binaries = ['build/base/', 'build/'].map((dir) => {
  const group = {},
    ids = {};
  for (const name of ['translated', 'rust', 'zero', 'alpine']) {
    const bytes = readFileSync(dir + name + '.wasm');
    group[name] = bytes.toString('base64');
    ids[name] = { sha256: createHash('sha256').update(bytes).digest('hex'), bytes: bytes.length };
  }
  hashes.push(ids);
  return group;
});
// Apply each package’s own input validation, input copy and output allocation.
// Replace only the network loader and the ES module boundary for this worker.
const wrapper = (name, file) =>
  [
    'const ' + name + '=(()=>{',
    "const backend='rattle-wasm';",
    'async function load(bytes){return (await WebAssembly.instantiate(bytes)).instance.exports;}',
    read(file).replace(/^export /gm, ''),
    'return create;})();',
  ].join('\n');
const worker = ['suite.js', 'studio.js', 'scene.js']
  .map((x) => read('build/base/' + x))
  .concat(
    wrapper('createMath', 'build/base/math.mjs'),
    wrapper('createTunedMath', 'build/math.mjs'),
    read('worker.js'),
  )
  .join('\n');
const runs = ['chrome', 'safari'].map((k) => JSON.parse(read('evidence/' + k + '.json')));
for (const run of runs)
  for (let i = 0; i < 2; i++)
    for (const [name, value] of Object.entries(hashes[i])) {
      if (run.hashes[i][name].sha256 !== value.sha256)
        throw Error('Benchmark binary drift: ' + name + ' · check the pinned toolchain');
    }
const page = read('index.html')
  .replace('__STYLE__', () => read('style.css'))
  .replace('__CLIENT__', () => read('client.js'))
  .replace('__RUNS__', () => JSON.stringify(runs).replaceAll('<', '\\u003c'))
  .replace('__WORKER__', Buffer.from(worker).toString('base64'))
  .replace('__INPUT__', JSON.stringify({ binaries, hashes }));
const notices = read('build/base/notices.txt').replaceAll('&', '&amp;').replaceAll('<', '&lt;');
writeFileSync(
  '../docs/assembly/index.html',
  page.replace('__NOTICES__', () => notices),
);
