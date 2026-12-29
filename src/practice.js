/* The window of the tutorial: the app's own pages in a session of their own, without the bridge to the main process. A stand-in
   for that bridge (app/tutorial/practice.js) is added to both pages, with a sample book, sample homework and prepared answers. */
const { BrowserWindow, ipcMain, session } = require('electron');
const fs = require('node:fs');
const path = require('node:path');
const { writeSafely } = require('./store');

const BOOK = path.join(__dirname, '..', 'app', 'tutorial', 'discrete-mathematics.pdf');
const HOME = 'fermat://app/lab/index.html';
const READER = 'fermat://app/index.html';
const script = (name) => `<script src="/tutorial/${name}.js"></script>`;
/* where each page gets the parts of the tutorial */
const ADDED = {
  '/index.html': [['<script src="early.js">', script('practice'), 'before']],
  '/lab/index.html': [
    ['<script src="../early.js">', script('practice'), 'before'],
    ['<link rel="stylesheet" href="app.css" />', '<link rel="stylesheet" href="/tutorial/tutorial.css" />', 'after'],
    ['<script src="homework.js"></script>', script('homework-1'), 'after'],
    ['<script src="app.js"></script>', ['tutorial', 'reader-lessons', 'lab-lessons', 'start'].map(script).join(''), 'after'],
  ],
};
function withTutorial(name, html) {
  for (const [mark, more, side] of ADDED[name] || []) {
    if (html.split(mark).length !== 2) throw new Error(`${name} has no place for the tutorial`);
    html = html.replace(mark, side === 'before' ? more + mark : mark + more);
  }
  return html;
}

class Practice {
  /* file: where the finished lessons are kept. onChange: what is on the screen or in front changed */
  constructor(file, { serve, options, onChange }) {
    Object.assign(this, { file, serve, options, onChange, window: null, place: 'start', done: [] });
    try {
      this.done = lessons(JSON.parse(fs.readFileSync(file, 'utf8')).done);
    } catch (error) {
      if (error.code !== 'ENOENT') console.error(`Could not read which lessons are finished: ${error.message}`);
    }
    const own = (event) => !!this.window && event.sender === this.window.webContents;
    ipcMain.on('practice:start', (event) => {
      event.returnValue = own(event) ? this.start : null;
    });
    ipcMain.on('practice:finished', (event, done) => own(event) && this.finish(done));
    ipcMain.on('practice:place', (event, name) => {
      if (!own(event)) return;
      this.place = String(name);
      onChange();
    });
    ipcMain.on('practice:close', (event) => own(event) && this.window.close());
  }

  get focused() {
    return !!this.window?.isFocused();
  }

  finish(done) {
    this.done = lessons(done);
    try {
      writeSafely(this.file, JSON.stringify({ done: this.done }));
    } catch (error) {
      console.error(`Could not save which lessons are finished: ${error.message}`);
    }
  }

  /* start: what the page needs to look like the reader's own window */
  open(start) {
    if (this.window) {
      if (this.window.isMinimized()) this.window.restore();
      return this.window.focus();
    }
    this.start = { ...start, saved: this.done, size: fs.statSync(BOOK).size };
    this.place = 'start';
    /* in memory only */
    const own = session.fromPartition('practice');
    if (!own.protocol.isProtocolHandled('fermat')) {
      own.protocol.handle('fermat', async (request) => {
        const name = new URL(request.url).pathname;
        const page = await this.serve(request);
        if (!ADDED[name] || !page.ok) return page;
        return new Response(withTutorial(name, await page.text()), { headers: page.headers });
      });
      own.setPermissionRequestHandler((_contents, permission, done) => done(permission === 'clipboard-sanitized-write'));
    }
    const options = this.options();
    const window = new BrowserWindow({
      ...options,
      title: 'Learn Fermat',
      webPreferences: { ...options.webPreferences, session: own, preload: path.join(__dirname, 'practice-preload.js') },
    });
    this.window = window;
    window.once('ready-to-show', () => window.show());
    window.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    window.webContents.on('will-frame-navigate', (event) => {
      if (event.url !== (event.isMainFrame ? HOME : READER)) event.preventDefault();
    });
    window.on('focus', this.onChange);
    window.on('closed', () => {
      this.window = null;
      this.onChange();
    });
    window.loadURL(HOME);
  }

  close() {
    this.window?.close();
  }
}
const lessons = (done) => (Array.isArray(done) ? done.filter((n) => Number.isInteger(n) && n >= 0 && n < 100) : []);

module.exports = { Practice, withTutorial };
