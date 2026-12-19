// Optional local checks. Each browser runs alone, using the actual offline bundle.
import { createRequire } from 'node:module';
import { createServer } from 'node:http';
import { spawn } from 'node:child_process';
import { mkdir, readFile, writeFile } from 'node:fs/promises';
import { setTimeout as sleep } from 'node:timers/promises';
import { cpus, loadavg } from 'node:os';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
import assert from 'node:assert/strict';

const html = resolve('docs/compare.html'),
  dest = 'build/browser';
await mkdir(dest, { recursive: true });
const sizes = (process.env.SIZES || '4096,32').split(',').map(Number);
const status = () => ({
  error: window.labError,
  done: !!window.comparison,
  overflow: document.documentElement.scrollWidth > innerWidth + 1,
  ready: !document.getElementById('sun').disabled,
  cells: document.querySelectorAll('td.low').length,
  complete: document.getElementById('status').textContent,
});
async function exercise(name, browser, run, click, screen) {
  const inspect = () => run('return (' + status.toString() + ')()');
  async function wait(test) {
    for (let i = 0; i < 300; i++) {
      const x = await inspect();
      if (x.error) throw Error(x.error);
      if (test(x)) {
        assert.equal(x.overflow, false);
        return x;
      }
      await sleep(250);
    }
    throw Error(JSON.stringify(await inspect()));
  }
  await wait((x) => x.ready);
  await screen(dest + '/' + name + '-ready.png');
  for (const n of sizes) {
    assert.ok([32, 4096, 16384].includes(n));
    await run(
      "const el=document.getElementById('size'); el.value='" +
        n +
        "';el.dispatchEvent(new Event('change'));",
    );
    await wait((x) => x.ready);
    const host = {
      browser,
      model: cpus()[0].model,
      start: new Date().toISOString(),
      load: loadavg(),
    };
    await click('#start');
    const s = await wait((x) => x.done);
    assert.ok(s.cells >= 5);
    assert.match(s.complete, /All values and pixels matched/);
    const report = await run('return window.comparison');
    assert.equal(report.records, n);
    assert.equal(report.picture.matchedPixelsPerPath, 204800);
    assert.equal(Object.keys(report.results).length, 5);
    for (const row of Object.values(report.results)) {
      assert.equal(Object.keys(row.timings).length, 7);
      for (const t of Object.values(row.timings)) {
        assert.equal(t.us.length, 14);
        assert.ok(t.us.every((x) => Number.isFinite(x) && x > 0));
      }
    }
    host.loadEnd = loadavg();
    await writeFile(
      dest + '/' + name + '-' + n + '.json',
      JSON.stringify({ host, report }, null, 2) + '\n',
    );
    console.log(
      name,
      n,
      host.browser,
      report.picture.selected,
      host.load[0],
      host.loadEnd[0],
    );
    await click('#copy');
    await screen(dest + '/' + name + '-' + n + '.png');
    await click('#resident');
    assert.equal(
      await run(
        "return document.getElementById('resident').getAttribute('aria-pressed')",
      ),
      'true',
    );
    await click('#sun');
    await wait((x) => x.ready);
  }
}
async function chrome(touch) {
  const { chromium } = createRequire(
    resolve(process.env.PLAYWRIGHT_ROOT || '.', 'package.json'),
  )('playwright-core');
  const b = await chromium.launch({ headless: true, channel: 'chrome' });
  try {
    const p = await b.newPage(
      touch
        ? {
            viewport: { width: 390, height: 844 },
            hasTouch: true,
            isMobile: true,
          }
        : { viewport: { width: 1280, height: 1050 } },
    );
    const errors = [];
    p.on('pageerror', (e) => errors.push(e.message));
    p.on('request', (r) => {
      if (/^https?:/.test(r.url())) errors.push('External request');
    });
    await p.goto(pathToFileURL(html).href);
    await exercise(
      touch ? 'touch' : 'chrome',
      b.version(),
      (code) => p.evaluate('(function(){' + code + '})()'),
      (sel) => (touch ? p.tap(sel) : p.click(sel)),
      (path) => p.screenshot({ path, fullPage: true }),
    );
    const [download] = await Promise.all([
      p.waitForEvent('download'),
      p.click('#save'),
    ]);
    const saved = JSON.parse(await readFile(await download.path(), 'utf8'));
    assert.equal(saved.records, sizes.at(-1));
    assert.deepEqual(errors, []);
  } finally {
    await b.close();
  }
}
async function safari() {
  const content = await readFile(html);
  const host = createServer((req, res) => {
    if (req.url !== '/') {
      res.writeHead(404);
      return res.end();
    }
    res.writeHead(200, {
      'Content-Type': 'text/html;charset=utf-8',
      'Cache-Control': 'no-store',
    });
    res.end(content);
  });
  await new Promise((r) => host.listen(0, '127.0.0.1', r));
  const address = 'http://127.0.0.1:' + host.address().port + '/';
  const port = 43000 + Math.floor(Math.random() * 1700);
  const driver = spawn('/usr/bin/safaridriver', ['-p', String(port)], {
    stdio: 'ignore',
  });
  let id;
  const call = async (
    path,
    body,
    method = body === undefined ? 'GET' : 'POST',
  ) => {
    const resp = await fetch('http://127.0.0.1:' + port + path, {
      method,
      body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(20000),
    });
    const { value } = await resp.json();
    assert.ok(resp.ok, value?.message);
    return value;
  };
  try {
    await sleep(750);
    const s = await call('/session', {
      capabilities: {
        alwaysMatch: { browserName: 'safari', pageLoadStrategy: 'eager' },
      },
    });
    id = s.sessionId;
    const run = (script) =>
      call('/session/' + id + '/execute/sync', { script, args: [] });
    await call('/session/' + id + '/window/rect', {
      width: 1280,
      height: 1020,
    });
    await call('/session/' + id + '/url', { url: address });
    await exercise(
      'safari',
      s.capabilities.browserVersion,
      run,
      (sel) =>
        run('document.querySelector(' + JSON.stringify(sel) + ').click()'),
      async (path) =>
        writeFile(
          path,
          Buffer.from(await call('/session/' + id + '/screenshot'), 'base64'),
        ),
    );
  } finally {
    if (id) await call('/session/' + id, undefined, 'DELETE').catch(() => {});
    driver.kill();
    host.close();
    host.closeAllConnections();
  }
}
for (const name of process.argv.length > 2
  ? process.argv.slice(2)
  : ['chrome', 'touch']) {
  assert.ok(['chrome', 'touch', 'safari'].includes(name));
  if (name === 'safari') await safari();
  else await chrome(name === 'touch');
}
