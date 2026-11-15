// Formatierungs- und Parsing-Helfer (deutsches Format in der Oberfläche, ISO in der DB).
function formatDate(iso) {
  if (!iso) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(iso);
  return m ? `${m[3]}.${m[2]}.${m[1]}` : String(iso);
}

function formatDateTime(s) {
  if (!s) return '';
  const m = /^(\d{4})-(\d{2})-(\d{2})[ T](\d{2}):(\d{2})/.exec(s);
  return m ? `${m[3]}.${m[2]}.${m[1]} ${m[4]}:${m[5]}` : formatDate(s);
}

function formatNumber(n, digits = 2) {
  if (n === null || n === undefined || n === '') return '';
  return Number(n).toLocaleString('de-DE', {
    minimumFractionDigits: 0,
    maximumFractionDigits: digits,
  });
}

// "1.234,5" -> 1234.5 ; leer -> null ; ungültig -> NaN
function parseNumber(s) {
  if (s === null || s === undefined) return null;
  const t = String(s).trim().replace(/\s/g, '').replace('€', '');
  if (t === '') return null;
  let normalized;
  if (/^-?\d+(,\d+)?$/.test(t)) normalized = t.replace(',', '.');
  else if (/^-?\d{1,3}(\.\d{3})+(,\d+)?$/.test(t))
    normalized = t.replace(/\./g, '').replace(',', '.');
  else if (/^-?\d+\.\d+$/.test(t))
    normalized = t; // 12.5 als Dezimalpunkt akzeptieren
  else return NaN;
  const n = Number(normalized);
  return Number.isFinite(n) ? n : NaN;
}

function todayIso(now = new Date()) {
  const p = (n) => String(n).padStart(2, '0');
  return `${now.getFullYear()}-${p(now.getMonth() + 1)}-${p(now.getDate())}`;
}

function addDays(iso, days) {
  const d = new Date(`${iso}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

function diffDays(fromIso, toIso) {
  return Math.round(
    (Date.parse(`${toIso}T00:00:00Z`) - Date.parse(`${fromIso}T00:00:00Z`)) / 86400000,
  );
}

module.exports = {
  formatDate,
  formatDateTime,
  formatNumber,
  parseNumber,
  todayIso,
  addDays,
  diffDays,
};
