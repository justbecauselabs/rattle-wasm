// Optional interaction and visual parity test, served only on loopback.
import assert from 'node:assert/strict';
import { createServer } from 'node:http';
import { createRequire } from 'node:module';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { spawn } from 'node:child_process';
import { setTimeout as sleep } from 'node:timers/promises';
import { resolve } from 'node:path';
const folder = 'build/browser';
await mkdir(folder, { recursive: true });
const host = createServer(async (req, res) => {
  try {
    const path = new URL(req.url, 'http://localhost').pathname;
    if (!/^\/(play|pkg)\/[a-zA-Z0-9.\-_/]*$/.test(path) || path.includes('..'))
      throw Error('Invalid path');
    const name = path.endsWith('/') ? path + 'index.html' : path;
    const bytes = await readFile('docs' + name);
    const types = {
      js: 'text/javascript',
      wasm: 'application/wasm',
      css: 'text/css',
      html: 'text/html',
    };
    res.writeHead(200, { 'Content-Type': types[name.split('.').pop()] });
    res.end(bytes);
  } catch {
    res.writeHead(404);
    res.end();
  }
});
await new Promise((r) => host.listen(0, '127.0.0.1', r));
const url =
  process.env.LIVE || 'http://127.0.0.1:' + host.address().port + '/play/';
const engines = ['rattle-wasm', 'rust-wasm', 'zerolang-wasm'];
const test = async (name, run, click, capture) => {
  async function ready() {
    for (let i = 0; i < 300; i++) {
      const [ok, fit, message] = await run(
        "return [document.querySelector('#view').dataset.ready,document.documentElement.scrollWidth<=innerWidth+1,document.getElementById('state').textContent]",
      );
      if (message.includes('Could not')) throw Error(message);
      if (ok === 'yes') {
        assert.ok(fit);
        await sleep(115);
        return;
      }
      await sleep(100);
    }
    throw Error('Timed out');
  }
  await ready();
  for (const scene of ['globe', 'marbles']) {
    if (scene === 'marbles') {
      await click('#marbles');
      await sleep(120);
    }
    await ready();
    await capture(scene);
    await click('#action');
    await click('#options button:last-child');
    await ready();
    await click('#pause');
    await sleep(120);
    assert.equal(
      await run("return document.querySelector('#pause').title"),
      'Play animation',
    );
    await click('#reset');
    await ready();
    if (
      await run(
        "return document.querySelector('#pause').title==='Pause animation'",
      )
    )
      await click('#pause');
    let original;
    for (const engine of engines) {
      await run(
        "const el=document.getElementById('backend');el.value='" +
          engine +
          "';el.dispatchEvent(new Event('change'));",
      );
      await ready();
      // Each backend restarts the same paused scene. Compare actual rendered RGBA.
      const digest = await run(
        "const c=document.getElementById('view'),b=c.getContext('2d').getImageData(0,0,c.width,c.height).data;let h=2166136261;for(const v of b)h=Math.imul(h^v,16777619);return h>>>0;",
      );
      original ??= digest;
      assert.equal(digest, original);
      console.log(name, scene, engine, digest);
    }
  }
};
async function chrome(touch) {
  const { chromium } = createRequire(
    resolve(process.env.PLAYWRIGHT_ROOT || '.', 'package.json'),
  )('playwright-core');
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const p = await b.newPage(
      touch
        ? {
            viewport: { width: 390, height: 844 },
            isMobile: true,
            hasTouch: true,
          }
        : { viewport: { width: 1320, height: 910 } },
    );
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    const name = touch ? 'touch' : 'chrome';
    await p.goto(url);
    await test(
      name,
      (s) => p.evaluate('(function(){' + s + '})()'),
      (s) => (touch ? p.tap(s) : p.click(s)),
      async (id) => {
        await p.screenshot({
          path: folder + '/' + name + '-play-' + id + '.png',
          fullPage: true,
        });
        if (!touch) {
          const data = await p.evaluate(() =>
            document.querySelector('canvas').toDataURL('image/webp', 0.9),
          );
          await writeFile(
            folder + '/' + id + '.webp',
            Buffer.from(data.split(',')[1], 'base64'),
          );
        }
      },
    );
    const [save] = await Promise.all([
      p.waitForEvent('download'),
      p.click('#save'),
    ]);
    assert.equal(save.suggestedFilename(), 'mirror-marbles.png');
    assert.ok((await readFile(await save.path())).length > 10000);
    assert.deepEqual(errors, []);
  } finally {
    await b.close();
  }
}
async function safari() {
  const port = 44100 + Math.floor(Math.random() * 3200);
  const driver = spawn('/usr/bin/safaridriver', ['-p', String(port)], {
    stdio: 'ignore',
  });
  const call = async (
    path,
    body,
    method = body === undefined ? 'GET' : 'POST',
  ) => {
    const r = await fetch('http://127.0.0.1:' + port + path, {
      method,
      body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(24000),
    });
    const { value } = await r.json();
    assert.ok(r.ok, value?.message);
    return value;
  };
  let id;
  try {
    await sleep(800);
    const session = await call('/session', {
      capabilities: { alwaysMatch: { browserName: 'safari' } },
    });
    id = session.sessionId;
    const run = (script) =>
      call('/session/' + id + '/execute/sync', { script, args: [] });
    await call('/session/' + id + '/url', { url });
    await test(
      'safari',
      run,
      (s) => run('document.querySelector(' + JSON.stringify(s) + ').click()'),
      async (scene) => {
        await writeFile(
          folder + '/safari-play-' + scene + '.png',
          Buffer.from(await call('/session/' + id + '/screenshot'), 'base64'),
        );
      },
    );
  } finally {
    if (id) await call('/session/' + id, undefined, 'DELETE').catch(() => {});
    driver.kill();
  }
}
try {
  for (const mode of process.argv.length > 2
    ? process.argv.slice(2)
    : ['chrome', 'touch']) {
    assert.ok(['chrome', 'touch', 'safari'].includes(mode));
    if (mode === 'safari') await safari();
    else await chrome(mode === 'touch');
  }
} finally {
  host.close();
  host.closeAllConnections();
}
