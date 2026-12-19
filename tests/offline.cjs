// The published file must contain exactly the worker and module we just built.
const { readFileSync } = require('node:fs');
const assert = require('node:assert/strict');
const html = readFileSync('docs/index.html', 'utf8');
const embedded = JSON.parse(
  html.match(/<script id="data"[^>]*>([\s\S]*?)<\/script>/)[1],
);
assert.deepEqual(
  Buffer.from(embedded.binary, 'base64'),
  readFileSync('build/rattle.wasm'),
);
assert.equal(
  embedded.worker,
  readFileSync('web/scene.js', 'utf8') +
    '\n' +
    readFileSync('web/worker.js', 'utf8'),
);
assert.ok(html.includes(readFileSync('web/app.js', 'utf8')));
assert.ok(html.includes(readFileSync('web/style.css', 'utf8')));
assert.ok(embedded.credits.includes('Anthropic PBC'));
assert.ok(embedded.poster.startsWith('data:image/png;base64,'));
assert.doesNotMatch(
  html,
  /__(STYLE|DATA|CLIENT)__|<script[^>]+src=|<link[^>]+stylesheet/i,
);
console.log('Verified standalone page contents');
