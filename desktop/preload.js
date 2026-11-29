// Preload des Hauptfensters (Sandbox): stellt der Seite nur die Druckvorschau bereit.
// public/js/app.js ruft window.plDesktop.print() statt window.print(), wenn vorhanden.
const { contextBridge, ipcRenderer } = require('electron');

contextBridge.exposeInMainWorld('plDesktop', {
  print: () => ipcRenderer.send('pl:print-preview'),
});
