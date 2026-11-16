const crypto = require('node:crypto');
const projects = require('../services/projects');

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

// Aktives Projekt bestimmen (Cookie 'pid'), Projektliste für den Umschalter bereitstellen
function projectContext(db) {
  const open = ['/projekte/neu', '/projekte', '/hilfe', '/hilfe/handbuch', '/health'];
  return (req, res, next) => {
    const list = projects.listProjects(db);
    res.locals.projectList = list;
    let current = null;
    const pid = Number(req.cookies.pid);
    if (pid) current = list.find((p) => p.id === pid) || null;
    if (!current) current = list[0] || null;
    req.project = current;
    res.locals.project = current;
    if (current && Number(req.cookies.pid) !== current.id)
      setCookie(res, 'pid', String(current.id));
    if (!current && !open.includes(req.path) && !req.path.startsWith('/projekte/')) {
      return res.redirect('/projekte/neu');
    }
    next();
  };
}

module.exports = { cookiesAndFlash, csrf, projectContext, setCookie, parseCookies };
