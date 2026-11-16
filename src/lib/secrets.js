// Warnung bei Eingaben, die wie Passwörter, Token oder Schlüssel aussehen. Die App speichert nur
// Fundorte von Zugängen, keine Zugangsdaten: Das ist ein Hinweis, keine Sperre.

const KEYWORD =
  /\b(passwort|passwörter|password|passwd|kennwort|pwd|pw|pin|token|api[-_ ]?key|apikey|secret|geheimnis|zugangsdaten|credentials)\b\s*(?::|=|→|->|ist|lautet)\s*(\S+)/gi;
// Wer nur beschreibt, wo ein Zugang liegt ("Passwort: im Tresor"), ist in Ordnung.
const PLACE_WORD =
  /^(im|in|bei|beim|auf|siehe|über|per|vom|von|nur|der|die|das|dem|den|liegt|liegen|wird|werden|steht|ist|via|hinterlegt|ablage|tresor|passwortmanager|keepass|vault|1password|bitwarden|admin|ansprechpartner|sicher|geheim|vergeben|auf|am|bitte|beim|erhältlich|n\/a|-|–|—)$/i;
const URL_CREDS = /\b[a-z][a-z0-9+.-]*:\/\/[^\s/:@]+:[^\s/@]+@/i;
const BEARER = /\bBearer\s+[A-Za-z0-9._~+/=-]{16,}/;
const PRIVATE_KEY = /-----BEGIN [A-Z ]*PRIVATE KEY-----/;
const URL = /\b[a-z][a-z0-9+.-]*:\/\/\S+/gi;
// Lange Zeichenkette aus Buchstaben und Ziffern ohne Leerzeichen (typisch für API-Schlüssel)
const TOKENISH =
  /(?<![A-Za-z0-9_-])(?=[A-Za-z0-9_-]*[A-Za-z])(?=[A-Za-z0-9_-]*\d)[A-Za-z0-9_-]{28,}(?![A-Za-z0-9_-])/;

// Liefert true, wenn der Text nach einem Geheimnis aussieht.
function looksLikeSecret(value) {
  const text = String(value ?? '');
  if (!text.trim()) return false;
  if (URL_CREDS.test(text) || BEARER.test(text) || PRIVATE_KEY.test(text)) return true;
  for (const m of text.matchAll(KEYWORD)) {
    const word = m[2].replace(/[.,;:!?)"'„“]+$/g, '');
    if (word.length >= 4 && !PLACE_WORD.test(word)) return true;
  }
  return TOKENISH.test(text.replace(URL, ' '));
}

// fields: [{ label, value }] -> Liste der Feldnamen mit verdächtigem Inhalt
function findSecrets(fields) {
  return fields.filter((f) => looksLikeSecret(f.value)).map((f) => f.label);
}

// Satz für die Warnung (nennt nie den Inhalt selbst)
function warningText(labels) {
  if (!labels.length) return '';
  const list = labels.map((l) => `„${l}“`).join(', ');
  return `Achtung: ${labels.length === 1 ? 'Das Feld' : 'Die Felder'} ${list} ${
    labels.length === 1 ? 'enthält' : 'enthalten'
  } etwas, das wie ein Passwort, Token oder Schlüssel aussieht. Bitte nur notieren, wo der Zugang liegt (z. B. „Passwortmanager, Tresor Projekt“), nicht den Zugang selbst.`;
}

module.exports = { looksLikeSecret, findSecrets, warningText };
