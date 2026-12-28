/* The only things the page can ask the main process to do. */
const { contextBridge, ipcRenderer } = require('electron');

const listen = (channel) => (handler) => ipcRenderer.on(channel, (_event, value) => handler(value));

contextBridge.exposeInMainWorld('Fermat', {
  store: {
    load: () => ipcRenderer.sendSync('store:load'),
    set: (key, json) => ipcRenderer.send('store:set', key, json),
  },
  library: {
    list: () => ipcRenderer.invoke('library:list'),
    pickFolder: () => ipcRenderer.invoke('library:pick-folder'),
    pickBook: () => ipcRenderer.invoke('library:pick-book'),
    addBook: (to) => ipcRenderer.invoke('library:add-book', to),
    renameFolder: (id, name) => ipcRenderer.invoke('library:rename-folder', id, name),
    openFolder: (id) => ipcRenderer.invoke('library:open-folder', id),
    removeFolder: (id) => ipcRenderer.invoke('library:remove-folder', id),
    removeBook: (from, book) => ipcRenderer.invoke('library:remove-book', from, book),
    moveBook: (from, book, to) => ipcRenderer.invoke('library:move-book', from, book, to),
    undo: () => ipcRenderer.invoke('library:undo'),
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
