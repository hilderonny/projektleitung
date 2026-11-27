const { z, text, required, isoDate, integer, choice } = require('../lib/validate');
const { nextId } = require('./ids');
const { logChanges, logEvent } = require('./history');
const { stakeholderQuadrant, contactState, QUADRANTS } = require('./status');

const LEVELS = ['H', 'M', 'N'];
const ATTITUDES = ['+', '0', '-'];
const EXPECTATION_STATUS = ['offen', 'in Klärung', 'erfüllt', 'abgelehnt'];

const LABELS = {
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

const stakeholderSchema = z
  .object({
    name: text(200),
    function_area: text(200),
    role: text(200),
    phone: text(50),
    email: text(200).refine((v) => v === '' || /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(v), {
      message: 'Bitte eine gültige E-Mail-Adresse eingeben.',
    }),
    influence: choice(LEVELS, 'M', 'Bitte H, M oder N wählen.'),
    interest: choice(LEVELS, 'M', 'Bitte H, M oder N wählen.'),
    attitude: choice(ATTITUDES, '0', 'Bitte eine Haltung wählen.'),
    expectation: text(2000),
    fear: text(2000),
    strategy: text(200),
    contact_owner: text(200),
    contact_interval_days: integer(1, 365),
  })
  .refine((d) => d.name || d.function_area || d.role, {
    path: ['name'],
    message: 'Bitte mindestens Name, Funktion oder Rolle angeben.',
  });

const contactSchema = z.object({
  contact_date: isoDate.refine((d) => d !== null, { message: 'Bitte ein Datum angeben.' }),
  note: text(1000),
  next_contact: isoDate,
});

const expectationSchema = z.object({
  description: required('Erwartung', 1000),
  response: text(1000),
  status: choice(EXPECTATION_STATUS, 'offen'),
});

// Empfohlene Angaben: Speichern geht ohne sie, fehlende erscheinen unter „Lücken & Hinweise“.
// Dieselbe Liste markiert die Felder im Formular als „empfohlen“ (eine Quelle für beides).
const RECOMMENDED = {
  name: 'Kein Name eingetragen: Wen genau sprechen Sie an?',
  role: 'Keine Rolle im Projekt eingetragen.',
  expectation: 'Keine Kernerwartung erfasst.',
  strategy: 'Keine Strategie festgelegt.',
  contact_owner: 'Niemand ist für den Kontakt verantwortlich.',
};
const recommendedFields = Object.fromEntries(Object.keys(RECOMMENDED).map((k) => [k, true]));

const isEmpty = (v) => v == null || String(v).trim() === '';

// Hinweise zu einem Stakeholder (ohne Kontaktfälligkeit, die kommt aus contactState)
function hints(s) {
  const out = Object.entries(RECOMMENDED)
    .filter(([k]) => isEmpty(s[k]))
    .map(([, msg]) => msg);
  if (s.attitude === '-' && isEmpty(s.fear))
    out.push('Skeptische Haltung, aber keine Befürchtung erfasst.');
  return out;
}

// Anzeigename: Name, sonst Funktion, sonst Rolle, sonst Code
function stakeholderLabel(s) {
  return s.name || s.function_area || s.role || s.code;
}

function enrich(s, today) {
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

// Filter: attitude, quadrant, contact (nur überfällige), q (Textsuche)
function listStakeholders(db, projectId, today, filter = {}) {
  const rows = db
    .prepare(
      `SELECT * FROM stakeholders WHERE project_id = ? AND archived_at IS ${filter.archived ? 'NOT' : ''} NULL`,
    )
    .all(projectId)
    .map((s) => enrich(s, today));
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

function getStakeholder(db, projectId, id, today) {
  const row = db
    .prepare('SELECT * FROM stakeholders WHERE id = ? AND project_id = ?')
    .get(id, projectId);
  return row ? enrich(row, today) : null;
}

// Stakeholder für Auswahllisten (nur aktive)
function stakeholderOptions(db, projectId) {
  return db
    .prepare(`SELECT * FROM stakeholders WHERE project_id = ? AND archived_at IS NULL ORDER BY id`)
    .all(projectId)
    .map((s) => ({ value: s.id, label: `${s.code} ${stakeholderLabel(s)}` }));
}

function groupByQuadrant(list) {
  const out = Object.fromEntries(Object.keys(QUADRANTS).map((k) => [k, []]));
  for (const s of list) out[s.quadrant.key].push(s);
  return out;
}

function createStakeholder(db, projectId, data) {
  return db.transaction(() => {
    const code = nextId(db, projectId, 'S');
    const info = db
      .prepare(
        `INSERT INTO stakeholders (project_id, code, name, function_area, role, phone, email, influence, interest,
           attitude, expectation, fear, strategy, contact_owner, contact_interval_days)
         VALUES (@project_id, @code, @name, @function_area, @role, @phone, @email, @influence, @interest,
           @attitude, @expectation, @fear, @strategy, @contact_owner, @contact_interval_days)`,
      )
      .run({ phone: '', email: '', ...data, project_id: projectId, code });
    const id = Number(info.lastInsertRowid);
    logEvent(db, {
      projectId,
      type: 'stakeholder',
      entityId: id,
      field: 'Stakeholder',
      newValue: 'angelegt',
    });
    return id;
  })();
}

function updateStakeholder(db, projectId, id, data) {
  return db.transaction(() => {
    const before = db
      .prepare('SELECT * FROM stakeholders WHERE id = ? AND project_id = ?')
      .get(id, projectId);
    if (!before) return false;
    const keys = Object.keys(LABELS);
    const sets = keys.map((k) => `${k} = @${k}`).join(', ');
    db.prepare(`UPDATE stakeholders SET ${sets}, updated_at = datetime('now') WHERE id = @id`).run({
      ...Object.fromEntries(keys.map((k) => [k, k in data ? data[k] : before[k]])),
      id,
    });
    logChanges(db, {
      projectId,
      type: 'stakeholder',
      entityId: id,
      before,
      after: data,
      labels: LABELS,
    });
    return true;
  })();
}

function setArchived(db, projectId, id, archived) {
  const info = db
    .prepare(
      `UPDATE stakeholders SET archived_at = ${archived ? "datetime('now')" : 'NULL'}
       WHERE id = ? AND project_id = ?`,
    )
    .run(id, projectId);
  if (info.changes) {
    logEvent(db, {
      projectId,
      type: 'stakeholder',
      entityId: id,
      field: 'Archiv',
      newValue: archived ? 'archiviert' : 'wiederhergestellt',
    });
  }
  return info.changes > 0;
}

// --- Kontaktpflege ---
// Hält einen Kontakt fest und aktualisiert letzten/nächsten Kontakt am Stakeholder.
function addContact(db, projectId, id, d) {
  db.transaction(() => {
    db.prepare(
      `INSERT INTO stakeholder_contacts (project_id, stakeholder_id, contact_date, note)
       VALUES (?, ?, ?, ?)`,
    ).run(projectId, id, d.contact_date, d.note);
    // Ein älterer Kontakt darf den "letzten Kontakt" nicht zurücksetzen
    db.prepare(
      `UPDATE stakeholders SET
         last_contact = CASE WHEN last_contact IS NULL OR last_contact < @date THEN @date ELSE last_contact END,
         next_contact = @next,
         updated_at = datetime('now')
       WHERE id = @id AND project_id = @pid`,
    ).run({ date: d.contact_date, next: d.next_contact, id, pid: projectId });
    logEvent(db, {
      projectId,
      type: 'stakeholder',
      entityId: id,
      field: 'Kontakt',
      newValue: d.contact_date + (d.note ? `: ${d.note}` : ''),
    });
  })();
}

function listContacts(db, id, limit = 20) {
  return db
    .prepare(
      'SELECT * FROM stakeholder_contacts WHERE stakeholder_id = ? ORDER BY contact_date DESC, id DESC LIMIT ?',
    )
    .all(id, limit);
}

// --- Erwartungsmanagement ---
function listExpectations(db, projectId, { stakeholderId, status, archived = false } = {}) {
  const where = ['e.project_id = ?', `e.archived_at IS ${archived ? 'NOT' : ''} NULL`];
  const args = [projectId];
  if (stakeholderId) {
    where.push('e.stakeholder_id = ?');
    args.push(stakeholderId);
  }
  if (status) {
    where.push('e.status = ?');
    args.push(status);
  }
  return db
    .prepare(
      `SELECT e.*, s.code AS s_code, s.name AS s_name, s.function_area AS s_function, s.role AS s_role
       FROM expectations e JOIN stakeholders s ON s.id = e.stakeholder_id
       WHERE ${where.join(' AND ')} ORDER BY e.id DESC`,
    )
    .all(...args)
    .map((e) => ({
      ...e,
      s_label: e.s_name || e.s_function || e.s_role || e.s_code,
    }));
}

function addExpectation(db, projectId, stakeholderId, d) {
  db.transaction(() => {
    db.prepare(
      `INSERT INTO expectations (project_id, stakeholder_id, description, response, status)
       VALUES (?, ?, ?, ?, ?)`,
    ).run(projectId, stakeholderId, d.description, d.response, d.status);
    logEvent(db, {
      projectId,
      type: 'stakeholder',
      entityId: stakeholderId,
      field: 'Erwartung',
      newValue: d.description,
    });
  })();
}

function setExpectationStatus(db, projectId, expectationId, status) {
  if (!EXPECTATION_STATUS.includes(status)) return false;
  const row = db
    .prepare('SELECT * FROM expectations WHERE id = ? AND project_id = ?')
    .get(expectationId, projectId);
  if (!row) return false;
  db.transaction(() => {
    db.prepare("UPDATE expectations SET status = ?, updated_at = datetime('now') WHERE id = ?").run(
      status,
      expectationId,
    );
    logEvent(db, {
      projectId,
      type: 'stakeholder',
      entityId: row.stakeholder_id,
      field: 'Erwartung: Status',
      oldValue: `${row.description} (${row.status})`,
      newValue: status,
    });
  })();
  return true;
}

function updateExpectationResponse(db, projectId, expectationId, response) {
  return (
    db
      .prepare(
        `UPDATE expectations SET response = ?, updated_at = datetime('now')
         WHERE id = ? AND project_id = ?`,
      )
      .run(response, expectationId, projectId).changes > 0
  );
}

function archiveExpectation(db, projectId, expectationId) {
  const row = db
    .prepare('SELECT * FROM expectations WHERE id = ? AND project_id = ?')
    .get(expectationId, projectId);
  if (!row) return null;
  db.prepare("UPDATE expectations SET archived_at = datetime('now') WHERE id = ?").run(
    expectationId,
  );
  logEvent(db, {
    projectId,
    type: 'stakeholder',
    entityId: row.stakeholder_id,
    field: 'Erwartung entfernt',
    oldValue: row.description,
  });
  return row;
}

module.exports = {
  RECOMMENDED,
  recommendedFields,
  hints,
  LEVELS,
  ATTITUDES,
  EXPECTATION_STATUS,
  stakeholderSchema,
  contactSchema,
  expectationSchema,
  stakeholderLabel,
  listStakeholders,
  getStakeholder,
  stakeholderOptions,
  groupByQuadrant,
  createStakeholder,
  updateStakeholder,
  setArchived,
  addContact,
  listContacts,
  listExpectations,
  addExpectation,
  setExpectationStatus,
  updateExpectationResponse,
  archiveExpectation,
};
