import { spawn, execFileSync } from 'node:child_process';
import { createRequire } from 'node:module';
import { readFileSync, writeFileSync } from 'node:fs';
import { resolve } from 'node:path';
import { createServer } from 'node:http';
import { cpus, loadavg, platform } from 'node:os';
import { setTimeout as sleep } from 'node:timers/promises';
const host = createServer((req, res) => {
  if (req.url !== '/') {
    res.writeHead(404);
    return res.end();
  }
  res.writeHead(200, { 'Content-Type': 'text/html;charset=utf-8', 'Cache-Control': 'no-store' });
  res.end(readFileSync('../docs/assembly/index.html'));
});
await new Promise((r) => host.listen(0, '127.0.0.1', r));
const url = 'http://127.0.0.1:' + host.address().port + '/#run';
const capture = () => ({
  time: new Date().toISOString(),
  load: loadavg(),
  cpu: cpus()[0].model,
  cores: cpus().length,
  os:
    platform() === 'darwin'
      ? execFileSync('sw_vers', ['-productVersion'], { encoding: 'utf8' }).trim()
      : platform(),
});
async function wait(read) {
  for (let i = 0; i < 300; i++) {
    await sleep(650);
    const result = await read();
    if (typeof result === 'string') throw Error(result);
    if (result) return result;
  }
  throw Error('Incomplete run');
}
async function chrome() {
  const require = createRequire(resolve(process.env.PLAYWRIGHT_ROOT || '.', 'package.json'));
  const browser = await require('playwright-core').chromium.launch({ channel: 'chrome', headless: true });
  try {
    const page = await browser.newPage();
    page.on('pageerror', (e) => console.error(String(e).slice(0, 400)));
    await page.goto(url);
    const result = await wait(() => page.evaluate(() => window.result || window.issue || null));
    return { ...result, version: browser.version(), mode: 'Chrome headless' };
  } finally {
    await browser.close();
  }
}
async function safari() {
  const port = 43000 + Math.floor(Math.random() * 1700);
  const driver = spawn('/usr/bin/safaridriver', ['-p', String(port)], { stdio: 'ignore' });
  let id;
  async function request(path, body, method = body === undefined ? 'GET' : 'POST') {
    const resp = await fetch('http://127.0.0.1:' + port + path, {
      method,
      body: JSON.stringify(body),
      headers: { 'Content-Type': 'application/json' },
      signal: AbortSignal.timeout(20000),
    });
    const { value } = await resp.json();
    if (!resp.ok) throw Error(value?.message || String(resp.status));
    return value;
  }
  try {
    await sleep(850);
    if (driver.exitCode !== null) throw Error('Safari driver failed to start');
    const session = await request('/session', {
      capabilities: { alwaysMatch: { browserName: 'safari', pageLoadStrategy: 'eager' } },
    });
    id = session.sessionId;
    const path = '/session/' + id;
    await request(path + '/url', { url });
    const result = await wait(() =>
      request(path + '/execute/sync', { script: 'return window.result||window.issue||null', args: [] }),
    );
    return { ...result, version: session.capabilities.browserVersion, mode: 'native Safari WebDriver' };
  } finally {
    if (id) await request('/session/' + id, undefined, 'DELETE').catch(() => {});
    driver.kill();
  }
}
try {
  for (const name of process.argv.slice(2)) {
    if (!['chrome', 'safari'].includes(name)) throw Error('Use chrome or safari');
    const start = capture();
    console.log('Running', name, start);
    const data = await (name === 'chrome' ? chrome() : safari());
    const report = { start, ...data, end: capture() };
    writeFileSync('build/' + name + '.json', JSON.stringify(report, null, 2) + '\n');
    console.log(name, report.version, report.elapsedMs, report.end);
  }
} finally {
  host.close();
}
