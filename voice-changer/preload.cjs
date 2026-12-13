// The only bridge between the page and the computer: install the cable, open a website.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('golosilka', {
  desktop: true,
  installCable: () => ipcRenderer.invoke('cable:install'),
  openExternal: (url) => ipcRenderer.invoke('open-external', url),
  openMicSettings: () => ipcRenderer.invoke('open-mic-settings'),
});
