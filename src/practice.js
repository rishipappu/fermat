/* The tutorial, which covers the page in the window of Fermat: the app's own pages in a session of their own, without the bridge to the main process. A stand-in
   for that bridge (app/tutorial/practice.js) is added to both pages, with a sample book, sample homework and prepared answers. */
const { WebContentsView, ipcMain, session } = require('electron');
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
    ['<script src="app.js"></script>', ['tutorial', 'reader-lessons', 'lab-lessons', 'tours', 'start'].map(script).join(''), 'after'],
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
  constructor(file, { serve, options, onChange, onLesson, onTour, onQuit, onWindow }) {
    Object.assign(this, { file, serve, options, onChange, view: null, window: null, place: 'start', done: [], isNew: false });
    try {
      this.done = lessons(JSON.parse(fs.readFileSync(file, 'utf8')).done);
    } catch (error) {
      if (error.code === 'ENOENT') this.isNew = true;
      else console.error(`Could not read which lessons are finished: ${error.message}`);
    }
    const own = (event) => !!this.view && event.sender === this.view.webContents;
    ipcMain.on('practice:start', (event) => {
      event.returnValue = own(event) ? this.start : null;
    });
    ipcMain.on('practice:finished', (event, done) => {
      if (!own(event)) return;
      const before = this.done.length;
      this.finish(done);
      if (this.done.length > before) onLesson?.();
    });
    ipcMain.on('practice:toured', (event) => own(event) && onTour?.());
    ipcMain.on('practice:place', (event, name) => {
      if (!own(event)) return;
      this.place = String(name);
      onChange();
    });
    ipcMain.on('practice:close', (event) => own(event) && this.close());
    ipcMain.on('practice:quit', (event) => own(event) && onQuit());
    ipcMain.on('practice:window', (event, what) => own(event) && onWindow(what));
  }

  get isOpen() {
    return !!this.view;
  }

  finish(done) {
    this.done = lessons(done);
    this.isNew = false;
    try {
      writeSafely(this.file, JSON.stringify({ done: this.done }));
    } catch (error) {
      console.error(`Could not save which lessons are finished: ${error.message}`);
    }
  }

  /* start: what the page needs to look like the reader's own. Resolves once the tutorial can be seen */
  open(window, start) {
    if (this.view) return this.view.webContents.focus();
    this.start = { ...start, saved: this.done, size: fs.statSync(BOOK).size };
    this.place = 'start';
    /* it opens by itself only once */
    if (this.isNew) this.finish(this.done);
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
    const { webPreferences, backgroundColor } = this.options();
    const view = new WebContentsView({
      webPreferences: { ...webPreferences, session: own, preload: path.join(__dirname, 'practice-preload.js') },
    });
    this.view = view;
    this.window = window;
    view.setBackgroundColor(backgroundColor);
    view.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
    view.webContents.on('will-frame-navigate', (event) => {
      if (event.url !== (event.isMainFrame ? HOME : READER)) event.preventDefault();
    });
    this.fit = () => {
      const [width, height] = window.getContentSize();
      view.setBounds({ x: 0, y: 0, width, height });
    };
    this.fit();
    window.on('resize', this.fit);
    /* the page stays in sight until the tutorial has been drawn */
    return new Promise((shown) => {
      const show = () => {
        clearTimeout(late);
        if (this.view === view && !window.isDestroyed() && !window.contentView.children.includes(view)) {
          window.contentView.addChildView(view);
          view.webContents.focus();
          this.onChange();
        }
        shown();
      };
      const late = setTimeout(show, 5000);
      view.webContents.once('did-finish-load', () => {
        this.onChange();
        setTimeout(show, 60);
      });
      view.webContents.loadURL(HOME);
    });
  }

  close() {
    const { view, window } = this;
    if (!view) return;
    this.view = this.window = null;
    if (!window.isDestroyed()) {
      window.off('resize', this.fit);
      window.contentView.removeChildView(view);
      window.webContents.focus();
    }
    view.webContents.close();
    this.onChange();
  }
}
const lessons = (done) => (Array.isArray(done) ? done.filter((n) => Number.isInteger(n) && n >= 0 && n < 100) : []);

module.exports = { Practice, withTutorial };
