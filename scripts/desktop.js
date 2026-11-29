// npm run desktop [-- <datei.js>]: Electron starten (Standard: desktop/main.js über "main").
// ELECTRON_RUN_AS_NODE (z. B. im VS-Code-Terminal gesetzt) ließe Electron als reines Node laufen.
const { spawn } = require('node:child_process');
const path = require('node:path');
const electron = require('electron');

const env = { ...process.env };
delete env.ELECTRON_RUN_AS_NODE;
const args = process.argv.slice(2);
const child = spawn(electron, args.length ? args : [path.join(__dirname, '..')], {
  stdio: 'inherit',
  env,
});
child.on('exit', (code) => process.exit(code ?? 0));
