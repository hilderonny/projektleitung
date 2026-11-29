const crypto = require('node:crypto');
const projects = require('../services/projects');
const appsettings = require('../services/appsettings');

function parseCookies(header) {
  const out = {};
  for (const part of (header || '').split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    try {
      out[part.slice(0, i).trim()] = decodeURIComponent(part.slice(i + 1).trim());
    } catch {
      /* kaputtes Cookie ignorieren */
    }
  }
  return out;
}

function setCookie(res, name, value, { maxAgeDays = 365, httpOnly = true } = {}) {
  res.cookie(name, value, {
    sameSite: 'strict',
    httpOnly,
    path: '/',
    maxAge: maxAgeDays * 86400000,
  });
}

// Cookies lesen, Flash-Meldung übernehmen, res.flash() bereitstellen
function cookiesAndFlash(req, res, next) {
  req.cookies = parseCookies(req.headers.cookie);
  res.locals.flash = null;
  if (req.cookies.flash) {
    try {
      res.locals.flash = JSON.parse(req.cookies.flash);
    } catch {
      /* ignorieren */
    }
    res.clearCookie('flash', { path: '/' });
  }
  res.flash = (message, type = 'ok') => {
    setCookie(res, 'flash', JSON.stringify({ message, type }), { maxAgeDays: 0.001 });
  };
  next();
}

// CSRF: Token im Cookie; schreibende Anfragen müssen ihn per Header oder Formularfeld wiederholen.
function csrf(req, res, next) {
  let token = req.cookies.csrf;
  if (!token || !/^[a-f0-9]{64}$/.test(token)) {
    token = crypto.randomBytes(32).toString('hex');
    setCookie(res, 'csrf', token);
  }
  res.locals.csrfToken = token;
  if (['GET', 'HEAD', 'OPTIONS'].includes(req.method)) return next();
  const given = req.get('x-csrf-token') || (req.body && req.body._csrf) || '';
  const a = Buffer.from(String(given));
  const b = Buffer.from(token);
  if (a.length === b.length && crypto.timingSafeEqual(a, b)) return next();
  const err = new Error('Ungültiges Sicherheitstoken (CSRF).');
  err.status = 403;
  err.publicMessage =
    'Die Anfrage konnte nicht bestätigt werden. Bitte die Seite neu laden und es erneut versuchen.';
  return next(err);
}

// Aktives Projekt bestimmen (Cookie 'pid' = UID), Projektliste für den Umschalter bereitstellen.
// req.db ist die Datenbank des aktiven Projekts; req.project hat dort immer die id 1 und zusätzlich die uid.
function projectContext(manager) {
  const open = [
    '/projekte/neu',
    '/projekte',
    '/hilfe',
    '/hilfe/handbuch',
    '/health',
    '/einstellungen',
  ];
  return (req, res, next) => {
    req.projects = manager;
    const list = manager.list();
    res.locals.projectList = list;
    const wanted = manager.isUid(req.cookies.pid) ? req.cookies.pid : null;
    const candidates = [
      ...list.filter((p) => p.uid === wanted),
      ...list.filter((p) => p.uid !== wanted),
    ];
    let current = null;
    for (const entry of candidates) {
      const db = manager.get(entry.uid);
      const row = db && projects.current(db);
      if (row) {
        current = { ...row, uid: entry.uid };
        req.db = db;
        break;
      }
    }
    req.project = current;
    res.locals.project = current;
    if (current && req.cookies.pid !== current.uid) {
      setCookie(res, 'pid', current.uid);
      manager.touchOpened(current.uid);
    }
    if (!current && !open.includes(req.path) && !req.path.startsWith('/projekte/')) {
      return res.redirect('/projekte/neu');
    }
    next();
  };
}

// Bearbeiter dieser Instanz (app.db) für Verlauf und Ausdrucke: req.user = { name, instanceId }
function userContext(manager) {
  return (req, res, next) => {
    req.user = appsettings.currentUser(manager.registry);
    res.locals.user = req.user;
    // Prüfprotokoll: alle Änderungen dieser Anfrage tragen Bearbeiter, Instanz und Herkunft
    manager.setAuditContext({
      actor: req.user.name,
      instance: req.user.instanceId,
      origin: `${req.method} ${req.path}`.slice(0, 200),
    });
    next();
  };
}

// Desktop-Betrieb (desktop/main.js): nur das eigene Fenster kommt herein. Es setzt beim Start das
// Cookie pl_access mit einem Zufallstoken; andere lokale Prozesse kennen es nicht.
const ACCESS_COOKIE = 'pl_access';
function accessGuard(token) {
  const expected = Buffer.from(token);
  return (req, res, next) => {
    const given = Buffer.from(parseCookies(req.headers.cookie)[ACCESS_COOKIE] || '');
    if (given.length === expected.length && crypto.timingSafeEqual(given, expected)) return next();
    return res
      .status(403)
      .type('text')
      .send('Kein Zugriff. Bitte öffnen Sie die Desktop-Anwendung.');
  };
}

module.exports = {
  cookiesAndFlash,
  csrf,
  projectContext,
  userContext,
  setCookie,
  parseCookies,
  accessGuard,
  ACCESS_COOKIE,
};
