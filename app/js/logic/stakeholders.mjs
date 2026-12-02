// Stakeholder (S-01) mit Kontaktprotokoll und Erwartungen
import { text, required, isoDate, requiredDate, integer, choice } from '../lib/validate.mjs';
import { stakeholderQuadrant, contactState, QUADRANTS } from './status.mjs';

export const LEVELS = ['H', 'M', 'N'];
export const ATTITUDES = ['+', '0', '-'];
export const EXPECTATION_STATUS = ['offen', 'in Klärung', 'erfüllt', 'abgelehnt'];

export const LABELS = {
  name: 'Name',
  function_area: 'Funktion / Bereich',
  role: 'Rolle im Projekt',
  phone: 'Telefon',
  email: 'E-Mail',
  influence: 'Einfluss',
  interest: 'Interesse',
  attitude: 'Haltung',
  expectation: 'Kernerwartung',
  fear: 'Befürchtung',
  strategy: 'Strategie',
  contact_owner: 'Kontaktverantwortlich',
  contact_interval_days: 'Kontaktintervall (Tage)',
};
export const FIELDS = Object.keys(LABELS);

const email = (raw) => {
  const r = text(200)(raw);
  if (r.value && !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(r.value))
    return { error: 'Bitte eine gültige E-Mail-Adresse eingeben.' };
  return r;
};

export const stakeholderSchema = {
  name: text(200),
  function_area: text(200),
  role: text(200),
  phone: text(50),
  email,
  influence: choice(LEVELS, 'M', 'Bitte H, M oder N wählen.'),
  interest: choice(LEVELS, 'M', 'Bitte H, M oder N wählen.'),
  attitude: choice(ATTITUDES, '0', 'Bitte eine Haltung wählen.'),
  expectation: text(2000),
  fear: text(2000),
  strategy: text(200),
  contact_owner: text(200),
  contact_interval_days: integer(1, 365),
};

export function validateStakeholder(d) {
  if (!d.name && !d.function_area && !d.role)
    return { name: 'Bitte mindestens Name, Funktion oder Rolle angeben.' };
  return null;
}

export const contactSchema = {
  contact_date: requiredDate('Das Datum'),
  note: text(1000),
  next_contact: isoDate,
};

export const expectationSchema = {
  description: required('Erwartung', 1000),
  response: text(1000),
  status: choice(EXPECTATION_STATUS, 'offen'),
};

// Empfohlene Angaben (eine Quelle für Hinweise und Formularmarkierung)
export const RECOMMENDED = {
  name: 'Kein Name eingetragen: Wen genau sprechen Sie an?',
  role: 'Keine Rolle im Projekt eingetragen.',
  expectation: 'Keine Kernerwartung erfasst.',
  strategy: 'Keine Strategie festgelegt.',
  contact_owner: 'Niemand ist für den Kontakt verantwortlich.',
};

const isEmpty = (v) => v == null || String(v).trim() === '';

export function hints(s) {
  const out = Object.entries(RECOMMENDED)
    .filter(([k]) => isEmpty(s[k]))
    .map(([, msg]) => msg);
  if (s.attitude === '-' && isEmpty(s.fear))
    out.push('Skeptische Haltung, aber keine Befürchtung erfasst.');
  return out;
}

// Anzeigename: Name, sonst Funktion, sonst Rolle, sonst Code
export function stakeholderLabel(s) {
  return s.name || s.function_area || s.role || s.code;
}

export function enrich(s, today) {
  const quadrant = stakeholderQuadrant(s);
  return {
    ...s,
    label: stakeholderLabel(s),
    quadrant,
    contact: contactState(s, quadrant, today),
    hints: hints(s),
  };
}

const LEVEL_ORDER = { H: 0, M: 1, N: 2 };
const ATTITUDE_ORDER = { '-': 0, 0: 1, '+': 2 };
const CONTACT_ORDER = { ueberfaellig: 0, bald: 1, unbekannt: 2, ok: 3 };
const codeNum = (s) => Number(String(s.code).replace(/\D/g, '')) || 0;
const SORTS = {
  code: (a, b) => codeNum(a) - codeNum(b),
  name: (a, b) => a.label.localeCompare(b.label, 'de'),
  influence: (a, b) => LEVEL_ORDER[a.influence] - LEVEL_ORDER[b.influence],
  interest: (a, b) => LEVEL_ORDER[a.interest] - LEVEL_ORDER[b.interest],
  attitude: (a, b) => ATTITUDE_ORDER[a.attitude] - ATTITUDE_ORDER[b.attitude],
  contact: (a, b) => CONTACT_ORDER[a.contact.state] - CONTACT_ORDER[b.contact.state],
};

// Filter: attitude, quadrant, contact (nur überfällige), q (Textsuche), archived, sort, dir
export function list(store, today, filter = {}) {
  const rows = (
    filter.archived ? store.archived('stakeholders') : store.active('stakeholders')
  ).map((s) => enrich(s, today));
  const q = (filter.q || '').toLowerCase();
  const out = rows.filter(
    (s) =>
      (!filter.attitude || s.attitude === filter.attitude) &&
      (!filter.quadrant || s.quadrant.key === filter.quadrant) &&
      (!filter.contact || s.contact.state === 'ueberfaellig') &&
      (!q ||
        [s.code, s.name, s.function_area, s.role, s.expectation, s.strategy]
          .join(' ')
          .toLowerCase()
          .includes(q)),
  );
  const cmp = SORTS[filter.sort] || SORTS.code;
  out.sort((a, b) => (cmp(a, b) || codeNum(a) - codeNum(b)) * (filter.dir === 'desc' ? -1 : 1));
  return out;
}

export function get(store, id, today) {
  const row = store.get('stakeholders', id);
  return row ? enrich(row, today) : null;
}

// Für Auswahllisten (nur aktive); mit leerem Eintrag vorneweg
export function options(store, { empty = '– niemand –' } = {}) {
  const list = store
    .active('stakeholders')
    .map((s) => ({ value: String(s.id), label: `${s.code} ${stakeholderLabel(s)}` }));
  return empty === null ? list : [{ value: '', label: empty }, ...list];
}

// Map id -> Anzeigename aller Stakeholder (auch archivierte, für Listen)
export function personMap(store) {
  return new Map(store.all('stakeholders').map((s) => [s.id, stakeholderLabel(s)]));
}

export function groupByQuadrant(list) {
  const out = Object.fromEntries(Object.keys(QUADRANTS).map((k) => [k, []]));
  for (const s of list) out[s.quadrant.key].push(s);
  return out;
}

export function create(store, data) {
  return store.action('Stakeholder anlegen', () => {
    const code = `S-${String(store.nextNumber('S')).padStart(2, '0')}`;
    return store.insert('stakeholders', { phone: null, email: null, ...data, code }).id;
  });
}

export function update(store, id, data) {
  return store.action('Stakeholder bearbeiten', () =>
    store.update(
      'stakeholders',
      id,
      Object.fromEntries(FIELDS.filter((k) => k in data).map((k) => [k, data[k]])),
    ),
  );
}

export function setArchived(store, id, archived) {
  store.action(archived ? 'Stakeholder archivieren' : 'Stakeholder wiederherstellen', () =>
    store.archive('stakeholders', id, archived),
  );
}

// Hält einen Kontakt fest und aktualisiert letzten/nächsten Kontakt am Stakeholder.
export function addContact(store, id, d) {
  store.action('Kontakt festhalten', () => {
    store.insert('stakeholder_contacts', {
      stakeholder_id: id,
      contact_date: d.contact_date,
      note: d.note,
    });
    const s = store.get('stakeholders', id);
    // Ein älterer Kontakt darf den "letzten Kontakt" nicht zurücksetzen
    const last =
      !s.last_contact || s.last_contact < d.contact_date ? d.contact_date : s.last_contact;
    store.update('stakeholders', id, { last_contact: last, next_contact: d.next_contact });
  });
}

export function listContacts(store, id, limit = 20) {
  return store
    .where('stakeholder_contacts', (c) => c.stakeholder_id === id)
    .sort((a, b) => b.contact_date.localeCompare(a.contact_date) || b.id - a.id)
    .slice(0, limit);
}

export function listExpectations(store, { stakeholderId, status, archived = false } = {}) {
  return store
    .where(
      'expectations',
      (e) =>
        Boolean(e.archived_at) === archived &&
        (!stakeholderId || e.stakeholder_id === stakeholderId) &&
        (!status || e.status === status),
    )
    .map((e) => {
      const s = store.get('stakeholders', e.stakeholder_id) || {};
      return { ...e, s_code: s.code, s_label: stakeholderLabel(s) };
    })
    .sort((a, b) => b.id - a.id);
}

export function addExpectation(store, stakeholderId, d) {
  store.action('Erwartung hinzufügen', () =>
    store.insert('expectations', { stakeholder_id: stakeholderId, ...d }),
  );
}

export function setExpectationStatus(store, id, status) {
  if (!EXPECTATION_STATUS.includes(status)) return false;
  if (!store.get('expectations', id)) return false;
  store.action('Erwartung: Status ändern', () => store.update('expectations', id, { status }));
  return true;
}

export function updateExpectationResponse(store, id, response) {
  store.action('Erwartung: Antwort ändern', () => store.update('expectations', id, { response }));
}

export function archiveExpectation(store, id) {
  store.action('Erwartung entfernen', () => store.archive('expectations', id));
}
