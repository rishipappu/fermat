/* Keeps Fermat up to date from its releases on GitHub. It looks once a week, downloads a newer version in the
   background and puts it in place when Fermat closes. Settings can also look at any time. */
const fs = require('node:fs');
const path = require('node:path');
const { writeSafely } = require('./store');

const HOUR = 60 * 60 * 1000;
const WEEK = 7 * 24 * HOUR;
const START_DELAY = 5000;

class Updates {
  /* updater is an electron-updater, or null where Fermat cannot update itself, such as when it runs from source */
  constructor(folder, version, updater, tell) {
    this.file = path.join(folder, 'updates.json');
    this.updater = updater;
    this.tell = tell;
    this.version = version;
    this.state = updater ? 'idle' : 'unsupported';
    this.next = null;
    this.percent = 0;
    this.saved = this.read();
    if (!updater) return;

    updater.autoDownload = false;
    /* installing a .deb asks for a password, so that only happens when someone chooses to restart */
    updater.autoInstallOnAppQuit = !updater.asksPassword;
    updater.disableWebInstaller = true;
    /* the library would otherwise send GitHub a random number that stays the same for this computer */
    updater.requestHeaders = { 'x-user-staging-id': '0' };
    updater.on('download-progress', ({ percent }) => {
      if (Math.floor(percent) !== this.percent) this.set({ percent: Math.floor(percent) });
    });
    updater.on('error', (error) => {
      console.error(`Update: ${error?.message}`);
      if (this.state === 'installing') this.set({ state: 'install-failed' });
    });
  }

  read() {
    try {
      const { checked, found } = JSON.parse(fs.readFileSync(this.file, 'utf8'));
      return { checked: Number(checked) || 0, found: found || null };
    } catch {
      return { checked: 0, found: null };
    }
  }
  save(saved) {
    this.saved = saved;
    try {
      writeSafely(this.file, JSON.stringify(saved));
    } catch (error) {
      console.error(`Could not save when updates were checked: ${error.message}`);
    }
  }

  status() {
    const { version, state, next, percent } = this;
    return { version, state, next, percent, checked: this.saved.checked };
  }
  set(change) {
    Object.assign(this, change);
    this.tell(this.status());
  }

  start() {
    if (!this.updater) return;
    const look = () => this.due() && this.check();
    setTimeout(look, START_DELAY).unref();
    setInterval(look, HOUR).unref();
  }

  /* a version that was found but is still not the one running is looked for again right away */
  due(now = Date.now()) {
    const { checked, found } = this.saved;
    return now - checked >= WEEK || checked > now || (!!found && found !== this.version);
  }

  async check() {
    if (!['idle', 'current', 'check-failed', 'download-failed'].includes(this.state)) return;
    this.set({ state: 'checking' });
    try {
      const result = await this.updater.checkForUpdates();
      if (!result) return this.set({ state: 'unsupported' });
      const found = result.isUpdateAvailable ? result.updateInfo.version : null;
      this.save({ checked: Date.now(), found });
      if (!found) return this.set({ state: 'current' });
      this.set({ state: 'downloading', next: found, percent: 0 });
      await this.updater.downloadUpdate();
      this.set({ state: 'ready' });
    } catch (error) {
      console.error(`Update: ${error.message}`);
      this.set({
        state: error.code === 'ERR_FERMAT_PLACE' ? 'wrong-place' : this.state === 'downloading' ? 'download-failed' : 'check-failed',
      });
    }
  }

  /* closes Fermat, puts the new version in place and opens it */
  install() {
    if (!['ready', 'install-failed'].includes(this.state)) return;
    this.set({ state: 'installing' });
    /* the window gets a moment to say so, because asking for a password holds everything up */
    setTimeout(() => this.updater.quitAndInstall(!this.updater.asksPassword, true), 100);
  }
}

function findUpdater() {
  const { app } = require('electron');
  if (!app.isPackaged) return null;
  if (process.platform === 'darwin') return require('./mac-updater').create();
  const { autoUpdater, DebUpdater } = require('electron-updater');
  autoUpdater.asksPassword = autoUpdater instanceof DebUpdater;
  return autoUpdater;
}

module.exports = { Updates, findUpdater, WEEK };
