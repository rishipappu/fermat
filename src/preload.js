/* The only things the page can ask the main process to do. */
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const listen = (channel) => (handler) => ipcRenderer.on(channel, (_event, value) => handler(value));

/* { language, words, languages } for app/i18n.js */
contextBridge.exposeInMainWorld('Words', ipcRenderer.sendSync('words'));

contextBridge.exposeInMainWorld('Fermat', {
  store: {
    load: () => ipcRenderer.sendSync('store:load'),
    set: (key, json) => ipcRenderer.send('store:set', key, json),
  },
  library: {
    list: () => ipcRenderer.invoke('library:list'),
    setup: () => ipcRenderer.invoke('library:setup'),
    pickRoot: () => ipcRenderer.invoke('library:pick-root'),
    start: (options) => ipcRenderer.invoke('library:start', options),
    pickFolder: () => ipcRenderer.invoke('library:pick-folder'),
    pickBooks: () => ipcRenderer.invoke('library:pick-books'),
    /* only real dropped files have a path, so the page cannot make one up */
    drop: (files) => ipcRenderer.invoke('library:drop', files.map((file) => webUtils.getPathForFile(file)).filter(Boolean)),
    add: (what) => ipcRenderer.invoke('library:add', what),
    createFolder: (name) => ipcRenderer.invoke('library:createFolder', name),
    renameFolder: (id, name) => ipcRenderer.invoke('library:renameFolder', id, name),
    contents: (id) => ipcRenderer.invoke('library:contents', id),
    removeFolder: (id) => ipcRenderer.invoke('library:removeFolder', id),
    openFolder: (id) => ipcRenderer.invoke('library:open-folder', id),
    showBook: (from, book) => ipcRenderer.invoke('library:show-book', from, book),
    moveBook: (from, book, to) => ipcRenderer.invoke('library:moveBook', from, book, to),
    renameBook: (from, book, title) => ipcRenderer.invoke('library:renameBook', from, book, title),
    removeBook: (from, book) => ipcRenderer.invoke('library:removeBook', from, book),
  },
  labs: {
    /* these two wait for the answer, because the page may be about to close */
    load: () => ipcRenderer.sendSync('labs:load'),
    /* keep: the lab as it was becomes an earlier version */
    save: (id, json, keep) => ipcRenderer.sendSync('labs:save', id, json, keep),
    /* the earlier versions of a lab, and one of them */
    versions: (id) => ipcRenderer.invoke('labs:versions', id),
    version: (id, version) => ipcRenderer.invoke('labs:version', id, version),
    clearChats: () => ipcRenderer.invoke('labs:clearChats'),
    remove: (id) => ipcRenderer.invoke('labs:remove', id),
    move: (id, folder) => ipcRenderer.invoke('labs:move', id, folder),
    show: (id) => ipcRenderer.invoke('labs:show', id),
    /* asks for a place. The name of the new file, or null */
    saveCopy: (id) => ipcRenderer.invoke('labs:save-copy', id),
    createFolder: (name) => ipcRenderer.invoke('labs:createFolder', name),
    renameFolder: (from, name) => ipcRenderer.invoke('labs:renameFolder', from, name),
    contents: (name) => ipcRenderer.invoke('labs:contents', name),
    removeFolder: (name) => ipcRenderer.invoke('labs:removeFolder', name),
    /* the labs folder itself */
    pickRoot: () => ipcRenderer.invoke('labs:pick-root'),
    openRoot: (folder) => ipcRenderer.invoke('labs:open-root', folder),
    /* .flab files from somewhere else. Each answers with a list of { id } or { name, why } */
    pick: (folder) => ipcRenderer.invoke('labs:pick', folder),
    drop: (files, folder) => ipcRenderer.invoke('labs:drop', files.map((file) => webUtils.getPathForFile(file)).filter(Boolean), folder),
    /* the files Fermat was opened with, and then every one that is opened while it runs */
    waiting: () => ipcRenderer.invoke('labs:waiting'),
    onOpened: listen('labs:opened'),
    readFile: (key) => ipcRenderer.invoke('labs:read-file', key),
    writeFile: (key, bytes) => ipcRenderer.invoke('labs:write-file', key, bytes),
    removeFile: (key) => ipcRenderer.send('labs:remove-file', key),
  },
  /* tells what is on the screen, for the menu: 'start', 'books', 'book', 'labs' or 'lab' */
  /* the keyboard shortcuts: { id, name, key, where } for each, with its usual key */
  keys: ipcRenderer.sendSync('keys'),
  /* a choice in the settings that the other frame made */
  onStored: listen('store:changed'),
  /* a file with the notes, labs and settings, and back from one. Each answers with null when no file was chosen */
  backup: () => ipcRenderer.invoke('backup'),
  restore: () => ipcRenderer.invoke('restore'),
  place: (name) => ipcRenderer.send('place', name),
  /* whether a graphics card draws the page */
  gpu: () => ipcRenderer.invoke('gpu'),
  saveFile: (name, bytes) => ipcRenderer.invoke('save-file', name, bytes),
  savePDF: (name) => ipcRenderer.invoke('save-pdf', name),
  read: (path, from, to) => ipcRenderer.invoke('library:read', path, from, to),
  ai: {
    status: () => ipcRenderer.invoke('ai:status'),
    setService: (service) => ipcRenderer.invoke('ai:set-service', service),
    setKey: (service, key) => ipcRenderer.invoke('ai:set-key', service, key),
    /* what one month may cost, in dollars or tokens. null for no limit */
    setLimit: (service, limit) => ipcRenderer.invoke('ai:set-limit', service, limit),
    /* what was sent with the last question */
    last: () => ipcRenderer.invoke('ai:last'),
    clearKey: (service) => ipcRenderer.invoke('ai:clear-key', service),
    setModel: (service, model) => ipcRenderer.invoke('ai:set-model', service, model),
    ask: (id, request) => ipcRenderer.invoke('ai:ask', id, request),
    cancel: (id) => ipcRenderer.send('ai:cancel', id),
    toolResult: (callId, result) => ipcRenderer.send('ai:tool-result', callId, result),
    onEvent: listen('ai:event'),
    /* the model on this computer */
    download: () => ipcRenderer.send('ai:download'),
    pause: () => ipcRenderer.send('ai:pause'),
    remove: () => ipcRenderer.invoke('ai:remove'),
    onStatus: listen('ai:status'),
  },
  updates: {
    status: () => ipcRenderer.invoke('updates:status'),
    check: () => ipcRenderer.send('updates:check'),
    install: () => ipcRenderer.send('updates:install'),
    onStatus: listen('updates:status'),
  },
  openKeyPage: (service) => ipcRenderer.send('open-key-page', service),
  /* the tutorial, over the page. 'tour' starts the short one at once */
  learn: (how) => ipcRenderer.send('learn', how === 'tour' ? 'tour' : ''),
  /* usage data, which is only collected if the reader agrees, and feedback */
  share: {
    status: () => ipcRenderer.invoke('share:status'),
    answer: (answer) => ipcRenderer.invoke('share:answer', answer),
    /* one more use of a feature. Its name is one of FEATURES in reports.js */
    count: (name) => ipcRenderer.send('share:count', name),
    /* what goes along with a bug report */
    details: () => ipcRenderer.invoke('share:details'),
    /* 'ok', 'refused', 'busy' or 'offline' */
    feedback: (feedback) => ipcRenderer.invoke('share:feedback', feedback),
  },
  quit: () => ipcRenderer.send('quit'),
  /* what: 'minimize' or 'maximize'. onState hears whether the window fills the screen */
  window: { act: (what) => ipcRenderer.send('window', what), onState: listen('window:state') },
  /* what was on the screen before the window was replaced, or null */
  resume: () => ipcRenderer.invoke('resume'),
  onCommand: listen('command'),
});
