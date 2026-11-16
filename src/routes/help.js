// Hilfe: Einstiegsseite und Benutzerhandbuch (docs/benutzerhandbuch.md, serverseitig gerendert).
const fs = require('node:fs');
const path = require('node:path');
const express = require('express');
const { renderMarkdown } = require('../lib/markdown');
const { MODULE_PURPOSE, CONCEPTS } = require('../help');

const router = express.Router();
const MANUAL = path.join(__dirname, '..', '..', 'docs', 'benutzerhandbuch.md');

// Gerendertes Handbuch, neu gelesen, wenn sich die Datei ändert
let cache = { mtime: 0, rendered: null };
function manual() {
  const stat = fs.statSync(MANUAL);
  if (!cache.rendered || stat.mtimeMs !== cache.mtime) {
    cache = { mtime: stat.mtimeMs, rendered: renderMarkdown(fs.readFileSync(MANUAL, 'utf8')) };
  }
  return cache.rendered;
}

router.get('/hilfe', (req, res) => {
  res.render('hilfe', { title: 'Hilfe', purpose: MODULE_PURPOSE, concepts: CONCEPTS });
});

router.get('/hilfe/handbuch', (req, res, next) => {
  let rendered;
  try {
    rendered = manual();
  } catch (err) {
    if (err.code !== 'ENOENT') return next(err);
    const e = new Error('Das Benutzerhandbuch fehlt.');
    e.status = 404;
    e.publicMessage = 'Die Datei docs/benutzerhandbuch.md wurde nicht gefunden.';
    return next(e);
  }
  res.render('hilfe-handbuch', {
    title: 'Benutzerhandbuch',
    html: rendered.html,
    toc: rendered.toc,
  });
});

module.exports = router;
