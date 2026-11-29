// Export und Import einzelner Projekte (*.plprojekt), Fachlogik in services/transfer.js
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const crypto = require('node:crypto');
const express = require('express');
const transfer = require('../services/transfer');
const { setCookie } = require('../middleware/context');

const router = express.Router();

router.param('uid', (req, res, next, uid) => {
  if (!req.projects.isUid(uid)) return next('route');
  return next();
});

// Token der Zwischenablage (16 Hexzeichen), alles andere ist 404
router.param('token', (req, res, next, token) => {
  if (!/^[0-9a-f]{16}$/.test(token)) return next('route');
  return next();
});

router.get('/projekte/:uid/export', (req, res, next) => {
  const db = req.projects.get(req.params.uid);
  const row = db && db.prepare('SELECT name FROM projects ORDER BY id LIMIT 1').get();
  if (!row) return next();
  const tmp = path.join(os.tmpdir(), `pl-export-${crypto.randomBytes(8).toString('hex')}.db`);
  transfer.exportProject(db, tmp, { user: req.user });
  res.set('Cache-Control', 'no-store');
  return res.download(tmp, transfer.exportFileName(row.name), (err) => {
    fs.rmSync(tmp, { force: true });
    if (err && !res.headersSent) next(err);
  });
});

// Upload (roh als application/octet-stream, per public/js/app.js): prüfen und zwischenlagern
router.post(
  '/projekte/import',
  express.raw({ type: 'application/octet-stream', limit: transfer.MAX_BYTES }),
  (req, res) => {
    if (!Buffer.isBuffer(req.body)) {
      return res.status(415).json({
        error: 'Bitte wählen Sie die Datei über die Schaltfläche „Importieren“ aus.',
      });
    }
    try {
      const token = transfer.stage(req.projects, req.body);
      return res.json({ location: `/projekte/import/${token}` });
    } catch (err) {
      if (!err.publicMessage) throw err;
      return res.status(err.status || 422).json({ error: err.publicMessage });
    }
  },
);

router.get('/projekte/import/:token', (req, res, next) => {
  let info;
  try {
    info = transfer.preview(req.projects, req.params.token);
  } catch (err) {
    if (!err.publicMessage) throw err;
    transfer.discardStaged(req.projects, req.params.token);
    res.flash(err.publicMessage, 'warn');
    return res.redirect('/projekte');
  }
  if (!info) return next();
  return res.render('projekt/import', { title: 'Projekt importieren', info });
});

const DONE = {
  neu: (p) => `Projekt „${p.name}“ importiert.`,
  ueberschreiben: (p) => `Projekt „${p.name}“ mit dem importierten Stand überschrieben.`,
  kopie: (p) => `Projekt „${p.name}“ als Kopie importiert.`,
};

router.post('/projekte/import/:token/abbrechen', (req, res) => {
  transfer.discardStaged(req.projects, req.params.token);
  res.flash('Import abgebrochen. Es wurde nichts verändert.');
  res.redirect('/projekte');
});

router.post('/projekte/import/:token/:mode', (req, res, next) => {
  if (!Object.hasOwn(DONE, req.params.mode)) return next();
  let result;
  try {
    result = transfer.commit(req.projects, req.params.token, req.params.mode, {
      backupDir: req.app.locals.config?.backupDir,
    });
  } catch (err) {
    if (!err.publicMessage) throw err;
    res.flash(err.publicMessage, 'warn');
    return res.redirect('/projekte');
  }
  const { uid, backup, project } = result;
  let message = DONE[req.params.mode](project);
  if (backup) message += ` Der vorherige Stand ist gesichert (${path.basename(backup)}).`;
  res.flash(message);
  if (project.archived_at) return res.redirect('/projekte');
  setCookie(res, 'pid', uid);
  return res.redirect('/');
});

module.exports = router;
