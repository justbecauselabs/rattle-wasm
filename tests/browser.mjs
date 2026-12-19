import { createRequire } from 'node:module';
import { pathToFileURL } from 'node:url';
import { readFile, writeFile, mkdir } from 'node:fs/promises';
import { existsSync } from 'node:fs';
import { resolve } from 'node:path';
import { spawn } from 'node:child_process';
import { createServer } from 'node:http';
import { setTimeout as sleep } from 'node:timers/promises';
import assert from 'node:assert/strict';
import { cpus, loadavg } from 'node:os';
const { chromium } = createRequire(
  resolve(process.env.PLAYWRIGHT_ROOT || '.', 'package.json'),
)('playwright-core');
const demo = resolve('docs/index.html');
assert.ok(existsSync(demo), 'Run ./build.sh from the repository root first');
await mkdir('build/browser', { recursive: true });
const getFile = () => readFile(demo);
const save = (name, a) =>
  writeFile('build/browser/' + name + '.json', JSON.stringify(a, null, 2));
const file = pathToFileURL(demo).toString();
const stamp = () => new Date().toISOString();
const state = () => ({
  error: window.labError || '',
  comparison: window.comparison,
  frame: window.lastFrame,
  ready: document.querySelector('#ready').textContent,
  overflow: document.documentElement.scrollWidth > innerWidth + 1,
});
const record = (label, x) => {
  console.log(
    label,
    x.mesh,
    x.spp,
    x.changed,
    (x.ratio || 0).toFixed(2),
    Math.round(x.baselineMs),
    Math.round(x.acceleratedMs),
  );
  assert.equal(x.changed, 0);
  assert.equal(x.records.length, 3);
};
const launch = async (mobile) => {
  const name = mobile ? 'touch' : 'chrome',
    errors = [];
  const browser = await chromium.launch({
    channel: 'chrome',
    headless: true,
    timeout: 18000,
  });
  try {
    const ctx = await browser.newContext(
      mobile
        ? {
            viewport: { width: 390, height: 844 },
            hasTouch: true,
            isMobile: true,
            deviceScaleFactor: 2,
          }
        : { viewport: { width: 1376, height: 900 }, deviceScaleFactor: 1 },
    );
    const page = await ctx.newPage();
    const out = {
      name,
      browser: browser.version(),
      start: stamp(),
      host: cpus()[0].model,
      load: loadavg(),
    };
    page.on('pageerror', (e) => errors.push(e.message));
    page.on('request', (r) => {
      if (/^https?:/.test(r.url())) errors.push('external request');
    });
    await page.goto(file);
    const click = (selector) =>
      mobile ? page.tap(selector) : page.click(selector);
    async function ready() {
      await page.waitForFunction(
        () =>
          window.labError ||
          document.querySelector('#ready').textContent === 'Rendered',
        null,
        { timeout: 75000 },
      );
      const s = await page.evaluate(state);
      assert.ok(!s.error, s.error);
      assert.equal(s.overflow, false);
      assert.ok(s.frame.done);
      return s.frame;
    }
    await click('#quality button[data-val="4"]');
    out.initial = await ready();
    assert.ok(
      await page
        .locator('header')
        .evaluate((h) => h.getBoundingClientRect().height < 90),
    );
    await page.waitForTimeout(250);
    await page.screenshot({
      path: 'build/browser/' + name + '.png',
      fullPage: true,
    });
    assert.equal(out.initial.mesh, true);
    await click('#sun button[data-val="2"]');
    await click('#flags');
    await page.locator('#angle').evaluate((el) => {
      el.value = '-24';
      el.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await page.waitForTimeout(550);
    out.changed = await ready();
    assert.equal(out.changed.angle, -24);
    assert.equal(out.changed.flags, false);
    assert.equal(out.changed.clock, 2);
    await click('#reset');
    await click('#quality button[data-val="4"]');
    out.reset = await ready();
    assert.equal(out.reset.angle, 29);
    assert.ok(out.reset.flags);
    for (const variant of mobile ? [1] : [0, 1]) {
      await click('#surface button[data-val="' + variant + '"]');
      const a = await ready();
      assert.equal(a.mesh, !!variant);
      await click('#test');
      await page.waitForFunction(
        () => window.comparison || window.labError,
        null,
        { timeout: 125000 },
      );
      const result = await page.evaluate(state);
      assert.equal(result.error, '');
      assert.equal(result.overflow, false);
      await page.waitForTimeout(250);
      out['test' + variant] = result.comparison;
      record(name, result.comparison);
      await page.screenshot({
        path: 'build/browser/' + name + '-' + variant + '.png',
        fullPage: true,
      });
    }
    if (!mobile) {
      await click('#quality button[data-val="289"]');
      await page.waitForFunction(
        () => window.lastFrame?.passes === 289 && window.lastFrame.n >= 1,
        null,
        { timeout: 30000 },
      );
      await click('#reset');
      await click('#quality button[data-val="4"]');
      out.afterCancel = await ready();
    }
    out.end = stamp();
    out.errors = errors;
    out.loadEnd = loadavg();
    await save(name, out);
    assert.deepEqual(errors, []);
  } finally {
    await browser.close();
  }
};
async function safari() {
  const content = await getFile();
  const host = createServer((req, res) => {
    if (req.url !== '/') {
      res.writeHead(204);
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
  const port = 42000 + Math.floor(Math.random() * 2300);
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
      signal: AbortSignal.timeout(22000),
    });
    const { value } = await resp.json();
    assert.ok(resp.ok, value?.message);
    return value;
  };
  try {
    await sleep(700);
    const session = await call('/session', {
      capabilities: {
        alwaysMatch: { browserName: 'safari', pageLoadStrategy: 'eager' },
      },
    });
    id = session.sessionId;
    const out = {
      browser: session.capabilities.browserVersion,
      start: stamp(),
      load: loadavg(),
    };
    const run = (script) =>
      call('/session/' + id + '/execute/sync', { script, args: [] });
    const button = (selector) =>
      run('document.querySelector(' + JSON.stringify(selector) + ').click()');
    const inspect = () => run('return (' + state.toString() + ')()');
    const waitFor = async (test) => {
      for (let i = 0; i < 230; i++) {
        const x = await inspect();
        if (x.error) throw Error(x.error);
        if (test(x)) return x;
        await sleep(450);
      }
      throw Error('Safari wait timed out');
    };
    await call('/session/' + id + '/window/rect', { width: 1230, height: 870 });
    await call('/session/' + id + '/url', { url: address });
    await button('#quality button[data-val="4"]');
    out.first = await waitFor((v) => v.ready === 'Rendered');
    assert.ok(!out.first.overflow);
    await button('#test');
    const answer = await waitFor((v) => v.comparison);
    record('safari', answer.comparison);
    out.test1 = answer.comparison;
    await writeFile(
      'build/browser/safari.png',
      Buffer.from(await call('/session/' + id + '/screenshot'), 'base64'),
    );
    await button('#surface button[data-val="0"]');
    await button('#sun button[data-val="1"]');
    out.solids = await waitFor((v) => v.ready === 'Rendered');
    assert.equal(out.solids.frame.mesh, false);
    await button('#test');
    out.test0 = (await waitFor((v) => v.comparison)).comparison;
    record('safari', out.test0);
    out.end = stamp();
    out.loadEnd = loadavg();
    await save('safari', out);
  } finally {
    if (id) await call('/session/' + id, undefined, 'DELETE').catch(() => {});
    driver.kill();
    host.close();
    host.closeAllConnections();
  }
}
const selection =
  process.argv.length > 2 ? process.argv.slice(2) : ['chrome', 'touch'];
for (const arg of selection) {
  assert.ok(['chrome', 'touch', 'safari'].includes(arg));
  if (arg === 'safari') await safari();
  else await launch(arg === 'touch');
}
