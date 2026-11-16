// Fehlerseiten: 404, 403 (CSRF), 400/413, 500. Nie Stacktrace im Browser; bei 500 gibt es eine
// Fehler-ID, unter der das Protokoll (LOG_DIR/app.log) die Details enthält.
const crypto = require('node:crypto');

const TEXTS = {
  400: ['Anfrage nicht verständlich', 'Die Anfrage konnte nicht verarbeitet werden.'],
  403: [
    'Aktion nicht bestätigt',
    'Die Anfrage konnte nicht bestätigt werden. Bitte die Seite neu laden und es erneut versuchen.',
  ],
  404: ['Seite nicht gefunden', 'Diese Seite gibt es nicht (mehr).'],
  413: ['Eingabe zu groß', 'Die Eingabe ist zu umfangreich. Bitte kürzen und erneut senden.'],
  500: [
    'Unerwarteter Fehler',
    'Es ist ein Fehler aufgetreten. Deine Daten sind nicht verloren; bereits gespeicherte Änderungen bleiben erhalten.',
  ],
};

const pad = (n) => String(n).padStart(2, '0');
function stamp(d = new Date()) {
  return `${pad(d.getDate())}.${pad(d.getMonth() + 1)}.${d.getFullYear()} ${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`;
}

// Rücksprungziel: nur ein Pfad der eigenen Anwendung (aus dem Referer), sonst die Startseite
function backTarget(req) {
  const ref = req.get('referer');
  if (!ref) return '/';
  try {
    const u = new URL(ref);
    if (u.host !== req.get('host')) return '/';
    return u.pathname + u.search;
  } catch {
    return '/';
  }
}

function describeError(err) {
  let status = Number(err.status || err.statusCode) || 500;
  if (status < 400 || status > 599) status = 500;
  const known = TEXTS[status] || (status >= 500 ? TEXTS[500] : TEXTS[400]);
  // Nur bewusst formulierte Meldungen (publicMessage) erreichen den Browser
  const message = status >= 500 ? known[1] : err.publicMessage || known[1];
  return { status, title: known[0], message };
}

function render(req, res, info) {
  res.set('Cache-Control', 'no-store');
  res.status(info.status);
  if (req.get('hx-request') === 'true') {
    // Teilantwort: Meldung in den Fehlerbereich der Seite, statt eine Vollseite ins Fragment zu setzen
    res.set({ 'HX-Retarget': '#htmx-error', 'HX-Reswap': 'innerHTML' });
    return res.render('partials/_error_fragment', info, (e, html) =>
      e ? res.type('text').send(info.message) : res.send(html),
    );
  }
  return res.render('error', info, (e, html) =>
    e ? res.type('text').send(`${info.title}: ${info.message}`) : res.send(html),
  );
}

function notFoundHandler(req, res) {
  const [title, message] = TEXTS[404];
  render(req, res, { status: 404, title, message, back: backTarget(req) });
}

function errorHandler(logger) {
  return (err, req, res, _next) => {
    const info = describeError(err);
    info.back = backTarget(req);
    info.time = stamp();
    if (info.status >= 500) {
      info.errorId = `E-${crypto.randomBytes(3).toString('hex').toUpperCase()}`;
      logger?.error(
        `${info.errorId} ${req.method} ${req.originalUrl}: ${err && err.stack ? err.stack : err}`,
      );
    } else {
      logger?.warn(`${req.method} ${req.originalUrl}: ${info.status} ${err && err.message}`);
    }
    if (res.headersSent) return res.end();
    return render(req, res, info);
  };
}

module.exports = { notFoundHandler, errorHandler, describeError };
