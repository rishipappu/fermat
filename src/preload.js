/* The only things the page can ask the main process to do. */
const { contextBridge, ipcRenderer, webUtils } = require('electron');

const listen = (channel) => (handler) => ipcRenderer.on(channel, (_event, value) => handler(value));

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
  read: (path, from, to) => ipcRenderer.invoke('library:read', path, from, to),
  ai: {
    status: () => ipcRenderer.invoke('ai:status'),
    setService: (service) => ipcRenderer.invoke('ai:set-service', service),
    setKey: (service, key) => ipcRenderer.invoke('ai:set-key', service, key),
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
  onCommand: listen('command'),
});
