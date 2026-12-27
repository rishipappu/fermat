/* Updates on a Mac. The usual way, Squirrel, only accepts a new version signed with the same Apple certificate,
   and Fermat has none. So electron-updater finds, downloads and checks the new version, and this puts it in place. */
const { execFile, execFileSync, spawn } = require('node:child_process');
const fs = require('node:fs');
const path = require('node:path');
const { promisify } = require('node:util');
const { app } = require('electron');
const { MacUpdater } = require('electron-updater');

const run = promisify(execFile);
const move = (from, to) => execFileSync('/bin/mv', [from, to]);

/* swaps the app for the new one, and puts the old one back if that fails */
function replaceApp(current, next, old) {
  fs.rmSync(old, { recursive: true, force: true });
  move(current, old);
  try {
    move(next, current);
  } catch (error) {
    fs.rmSync(current, { recursive: true, force: true });
    move(old, current);
    throw error;
  }
  fs.rmSync(old, { recursive: true, force: true });
}

class FermatMacUpdater extends MacUpdater {
  constructor() {
    super();
    /* Fermat.app/Contents/MacOS/Fermat */
    this.bundle = path.resolve(app.getPath('exe'), '../../..');
    this.staged = null;
    app.on('quit', (_event, code) => {
      if (this.staged && code === 0) this.putInPlace();
    });
  }

  /* an app opened from its disk image, or from Downloads, runs from a place that cannot be changed */
  checkPlace() {
    try {
      if (!this.bundle.endsWith('.app') || /^\/Volumes\/|\/AppTranslocation\//.test(this.bundle)) throw new Error(this.bundle);
      fs.accessSync(this.bundle, fs.constants.W_OK);
      fs.accessSync(path.dirname(this.bundle), fs.constants.W_OK);
    } catch (error) {
      throw Object.assign(new Error(`Fermat cannot be replaced here: ${error.message}`), { code: 'ERR_FERMAT_PLACE' });
    }
  }

  async doDownloadUpdate(options) {
    this.checkPlace();
    return super.doDownloadUpdate(options);
  }

  /* called with the finished download, in place of handing it to Squirrel */
  async updateDownloaded(_file, event) {
    const folder = path.join(this.downloadedUpdateHelper.cacheDir, 'new');
    await fs.promises.rm(folder, { recursive: true, force: true });
    await fs.promises.mkdir(folder, { recursive: true });
    await run('/usr/bin/ditto', ['-xk', event.downloadedFile, folder]);
    const next = path.join(folder, 'Fermat.app');
    await run('/usr/bin/codesign', ['--verify', '--deep', '--strict', next]);
    this.staged = next;
    this.dispatchUpdateDownloaded(event);
    return [];
  }

  putInPlace() {
    const next = this.staged;
    this.staged = null;
    try {
      replaceApp(this.bundle, next, path.join(path.dirname(next), 'Old Fermat.app'));
      return true;
    } catch (error) {
      this.staged = fs.existsSync(next) ? next : null;
      this.emit('error', error);
      return false;
    }
  }

  quitAndInstall() {
    if (!this.staged) return void this.emit('error', new Error('The new version is no longer there'));
    if (!this.putInPlace()) return;
    /* opens the new version once this one has closed */
    const script = 'while kill -0 "$1" 2>/dev/null; do sleep 0.2; done; open "$2"';
    spawn('/bin/sh', ['-c', script, 'sh', String(process.pid), this.bundle], { detached: true, stdio: 'ignore' }).unref();
    app.quit();
  }
}

module.exports = { create: () => new FermatMacUpdater(), replaceApp };
