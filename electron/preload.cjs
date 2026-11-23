const { contextBridge, ipcRenderer } = require('electron')

contextBridge.exposeInMainWorld('api', {
  getMeta: () => ipcRenderer.invoke('meta'),
  pickImage: () => ipcRenderer.invoke('dialog:pickImage'),
  pickIcon: () => ipcRenderer.invoke('dialog:pickIcon'),
  pickDir: () => ipcRenderer.invoke('dialog:pickDir'),
  generate: (payload) => ipcRenderer.invoke('generate', payload),
  preview: (config) => ipcRenderer.invoke('generate-preview', { config }),
  getSettings: () => ipcRenderer.invoke('settings:get'),
  saveSettings: (s) => ipcRenderer.invoke('settings:save', s),
  showItem: (filePath) => ipcRenderer.invoke('shell:showItem', filePath),
  pickFile: (opts) => ipcRenderer.invoke('dialog:pickFile', opts),
  pickSaveFile: (opts) => ipcRenderer.invoke('dialog:pickSaveFile', opts),
  toolResize: (p) => ipcRenderer.invoke('tool:resize', p),
  toolWatermark: (p) => ipcRenderer.invoke('tool:watermark', p),
  toolVideo: (p) => ipcRenderer.invoke('tool:video', p),
  lanStart: (p) => ipcRenderer.invoke('lan:start', p),
  lanStop: () => ipcRenderer.invoke('lan:stop'),
  lanInfo: () => ipcRenderer.invoke('lan:info')
})
