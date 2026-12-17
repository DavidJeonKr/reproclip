const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('recorder', {
  onBegin(callback) { ipcRenderer.once('begin', (_, options) => callback(options)) },
  onStop(callback) { ipcRenderer.once('stop', () => callback()) },
  onIndicator(callback) { ipcRenderer.on('indicator', (_, event) => callback(event)) },
  started: () => ipcRenderer.send('started'),
  chunk: bytes => ipcRenderer.invoke('chunk', bytes),
  finished: message => ipcRenderer.send('finished', message)
})
