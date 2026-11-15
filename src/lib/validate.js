const { z } = require('zod');
const { parseNumber } = require('./format');

const text = (max = 2000) => z.string().trim().max(max, 'Der Text ist zu lang.').default('');
const required = (label, max = 200) =>
  z
    .string({ error: `${label} ist ein Pflichtfeld.` })
    .trim()
    .min(1, `${label} ist ein Pflichtfeld.`)
    .max(max, 'Der Text ist zu lang.');

const isoDate = z
  .string()
  .trim()
  .default('')
  .transform((s) => (s === '' ? null : s))
  .refine((s) => s === null || (/^\d{4}-\d{2}-\d{2}$/.test(s) && !Number.isNaN(Date.parse(s))), {
    message: 'Bitte ein gültiges Datum eingeben.',
  });

const number = (min = 0) =>
  z
    .string()
    .default('')
    .transform((s) => parseNumber(s))
    .refine((n) => n === null || (!Number.isNaN(n) && n >= min), {
      message: 'Bitte eine gültige Zahl eingeben (z. B. 1.250,50).',
    });

// Gibt { data } oder { errors: {feld: meldung}, values } zurück.
function parseForm(schema, body) {
  const res = schema.safeParse(body ?? {});
  if (res.success) return { data: res.data };
  const errors = {};
  for (const issue of res.error.issues) {
    const key = issue.path[0] ?? '_';
    if (!errors[key]) errors[key] = issue.message;
  }
  return { errors, values: body ?? {} };
}

module.exports = { z, text, required, isoDate, number, parseForm };
