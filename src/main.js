const { app, BrowserWindow, Menu, dialog, ipcMain, net, protocol, session, shell, nativeTheme } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const { Store, writeSafely } = require('./store');
const { Labs } = require('./labs');
const backup = require('./backup');
const { KEYS, keysNow } = require('./keys');
const { speak, spoken, tr } = require('./i18n');
const { Practice } = require('./practice');
const { Unreadable } = require('./zip');
const { Library } = require('./library');
const { Answers } = require('./ai');
const { Local } = require('./local');
const { Updates, findUpdater } = require('./updates');
const { Reports, ADDRESS, systemName } = require('./reports');

const PAGE = path.join(__dirname, '..', 'app');
/* the page with the Lab, and the Reader in a frame inside it */
const HOME = 'fermat://app/lab/index.html';
const READER = 'fermat://app/index.html';
const PLACES = ['start', 'books', 'book', 'labs', 'lab'];
/* what the Lab can save outside its own folder */
const TYPE_NAMES = { fermat: 'Fermat backup', flab: 'Fermat lab', pdf: 'PDF', tex: 'LaTeX file', zip: 'LaTeX file with its figures' };
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
  '.pdf': 'application/pdf',
};

/* tests and development use their own data folder and server */
if (!app.isPackaged && process.env.FERMAT_DATA) app.setPath('userData', process.env.FERMAT_DATA);
const baseURL = (!app.isPackaged && process.env.FERMAT_API_URL) || undefined;
/* Answers from a model on this computer are not in this version, because they are still too slow. The tests keep them
   working. To offer them, use './local-files' when this is not set. */
const localFiles = !app.isPackaged && process.env.FERMAT_LOCAL_FILES;

protocol.registerSchemesAsPrivileged([
  { scheme: 'fermat', privileges: { standard: true, secure: true, supportFetchAPI: true, codeCache: true } },
]);

/* Whether a real graphics card draws the page, as Chromium found it. It says nothing until it has looked. */
const NOT_CARDS = [0, 0x1414, 0x1ae0]; /* unknown, Windows drawing in software, Chromium drawing in software */
const hasGPU = new Promise((found) => {
  if (!app.isPackaged && process.env.FERMAT_GPU) return found(process.env.FERMAT_GPU === '1');
  const look = async () => {
    const { webgl2, webgl, gpu_compositing } = app.getGPUFeatureStatus();
    if (![webgl2 || webgl, gpu_compositing].every((s) => String(s).startsWith('enabled'))) return found(false);
    const { gpuDevice = [] } = await app.getGPUInfo('basic').catch(() => ({}));
    const used = gpuDevice.filter((d) => d.active);
    found((used.length ? used : gpuDevice).some((d) => !NOT_CARDS.includes(d.vendorId)));
  };
  app.once('gpu-info-update', look);
  setTimeout(look, 4000).unref();
});

let win;
let store;
let library;
let labs;
let answers;
let updates;
let practice;
let reports;
/* .flab files that were opened before the page could show them */
let waiting = [];
/* what is on the screen, one of PLACES */
let place = 'start';
let listening = false;

if (!app.requestSingleInstanceLock()) app.quit();
else {
  open(labFiles(process.argv));
  app.on('second-instance', (_event, argv, from) => {
    open(labFiles(argv, from));
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  /* macOS */
  app.on('open-file', (event, file) => {
    event.preventDefault();
    open(labFiles([file]));
  });
  app.whenReady().then(start);
}

app.on('window-all-closed', () => {
  if (replacing) return;
  if (process.platform !== 'darwin') app.quit();
});
app.on('activate', () => {
  if (app.isReady() && store && !BrowserWindow.getAllWindows().length) createWindow();
});
/* the choices in the settings that the window and its menu follow */
let keys = keysNow();
const namedKeys = () => KEYS.map((k) => ({ ...k, name: tr(k.name) }));
const textSize = () => Math.min(1.5, Math.max(0.8, Number(store.load().prefs?.text) || 1));
const inLanguage = () => speak(store.load().prefs?.language);
function prefer() {
  keys = keysNow(store.load().prefs?.keys);
  win?.webContents.setZoomFactor(textSize());
  drawMenu();
  display();
}
/* for what is in front: the reader's own page, or the tutorial over it */
const drawMenu = () => Menu.setApplicationMenu(menu(practice?.isOpen ? practice.place : place));
/* 'borderless' has no title bar, 'windowed' has the one of the system, and 'fullscreen' covers the taskbar too */
const DISPLAYS = ['borderless', 'windowed', 'fullscreen'];
const displayNow = () => {
  const chosen = store.load().prefs?.display;
  return DISPLAYS.includes(chosen) ? chosen : DISPLAYS[0];
};
/* a window cannot gain or lose its title bar, so for that another one opens, with what was on the screen */
let shownAs;
function display() {
  const now = displayNow();
  if (!win || now === shownAs) return;
  shownAs = now;
  if ((now === 'windowed') !== win.framed) return replaceWindow();
  if (win.isFullScreen() !== (now === 'fullscreen')) win.setFullScreen(now === 'fullscreen');
}
/* the window's own title bar and menus follow the light or dark choice made in the page */
function matchTheme() {
  const choice = store.load().theme;
  nativeTheme.themeSource = ['light', 'dark'].includes(choice) ? choice : 'system';
}
app.on('before-quit', () => store?.flush());
app.on('will-quit', () => answers?.local?.stop());

/* The model is gigabytes, so on Windows it stays out of the folder that some networks copy between computers.
   Uninstalling leaves it there, and Settings can delete it. */
const localFolder = (data) =>
  process.platform === 'win32' && app.isPackaged ? path.join(process.env.LOCALAPPDATA, 'fermat-model') : path.join(data, 'model');

async function start() {
  const data = app.getPath('userData');
  store = new Store(path.join(data, 'library'));
  matchTheme();
  inLanguage();
  const places = ['home', 'documents', 'desktop', 'downloads'].map((name) => app.getPath(name));
  library = new Library(path.join(data, 'textbooks.json'), {
    suggested: path.join(!app.isPackaged && process.env.FERMAT_DATA ? data : places[1], 'Fermat'),
    labs: () => labs?.root,
    crowded: places,
    program: programFolder(),
    trash: (file) => shell.trashItem(file),
  });
  labs = new Labs(path.join(data, 'labs'), {
    config: path.join(data, 'labs.json'),
    suggested: path.join(!app.isPackaged && process.env.FERMAT_DATA ? data : places[1], 'Fermat Labs'),
    books: () => library.root,
    crowded: places,
    program: programFolder(),
    trash: (file) => shell.trashItem(file),
    app: app.getVersion(),
    name: () => store.load().prefs?.name,
  });
  const local = localFiles
    ? new Local(localFolder(data), require(localFiles), {
        get: (url, options) => net.fetch(url, options),
        onChange: () => tell('ai:status', answers.status()),
      })
    : null;
  answers = new Answers(data, local, { baseURL, onFail: () => reports.count('answer_failed') });
  updates = new Updates(data, app.getVersion(), findUpdater(), (status) => tell('updates:status', status));
  await library.load();
  await library.installed(path.join(data, 'books-folder.txt'));
  labs.installed(path.join(data, 'labs-folder.txt'));
  practice = new Practice(path.join(data, 'tutorial.json'), {
    serve: servePage,
    options: windowOptions,
    onChange: () => (drawMenu(), tellState(), practice.isOpen || tell('learned')),
    onLesson: () => reports.count('tutorial_lesson'),
    onQuit: () => app.quit(),
    onWindow: act,
  });
  reports = new Reports(path.join(data, 'usage-data.json'), {
    /* running from the source is for making Fermat, so it stays out of the numbers */
    address: app.isPackaged ? ADDRESS : process.env.FERMAT_REPORTS || '',
    version: app.getVersion(),
    system: systemName,
    country: (!app.isPackaged && process.env.FERMAT_COUNTRY) || app.getLocaleCountryCode(),
    zone: (!app.isPackaged && process.env.FERMAT_COUNTRY && 'America/Phoenix') || Intl.DateTimeFormat().resolvedOptions().timeZone,
    isNew: practice.isNew && !Object.keys(store.load()).length,
    send: async (address, body) => {
      const options = {
        method: 'POST',
        body,
        credentials: 'omit',
        headers: { 'content-type': 'application/json', 'user-agent': 'Fermat' },
      };
      return (await net.fetch(address, { ...options, signal: AbortSignal.timeout(20_000) })).status;
    },
  });
  protocol.handle('fermat', servePage);
  session.defaultSession.setPermissionRequestHandler((_contents, permission, done) => done(permission === 'clipboard-sanitized-write'));
  connect();
  createWindow();
  updates.start();
  reports.start();
}

/* to the Lab and to the Reader in it */
function tell(channel, value, except) {
  for (const frame of win?.webContents.mainFrame.framesInSubtree || []) if (frame !== except) frame.send(channel, value);
}

/* ---- .flab files that Fermat is opened with ---- */
function labFiles(argv, from = process.cwd()) {
  return argv.filter((arg) => /\.flab$/i.test(arg) && !arg.startsWith('-')).map((file) => path.resolve(from, file));
}
function open(files) {
  if (files.length) practice?.close();
  if (listening && files.length) win?.webContents.send('labs:opened', bring(files));
  else waiting.push(...files);
}
const bring = (files, folder) => files.map((file) => labs.bring(file, folder));

/* what is replaced by an update and deleted when Fermat is removed */
function programFolder() {
  const exe = app.getPath('exe');
  return process.platform === 'darwin' ? path.resolve(exe, '../../..') : path.dirname(exe);
}

/* the page's own files, and nothing outside its folder */
async function servePage(request) {
  const url = new URL(request.url);
  const file = path.normalize(path.join(PAGE, decodeURIComponent(url.pathname)));
  if (url.host !== 'app' || !file.startsWith(PAGE + path.sep)) return new Response('Not found', { status: 404 });
  try {
    return new Response(await fs.readFile(file), { headers: { 'content-type': TYPES[path.extname(file)] || 'application/octet-stream' } });
  } catch {
    return new Response('Not found', { status: 404 });
  }
}

/* messages are only accepted from the app's own page */
function connect() {
  const own = (event) => event.senderFrame?.url.startsWith('fermat://app/');
  const handle = (channel, run) =>
    ipcMain.handle(channel, (event, ...args) => {
      if (!own(event)) throw new Error('Not allowed');
      return run(...args);
    });
  const on = (channel, run) => ipcMain.on(channel, (event, ...args) => own(event) && run(...args));

  /* the words of the chosen language, which every page asks for before anything else */
  ipcMain.on('words', (event) => {
    event.returnValue = own(event) ? spoken() : null;
  });
  ipcMain.on('store:load', (event) => {
    event.returnValue = own(event) ? store.load() : {};
  });
  ipcMain.on('store:set', (event, key, json) => {
    if (!own(event)) return;
    store.set(key, json);
    if (key === 'theme') matchTheme();
    if (key !== 'prefs') return;
    const other = inLanguage();
    prefer();
    if (other) return void reopen();
    tell('store:changed', { key, value: JSON.parse(json) }, event.senderFrame);
  });
  ipcMain.on('keys', (event) => {
    event.returnValue = own(event) ? namedKeys() : [];
  });
  handle('backup', () =>
    counted(
      'backup',
      saveAs(`Fermat backup ${new Date().toLocaleDateString('sv')}.fermat`, () => backup.make({ store, labs })),
    ),
  );
  handle('restore', async () => {
    const [file] = await ask({
      title: tr('Choose a Fermat backup'),
      defaultPath: app.getPath('documents'),
      properties: ['openFile'],
      filters: [{ name: tr('Fermat backup'), extensions: ['fermat'] }],
    });
    if (!file) return null;
    try {
      const done = backup.restore(file, { store, labs });
      matchTheme();
      inLanguage();
      prefer();
      return done;
    } catch (error) {
      console.error(`Could not restore a backup: ${error.message}`);
      return { why: error instanceof Unreadable ? error.message : tr('The file could not be read.') };
    }
  });

  const ask = async (options) => {
    const { canceled, filePaths } = await dialog.showOpenDialog(win, options);
    return canceled ? [] : filePaths;
  };

  /* the Lab saves before its page goes away, so these answer at once */
  const now = (channel, run) =>
    ipcMain.on(channel, (event, ...args) => {
      event.returnValue = own(event) ? run(...args) : null;
    });
  now('labs:load', () => labs.load());
  now('labs:save', (id, json, keep) => labs.save(id, json, keep === true));
  for (const name of ['remove', 'move', 'createFolder', 'renameFolder', 'contents', 'removeFolder', 'versions', 'version', 'clearChats'])
    handle(`labs:${name}`, (...args) => labs[name](...args));
  handle('labs:show', (id) => shell.showItemInFolder(labs.find(id).file));
  handle('labs:save-copy', (id) => {
    const { file } = labs.find(id);
    return saveAs(path.basename(file), () => fs.readFile(file));
  });
  handle('labs:open-root', (folder = '') => {
    labs.settle();
    return shell.openPath(path.join(labs.root, labs.folder(folder)));
  });
  handle('labs:pick-root', async () => {
    const [folder] = await ask({
      title: tr('Choose where Fermat keeps your labs'),
      defaultPath: labs.root || app.getPath('documents'),
      properties: ['openDirectory', 'createDirectory'],
    });
    return folder ? labs.choose(folder) : null;
  });
  handle('labs:pick', async (folder) =>
    bring(
      await ask({
        title: tr('Open a lab'),
        defaultPath: app.getPath('downloads'),
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: tr('Fermat labs'), extensions: ['flab'] }],
      }),
      folder,
    ),
  );
  handle('labs:drop', (paths, folder) =>
    bring(
      paths.filter((file) => /\.flab$/i.test(file)),
      folder,
    ),
  );
  handle('labs:waiting', () => {
    listening = true;
    return bring(waiting.splice(0));
  });
  handle('labs:read-file', (key) => labs.readFile(key));
  handle('labs:write-file', (key, bytes) => labs.writeFile(key, bytes));
  on('labs:remove-file', (key) => labs.removeFile(key));
  on('place', (name) => {
    if (!PLACES.includes(name)) return;
    if (name !== place && ['book', 'lab'].includes(name)) reports.count(`open_${name}`);
    place = name;
    drawMenu();
  });
  on('learn', learn);
  /* what Fermat may tell its makers, and feedback for them */
  handle('share:status', () => ({ ...reports.status(), learning: practice.isOpen }));
  handle('share:answer', (answer) => reports.answer(answer || {}));
  on('share:count', (name) => reports.count(name));
  handle('share:details', async () => reports.details(await aboutThis()));
  handle('share:feedback', async (feedback) => reports.feedback(feedback || {}, await aboutThis()));
  on('quit', () => app.quit());
  on('window', act);
  /* what the page showed before its window was replaced */
  handle('resume', () => {
    const was = resume;
    resume = null;
    return was;
  });
  handle('gpu', () => hasGPU);
  handle('save-file', (name, bytes) =>
    counted(
      'export',
      saveAs(name, () => bytes),
    ),
  );
  handle('save-pdf', (name) =>
    counted(
      'export',
      saveAs(`${name}.pdf`, () => win.webContents.printToPDF({ preferCSSPageSize: true, printBackground: true })),
    ),
  );

  handle('library:list', () => library.list());
  handle('library:read', (file, from, to) => library.read(file, from, to));
  handle('library:setup', () => library.setup());
  handle('library:pick-root', async () => {
    const [folder] = await ask({
      title: tr('Choose where Fermat keeps your books'),
      defaultPath: library.root || app.getPath('documents'),
      properties: ['openDirectory', 'createDirectory'],
    });
    return folder ? library.choose(folder) : null;
  });
  handle('library:start', (options) => library.start(options));
  handle('library:pick-folder', async () =>
    library.offer(await ask({ title: tr('Add a folder of textbooks'), properties: ['openDirectory'] })),
  );
  handle('library:pick-books', async () =>
    library.offer(
      await ask({
        title: tr('Add textbooks'),
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: tr('PDF textbooks'), extensions: ['pdf'] }],
      }),
    ),
  );
  /* the paths come from files dropped on the window, through the preload script */
  handle('library:drop', (paths) => library.offer(paths));
  for (const name of ['add', 'createFolder', 'renameFolder', 'contents', 'removeFolder', 'moveBook', 'renameBook', 'removeBook'])
    handle(`library:${name}`, (...args) => library[name](...args));
  /* answers with what went wrong, or nothing when the folder opened */
  handle('library:open-folder', (id) => shell.openPath(library.dir(id)));
  handle('library:show-book', async (from, book) => {
    const { path: file } = library.find(from, book);
    const problem = await fs.access(file).then(
      () => '',
      (error) => error.message,
    );
    if (!problem) shell.showItemInFolder(file);
    return problem;
  });

  handle('ai:status', () => answers.status());
  /* the Reader and the Lab both show what answers */
  for (const [channel, name] of [
    ['ai:set-service', 'setService'],
    ['ai:set-key', 'setKey'],
    ['ai:clear-key', 'clearKey'],
    ['ai:set-model', 'setModel'],
    ['ai:set-limit', 'setLimit'],
  ])
    handle(channel, async (...args) => {
      const result = await answers[name](...args);
      tell('ai:status', await answers.status());
      return result;
    });
  handle('ai:last', () => answers.last);
  ipcMain.handle('ai:ask', (event, id, request) => {
    if (!own(event)) throw new Error('Not allowed');
    return answers.ask(id, request, (message) => {
      if (!event.sender.isDestroyed() && event.senderFrame && !event.senderFrame.detached)
        event.senderFrame.send('ai:event', { id, ...message });
    });
  });
  on('ai:download', () => answers.local?.download(answers.models.local));
  on('ai:pause', () => answers.local?.pause());
  handle('ai:remove', () => answers.local?.remove(answers.models.local));
  on('ai:cancel', (id) => answers.cancel(id));
  on('ai:tool-result', (callId, result) => answers.toolResult(callId, result));
  handle('updates:status', () => updates.status());
  on('updates:check', () => updates.check());
  on('updates:install', () => updates.install());
  on('open-key-page', (service) => shell.openExternal(answers.keyPage(service)));
}

/* something that only counts as used when it was carried through */
async function counted(name, work) {
  const result = await work;
  if (result) reports.count(name);
  return result;
}
/* the parts of a bug report that say where Fermat runs */
const aboutThis = async () => ({ graphics_card: await hasGPU, display: displayNow(), text_size: textSize() });

/* asks where to save a file. Resolves to the name it was given, or nothing when nobody chose one */
async function saveAs(name, make) {
  const safe = path.basename(String(name)).replace(/[<>:"/\\|?*\p{Cc}]/gu, '');
  const type = path.extname(safe).slice(1);
  if (!TYPE_NAMES[type]) throw new Error('Not allowed');
  const { canceled, filePath } = await dialog.showSaveDialog(win, {
    defaultPath: path.join(app.getPath('documents'), safe),
    filters: [{ name: tr(TYPE_NAMES[type]), extensions: [type] }],
  });
  if (canceled || !filePath) return '';
  await fs.writeFile(filePath, await make());
  return path.basename(filePath);
}

const windowOptions = () => ({
  width: 1280,
  height: 860,
  minWidth: 560,
  minHeight: 480,
  show: false,
  backgroundColor: nativeTheme.shouldUseDarkColors ? '#170e11' : '#e8dfe1',
  autoHideMenuBar: true,
  icon: path.join(__dirname, '..', 'build', 'icon.png'),
  webPreferences: {
    zoomFactor: textSize(),
    preload: path.join(__dirname, 'preload.js'),
    contextIsolation: true,
    sandbox: true,
    nodeIntegration: false,
    /* the preload script also runs in the Reader's frame. It is the app's own page, as messages are checked to be */
    nodeIntegrationInSubFrames: true,
    spellcheck: process.platform !== 'linux',
  },
});

/* the tutorial, which looks the way the reader set up Fermat */
async function learn() {
  if (!win) return;
  const { theme, colors, font, prefs = {} } = store.load();
  const { calm, dim, text } = prefs || {};
  await practice.open(win, { look: { theme, colors, font, prefs: { calm, dim, text } }, keys: namedKeys(), gpu: await hasGPU });
}
/* Fermat has not been used on this computer: no lesson was opened, and nothing was ever saved */
const isNew = () => practice.isNew && !Object.keys(store.load()).length && !waiting.length;

/* the buttons at the top right, for a window without a title bar */
function act(what) {
  if (!win) return;
  if (what === 'minimize') win.minimize();
  if (what !== 'maximize') return;
  /* the page keeps the choice, so it is the one that changes it */
  if (win.isFullScreen()) win.webContents.send('command', 'leave-fullscreen');
  else if (win.isMaximized()) win.unmaximize();
  else win.maximize();
}
function tellState() {
  if (!win || win.isDestroyed()) return;
  const state = win.isFullScreen() ? 'fullscreen' : win.isMaximized() ? 'maximized' : '';
  for (const page of [win.webContents, practice.view?.webContents]) page?.send('window:state', state);
}

let resume = null;
let replacing = false;
const remember = async () => {
  resume = await win.webContents.executeJavaScript('App.resume()').catch(() => null);
};
/* the page reads its words when it loads, so for another language it loads again, with what was on the screen */
async function reopen() {
  const page = win;
  if (!page || replacing) return;
  await remember();
  if (!page.isDestroyed()) page.webContents.reload();
}
async function replaceWindow() {
  if (replacing) return;
  replacing = true;
  const old = win;
  await remember();
  practice.close();
  /* the page saves as it closes, and only then the next one reads */
  old.once('closed', () => createWindow());
  old.close();
}

async function createWindow() {
  const placeFile = path.join(app.getPath('userData'), 'window.json');
  const box = JSON.parse(await fs.readFile(placeFile, 'utf8').catch(() => '{}'));
  shownAs = displayNow();
  const windowed = shownAs === 'windowed';
  win = new BrowserWindow({
    ...windowOptions(),
    width: box.width || 1360,
    height: box.height || 880,
    frame: windowed,
    fullscreen: shownAs === 'fullscreen',
  });
  win.framed = windowed;
  replacing = false;
  if (box.maximized ?? !windowed) win.maximize();
  const shown = win;
  const show = () => shown.isDestroyed() || shown.show();
  if (isNew()) {
    /* the tutorial is the first thing to be seen, so the window waits for it */
    const late = setTimeout(show, 6000);
    learn().finally(() => (clearTimeout(late), show()));
  } else win.once('ready-to-show', show);
  win.webContents.on('console-message', ({ level, message, sourceId, lineNumber }) => {
    if (level === 'error') reports.failed(`${message} (${String(sourceId).split('/').pop()}:${lineNumber})`);
  });
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-frame-navigate', (event) => {
    /* the page may load itself again, which it does after a backup is restored */
    if (event.url !== (event.isMainFrame ? win.webContents.getURL() : READER)) event.preventDefault();
  });
  win.webContents.on('did-start-navigation', (event) => {
    if (!event.isMainFrame || event.isSameDocument) return;
    listening = false;
    answers.cancelAll();
  });
  win.on('close', () => {
    const { width, height } = win.getNormalBounds();
    writeSafely(
      placeFile,
      JSON.stringify({ width, height, maximized: win.isMaximized() || (win.isFullScreen() && box.maximized !== false) }),
    );
    answers.cancelAll();
    store.flush();
  });
  for (const change of ['maximize', 'unmaximize', 'enter-full-screen', 'leave-full-screen']) win.on(change, tellState);
  win.webContents.on('did-finish-load', tellState);
  win.on('focus', () => {
    if (practice.isOpen) practice.view.webContents.focus();
    drawMenu();
  });
  win.on('closed', () => {
    win = null;
    practice.close();
  });
  place = 'start';
  keys = keysNow(store.load().prefs?.keys);
  drawMenu();
  win.loadURL(HOME);
}

/* place: what is on the screen, one of PLACES */
function menu(place) {
  const mac = process.platform === 'darwin';
  const command = (label, name, key = name) => ({
    label,
    accelerator: keys[key],
    click: () => (practice.view ?? win)?.webContents.send('command', name),
  });
  /* the page listens for these keys itself, so the menu only shows them */
  const shown = (label, name) => ({ ...command(label, name), registerAccelerator: false });
  const line = { type: 'separator' };
  const settings = command(tr('Settings…'), 'settings');
  const [start, books, book, menuOfLabs, lab] = PLACES.map((name) => name === place);
  return Menu.buildFromTemplate([
    ...(mac
      ? [
          {
            label: 'Fermat',
            submenu: [
              { role: 'about', label: tr('About Fermat') },
              line,
              ...(start ? [] : [settings, line]),
              { role: 'hide', label: tr('Hide Fermat') },
              { role: 'unhide', label: tr('Show all') },
              line,
              { role: 'quit', label: tr('Quit Fermat') },
            ],
          },
        ]
      : []),
    {
      label: tr('&File'),
      submenu: [
        ...(books || book ? [command(tr('Add a folder or textbook…'), 'add')] : []),
        ...(book ? [command(tr('Back to the library'), 'library')] : []),
        ...(menuOfLabs || lab ? [command(tr('New lab…'), 'new-lab'), command(tr('Open a .flab file…'), 'open-lab')] : []),
        ...(lab ? [shown(tr('Save the lab'), 'save'), command(tr('Back to your labs'), 'library')] : []),
        ...(start ? [] : [line]),
        ...(menuOfLabs || lab || start ? [command(tr('Open the Reader'), 'reader', start ? '' : 'swap')] : []),
        ...(books || book || start ? [command(tr('Open the Lab'), 'lab', start ? '' : 'swap')] : []),
        ...(mac || start ? [] : [line, settings]),
        line,
        /* Ctrl+W and Cmd+W close a tab in the Lab, so they never close all of Fermat */
        mac ? { role: 'close', label: tr('Close the window'), accelerator: 'Cmd+Shift+W' } : { role: 'quit', label: tr('Quit Fermat') },
      ],
    },
    {
      label: tr('&Edit'),
      submenu: [
        { role: 'undo', label: tr('Undo') },
        { role: 'redo', label: tr('Redo') },
        line,
        { role: 'cut', label: tr('Cut') },
        { role: 'copy', label: tr('Copy') },
        { role: 'paste', label: tr('Paste') },
        { role: 'delete', label: tr('Delete') },
        { role: 'selectAll', label: tr('Select all') },
      ],
    },
    ...(lab
      ? [
          {
            label: tr('&Tab'),
            submenu: [
              shown(tr('New tab'), 'new-tab'),
              shown(tr('Close the tab'), 'close-tab'),
              shown(tr('Open a closed tab again'), 'reopen-tab'),
              line,
              shown(tr('Next tab'), 'next-tab'),
              shown(tr('Previous tab'), 'previous-tab'),
            ],
          },
        ]
      : []),
    {
      label: tr('&View'),
      submenu: [
        ...(book ? [command(tr('Find in this book'), 'find'), line] : []),
        ...(lab ? [shown(tr('Find in the document'), 'find'), line] : []),
        ...(book || lab
          ? [
              command(lab ? tr('Zoom in on the document') : tr('Zoom in'), 'zoom-in'),
              command(lab ? tr('Zoom out of the document') : tr('Zoom out'), 'zoom-out'),
              command(tr('Actual size'), 'zoom-reset'),
              line,
            ]
          : []),
        { role: 'togglefullscreen', label: tr('Fullscreen') },
        ...(app.isPackaged ? [] : [{ role: 'reload' }, { role: 'toggleDevTools' }]),
      ],
    },
    {
      label: tr('&Window'),
      role: 'window',
      submenu: [
        { role: 'minimize', label: tr('Minimize') },
        ...(mac ? [{ role: 'zoom', label: tr('Zoom') }, line, { role: 'front', label: tr('Bring all to front') }] : []),
      ],
    },
    {
      role: 'help',
      label: tr('Help'),
      submenu: [
        { label: tr('Learn Fermat'), click: learn },
        ...(reports.offered && !practice?.isOpen ? [command(tr('Send feedback…'), 'feedback')] : []),
        ...(mac ? [] : [{ role: 'about', label: tr('About Fermat') }]),
      ],
    },
  ]);
}
