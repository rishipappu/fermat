/* Checks that an installed older Fermat updates itself to the build in dist/. Build and install the older one with
   test/old-version.js first. "quit" closes Fermat and expects the new version the next time it is opened. "restart"
   presses the button in Settings and expects the new version to open by itself.
   node test/update.js <path to the program> <quit or restart> */
const assert = require('node:assert/strict');
const { execFileSync } = require('node:child_process');
const fs = require('node:fs');
const http = require('node:http');
const path = require('node:path');
const { setTimeout: sleep } = require('node:timers/promises');
const { _electron } = require('playwright-core');
const { enter, tempDir } = require('./helpers');

const { version } = require('../package.json');
const DIST = path.join(__dirname, '..', 'dist');
const [program, how] = process.argv.slice(2);
const windows = process.platform === 'win32';

function serve() {
  const server = http.createServer((req, res) => {
    const file = path.join(DIST, path.basename(new URL(req.url, 'http://localhost').pathname));
    if (!fs.existsSync(file)) return res.writeHead(404).end();
    res.writeHead(200, { 'content-length': fs.statSync(file).size });
    fs.createReadStream(file).pipe(res);
  });
  return new Promise((ok) => server.listen(8123, '127.0.0.1', () => ok(server)));
}

async function open(data, { first = false } = {}) {
  const args = [`--user-data-dir=${data}`, ...(process.getuid?.() === 0 ? ['--no-sandbox'] : [])];
  const app = await _electron.launch({ executablePath: program, args, timeout: 60000 });
  app.process().stdout.on('data', (d) => process.stdout.write(d));
  app.process().stderr.on('data', (d) => process.stderr.write(d));
  const page = await app.firstWindow();
  page.setDefaultTimeout(180000);
  /* versions before 0.6.0 open the Reader at once */
  await page.waitForSelector('#toreader, #lib');
  if (await page.locator('#toreader').count()) await enter(page, 'reader');
  await page.waitForSelector('text=Your textbooks will');
  if (first) {
    await page.click('#heg');
    await page.waitForSelector('#hello', { state: 'hidden' });
  }
  await page.click('#lt .set');
  await page.click('[data-part=about]');
  await page.waitForSelector('#settings[open]');
  return { app, page, now: await app.evaluate(({ app }) => app.getVersion()) };
}

/* the process ids of every Fermat that is running */
function running() {
  try {
    if (windows) {
      const list = execFileSync('tasklist', ['/fi', 'imagename eq Fermat.exe', '/fo', 'csv', '/nh'], { encoding: 'utf8' });
      return [...list.matchAll(/^"Fermat\.exe","(\d+)"/gm)].map((m) => +m[1]);
    }
    const name = process.platform === 'darwin' ? 'Fermat' : 'fermat';
    return execFileSync('pgrep', ['-x', name], { encoding: 'utf8' }).trim().split('\n').map(Number);
  } catch {
    return [];
  }
}
async function until(what, check, seconds = 120) {
  for (let i = 0; i < seconds * 2; i++) {
    if (await check()) return console.log(`ok - ${what}`);
    await sleep(500);
  }
  throw new Error(`Failed: ${what}`);
}
const closeAll = () => {
  for (const id of running()) {
    try {
      process.kill(id);
    } catch {}
  }
};

async function main() {
  const server = await serve();
  const data = await tempDir();
  try {
    /* a version that was never checked looks for an update by itself */
    const { app, page, now } = await open(data, { first: true });
    assert.equal(now, '0.0.1');
    await page.waitForSelector(`#updn >> text=Version ${version} is ready`);
    assert.equal(await page.innerText('#ver'), 'Fermat 0.0.1');
    console.log('ok - the older version finds and downloads the new one by itself');
    const old = running();
    const closed = new Promise((ok) => app.process().once('exit', ok));
    if (how === 'restart') await page.click('#upd');
    else await app.evaluate(({ app }) => void setTimeout(() => app.quit(), 100));
    await closed;
    if (how === 'restart') {
      await until('the new version opens by itself', () => running().some((id) => !old.includes(id)));
      await sleep(5000);
      closeAll();
    }
    await until('Fermat closes', () => !running().length);
    /* the Windows installer carries on for a while after Fermat has closed */
    if (windows) await until('the installer finishes', () => !/Fermat-Setup/i.test(execFileSync('tasklist', { encoding: 'utf8' })));

    const next = await open(data);
    assert.equal(next.now, version);
    assert.equal(await next.page.innerText('#ver'), `Fermat ${version}`);
    console.log(`ok - Fermat is now version ${version}`);
    await next.app.close();
  } finally {
    closeAll();
    for (let i = 0; i < 40 && running().length; i++) await sleep(250);
    server.close();
    fs.rmSync(data, { recursive: true, force: true, maxRetries: 20, retryDelay: 250 });
  }
}

main().then(
  () => process.exit(0),
  (error) => {
    console.error(error);
    process.exit(1);
  },
);
