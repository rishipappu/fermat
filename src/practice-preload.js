/* The page of the tutorial. It can say which lessons are finished, and close. It has no way to the books, labs, notes, settings
   or keys, so a mistake in the tutorial cannot reach them. */
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('Words', ipcRenderer.sendSync('words'));
contextBridge.exposeInMainWorld('Practice', {
  start: ipcRenderer.sendSync('practice:start'),
  finished: (lessons) => ipcRenderer.send('practice:finished', lessons),
  toured: () => ipcRenderer.send('practice:toured'),
  place: (name) => ipcRenderer.send('practice:place', name),
  onCommand: (handler) => ipcRenderer.on('command', (_event, name) => handler(name)),
  close: () => ipcRenderer.send('practice:close'),
  quit: () => ipcRenderer.send('practice:quit'),
  act: (what) => ipcRenderer.send('practice:window', what),
  onState: (handler) => ipcRenderer.on('window:state', (_event, state) => handler(state)),
});
