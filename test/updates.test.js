const { test } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');
const fs = require('node:fs/promises');
const path = require('node:path');
const { tempDir } = require('./helpers');
const { Updates, WEEK } = require('../src/updates');

/* stands in for electron-updater; latest is the newest version there is, or an error */
class Updater extends EventEmitter {
  constructor(latest) {
    super();
    this.latest = latest;
    this.installs = 0;
  }
  async checkForUpdates() {
    if (this.latest instanceof Error) throw this.latest;
    return { isUpdateAvailable: this.latest !== '1.0.0', updateInfo: { version: this.latest } };
  }
  async downloadUpdate() {
    this.emit('download-progress', { percent: 40.4 });
    if (this.broken) throw this.broken;
  }
  quitAndInstall() {
    this.installs++;
    this.emit('error', new Error('No password given'));
  }
}
async function make(t, latest) {
  const folder = await tempDir();
  t.after(() => fs.rm(folder, { recursive: true, force: true }));
  const updater = new Updater(latest);
  const seen = [];
  const open = (version = '1.0.0') =>
    new Updates(folder, version, updater, (s) => seen.push(s.state === 'downloading' ? s.percent : s.state));
  return { folder, updater, seen, open, updates: open() };
}

test('looks for updates once a week, and remembers when after a restart', async (t) => {
  const { updates, open, seen } = await make(t, '1.0.0');
  assert.equal(updates.due(), true);
  await updates.check();
  assert.deepEqual(seen, ['checking', 'current']);
  const again = open();
  assert.equal(again.due(), false);
  assert.equal(again.due(Date.now() + WEEK - 60000), false);
  assert.equal(again.due(Date.now() + WEEK), true);
});

test('looks again soon when it could not reach GitHub', async (t) => {
  const { updates, updater, seen } = await make(t, new Error('net::ERR_INTERNET_DISCONNECTED'));
  await updates.check();
  assert.equal(seen.at(-1), 'check-failed');
  assert.equal(updates.due(), true);
  updater.latest = '1.0.0';
  await updates.check();
  assert.equal(seen.at(-1), 'current');
});

test('downloads a new version, and offers it again until it is installed', async (t) => {
  const { updates, updater, open, seen } = await make(t, '1.1.0');
  await updates.check();
  assert.deepEqual(seen, ['checking', 0, 40, 'ready']);
  assert.equal(updates.status().next, '1.1.0');
  updates.install();
  updates.install();
  await new Promise((ok) => setTimeout(ok, 200));
  assert.equal(updater.installs, 1);
  assert.equal(seen.at(-1), 'install-failed');
  assert.equal(open().due(), true);
  assert.equal(open('1.1.0').due(), false);
});

test('says why a new version was not downloaded', async (t) => {
  const { updates, updater, seen } = await make(t, '1.1.0');
  updater.broken = new Error('sha512 checksum mismatch');
  await updates.check();
  assert.equal(seen.at(-1), 'download-failed');
  updater.broken = Object.assign(new Error('Read only'), { code: 'ERR_FERMAT_PLACE' });
  await updates.check();
  assert.equal(seen.at(-1), 'wrong-place');
});

test('starts over when the saved time cannot be used', async (t) => {
  const { folder, open } = await make(t, '1.0.0');
  await fs.writeFile(path.join(folder, 'updates.json'), '{"checked":');
  assert.equal(open().due(), true);
  await fs.writeFile(path.join(folder, 'updates.json'), JSON.stringify({ checked: Date.now() + WEEK, found: null }));
  assert.equal(open().due(), true);
});
