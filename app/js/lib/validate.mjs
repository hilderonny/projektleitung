// Formularprüfung ohne Bibliothek: ein Schema ist ein Objekt { feld: prüfer }. Ein Prüfer erhält den
// Rohwert (meist Text aus dem Formular) und liefert { value } oder { error }.
import { parseNumber } from './format.mjs';

const str = (raw) => (raw === null || raw === undefined ? '' : String(raw)).trim();

export const text =
  (max = 2000) =>
  (raw) => {
    const s = str(raw);
    return s.length > max ? { error: 'Der Text ist zu lang.' } : { value: s || null };
  };

export const required =
  (label, max = 200) =>
  (raw) => {
    const s = str(raw);
    if (!s) return { error: `${label} ist ein Pflichtfeld.` };
    return s.length > max ? { error: 'Der Text ist zu lang.' } : { value: s };
  };

const validDate = (s) => /^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s));

export const isoDate = (raw) => {
  const s = str(raw);
  if (!s) return { value: null };
  return validDate(s) ? { value: s } : { error: 'Bitte ein gültiges Datum eingeben.' };
};

export const requiredDate =
  (label = 'Das Datum') =>
  (raw) => {
    const r = isoDate(raw);
    if (r.error) return r;
    return r.value === null ? { error: `${label} ist ein Pflichtfeld.` } : r;
  };

export const number =
  (min = 0) =>
  (raw) => {
    const n = typeof raw === 'number' ? raw : parseNumber(str(raw));
    if (n === null) return { value: null };
    if (Number.isNaN(n) || n < min)
      return { error: 'Bitte eine gültige Zahl eingeben (z. B. 1.250,50).' };
    return { value: n };
  };

export const integer =
  (min = 0, max = Number.MAX_SAFE_INTEGER) =>
  (raw) => {
    const r = number(min)(raw);
    if (r.error || r.value === null) return r;
    if (!Number.isInteger(r.value) || r.value > max)
      return { error: `Bitte eine ganze Zahl von ${min} bis ${max} eingeben.` };
    return r;
  };

// Optionaler Verweis auf eine interne ID (leer -> null)
export const optionalId = (raw) => {
  const s = str(raw);
  return { value: /^\d+$/.test(s) ? Number(s) : null };
};

// Auswahlfeld mit festen Werten
export const choice =
  (values, fallback, message = 'Bitte einen gültigen Wert wählen.') =>
  (raw) => {
    const s = str(raw);
    if (!s && fallback !== undefined) return { value: fallback };
    return values.includes(s) ? { value: s } : { error: message };
  };

// Ampel-Überschreibung: leer = automatisch
export const ampelOverride = (raw) => {
  const s = str(raw);
  if (!s) return { value: null };
  return ['gruen', 'gelb', 'rot'].includes(s)
    ? { value: s }
    : { error: 'Bitte eine gültige Ampel wählen.' };
};

export const bool = (raw) => ({ value: raw === true || raw === '1' || raw === 1 ? 1 : 0 });

// Liefert { data } oder { errors: { feld: meldung } }
export function parseForm(schema, values = {}) {
  const data = {};
  const errors = {};
  for (const [key, check] of Object.entries(schema)) {
    const r = check(values[key]);
    if (r.error) errors[key] = r.error;
    else data[key] = r.value;
  }
  return Object.keys(errors).length ? { errors } : { data };
}

// Gespeicherte Werte -> Formularwerte (Zahlen deutsch, null -> '')
export function toFormValues(row, fields) {
  const out = {};
  for (const f of fields) {
    const v = row?.[f];
    out[f] =
      v === null || v === undefined
        ? ''
        : typeof v === 'number' && !f.endsWith('_id')
          ? String(v).replace('.', ',')
          : String(v);
  }
  return out;
}
