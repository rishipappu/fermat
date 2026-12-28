const { app, BrowserWindow, Menu, dialog, ipcMain, net, protocol, session, shell, nativeTheme } = require('electron');
const fs = require('node:fs/promises');
const path = require('node:path');
const { Store, writeSafely } = require('./store');
const { Library } = require('./library');
const { Answers } = require('./ai');
const { Local } = require('./local');
const { Updates, findUpdater } = require('./updates');

const PAGE = path.join(__dirname, '..', 'app');
const HOME = 'fermat://app/index.html';
const TYPES = {
  '.html': 'text/html; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml',
  '.woff2': 'font/woff2',
  '.wasm': 'application/wasm',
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

let win;
let store;
let library;
let answers;
let updates;

if (!app.requestSingleInstanceLock()) app.quit();
else {
  app.on('second-instance', () => {
    if (!win) return;
    if (win.isMinimized()) win.restore();
    win.focus();
  });
  app.whenReady().then(start);
}

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});
app.on('activate', () => {
  if (app.isReady() && store && !BrowserWindow.getAllWindows().length) createWindow();
});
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
  const places = ['home', 'documents', 'desktop', 'downloads'].map((name) => app.getPath(name));
  library = new Library(path.join(data, 'textbooks.json'), {
    suggested: path.join(!app.isPackaged && process.env.FERMAT_DATA ? data : places[1], 'Fermat'),
    crowded: places,
    program: programFolder(),
    trash: (file) => shell.trashItem(file),
  });
  const local = localFiles
    ? new Local(localFolder(data), require(localFiles), {
        get: (url, options) => net.fetch(url, options),
        onChange: () => win?.webContents.send('ai:status', answers.status()),
      })
    : null;
  answers = new Answers(data, local, { baseURL });
  updates = new Updates(data, app.getVersion(), findUpdater(), (status) => win?.webContents.send('updates:status', status));
  await library.load();
  await library.installed(path.join(data, 'books-folder.txt'));
  protocol.handle('fermat', servePage);
  session.defaultSession.setPermissionRequestHandler((_contents, permission, done) => done(permission === 'clipboard-sanitized-write'));
  connect();
  Menu.setApplicationMenu(menu());
  createWindow();
  updates.start();
}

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

  ipcMain.on('store:load', (event) => {
    event.returnValue = own(event) ? store.load() : {};
  });
  on('store:set', (key, json) => {
    store.set(key, json);
    if (key === 'theme') matchTheme();
  });

  handle('library:list', () => library.list());
  handle('library:read', (file, from, to) => library.read(file, from, to));
  const ask = async (options) => {
    const { canceled, filePaths } = await dialog.showOpenDialog(win, options);
    return canceled ? [] : filePaths;
  };
  handle('library:setup', () => library.setup());
  handle('library:pick-root', async () => {
    const [folder] = await ask({
      title: 'Choose where Fermat keeps your books',
      defaultPath: library.root || app.getPath('documents'),
      properties: ['openDirectory', 'createDirectory'],
    });
    return folder ? library.choose(folder) : null;
  });
  handle('library:start', (options) => library.start(options));
  handle('library:pick-folder', async () =>
    library.offer(await ask({ title: 'Add a folder of textbooks', properties: ['openDirectory'] })),
  );
  handle('library:pick-books', async () =>
    library.offer(
      await ask({
        title: 'Add textbooks',
        properties: ['openFile', 'multiSelections'],
        filters: [{ name: 'PDF textbooks', extensions: ['pdf'] }],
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
  handle('ai:set-service', (service) => answers.setService(service));
  handle('ai:set-key', (service, key) => answers.setKey(service, key));
  handle('ai:clear-key', (service) => answers.clearKey(service));
  handle('ai:set-model', (service, model) => answers.setModel(service, model));
  ipcMain.handle('ai:ask', (event, id, request) => {
    if (!own(event)) throw new Error('Not allowed');
    return answers.ask(id, request, (message) => {
      if (!event.sender.isDestroyed()) event.sender.send('ai:event', { id, ...message });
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

async function createWindow() {
  const placeFile = path.join(app.getPath('userData'), 'window.json');
  const place = JSON.parse(await fs.readFile(placeFile, 'utf8').catch(() => '{}'));
  win = new BrowserWindow({
    width: place.width || 1360,
    height: place.height || 880,
    minWidth: 560,
    minHeight: 480,
    show: false,
    backgroundColor: nativeTheme.shouldUseDarkColors ? '#170e11' : '#e8dfe1',
    autoHideMenuBar: true,
    icon: path.join(__dirname, '..', 'build', 'icon.png'),
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      sandbox: true,
      nodeIntegration: false,
      spellcheck: process.platform !== 'linux',
    },
  });
  if (place.maximized) win.maximize();
  win.once('ready-to-show', () => win.show());
  win.webContents.setWindowOpenHandler(() => ({ action: 'deny' }));
  win.webContents.on('will-navigate', (event) => event.preventDefault());
  win.webContents.on('did-start-loading', () => answers.cancelAll());
  win.on('close', () => {
    const { width, height } = win.getNormalBounds();
    writeSafely(placeFile, JSON.stringify({ width, height, maximized: win.isMaximized() }));
    answers.cancelAll();
    store.flush();
  });
  win.on('closed', () => {
    win = null;
  });
  win.loadURL(HOME);
}

function menu() {
  const mac = process.platform === 'darwin';
  const command = (label, name, accelerator) => ({ label, accelerator, click: () => win?.webContents.send('command', name) });
  const settings = command('Settings…', 'settings', 'CmdOrCtrl+,');
  return Menu.buildFromTemplate([
    ...(mac
      ? [
          {
            label: 'Fermat',
            submenu: [
              { role: 'about' },
              { type: 'separator' },
              settings,
              { type: 'separator' },
              { role: 'hide' },
              { role: 'unhide' },
              { type: 'separator' },
              { role: 'quit' },
            ],
          },
        ]
      : []),
    {
      label: '&File',
      submenu: [
        command('Add a folder or textbook…', 'add', 'CmdOrCtrl+O'),
        command('Back to the library', 'library', 'CmdOrCtrl+L'),
        ...(mac ? [] : [{ type: 'separator' }, settings]),
        { type: 'separator' },
        { role: mac ? 'close' : 'quit' },
      ],
    },
    { role: 'editMenu' },
    {
      label: '&View',
      submenu: [
        command('Find in this book', 'find', 'CmdOrCtrl+F'),
        { type: 'separator' },
        command('Zoom in', 'zoom-in', 'CmdOrCtrl+='),
        command('Zoom out', 'zoom-out', 'CmdOrCtrl+-'),
        command('Actual size', 'zoom-reset', 'CmdOrCtrl+0'),
        { type: 'separator' },
        { role: 'togglefullscreen' },
        ...(app.isPackaged ? [] : [{ role: 'reload' }, { role: 'toggleDevTools' }]),
      ],
    },
    { role: 'windowMenu' },
    ...(mac ? [] : [{ role: 'help', submenu: [{ role: 'about' }] }]),
  ]);
}
