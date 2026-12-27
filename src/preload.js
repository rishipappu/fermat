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
  },
  read: (path, from, to) => ipcRenderer.invoke('library:read', path, from, to),
  ai: {
    status: () => ipcRenderer.invoke('ai:status'),
    setKey: (key) => ipcRenderer.invoke('ai:set-key', key),
    clearKey: () => ipcRenderer.invoke('ai:clear-key'),
    setModel: (model) => ipcRenderer.invoke('ai:set-model', model),
    ask: (id, request) => ipcRenderer.invoke('ai:ask', id, request),
    cancel: (id) => ipcRenderer.send('ai:cancel', id),
    toolResult: (callId, result) => ipcRenderer.send('ai:tool-result', callId, result),
    onEvent: listen('ai:event'),
  },
  openKeyPage: () => ipcRenderer.send('open-key-page'),
  onCommand: listen('command'),
});
