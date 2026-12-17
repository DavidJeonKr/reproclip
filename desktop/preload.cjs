const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('repro', {
  get: () => ipcRenderer.invoke('snapshot'),
  action: (name, value) => ipcRenderer.invoke('action', name, value),
  onChange(fn) {
    const listener = (_, state) => fn(state);
    ipcRenderer.on('state', listener);
    return () => ipcRenderer.off('state', listener);
  },
});
