// Treffer-Markierung ohne unsicheres HTML: erst alles escapen, dann die Platzhalter
// (Steuerzeichen aus FTS5 snippet()/highlight()) in <mark> umwandeln.
const OPEN = '\u0001';
const CLOSE = '\u0002';

const escapeHtml = (s) =>
  String(s ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');

// Eingabe darf selbst keine Platzhalter enthalten (sonst ließe sich Markup einschleusen)
const stripMarkers = (s) =>
  String(s ?? '')
    .split(OPEN)
    .join('')
    .split(CLOSE)
    .join('');

function markHtml(text) {
  return escapeHtml(text).split(OPEN).join('<mark>').split(CLOSE).join('</mark>');
}

module.exports = { OPEN, CLOSE, escapeHtml, stripMarkers, markHtml };
