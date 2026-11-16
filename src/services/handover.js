// Einarbeitung und Vertretung: Übergabeprotokoll (handover), Fundorte von Zugängen (access_notes)
// und die automatisch zusammengestellte Übersicht. Keine Zugangsdaten speichern: nur Fundorte.
const { z, text, required, isoDate } = require('../lib/validate');
const { addDays } = require('../lib/format');
const { findSecrets } = require('../lib/secrets');
const { logEvent, logChanges } = require('./history');
const cockpit = require('./cockpit');
const comm = require('./comm');
const { lastCompletedOn } = require('./reviewlog');

// ---------- Übergabeprotokoll ----------
const HANDOVER_LABELS = {
  period_from: 'Vertretung von',
  period_to: 'Vertretung bis',
  handed_over_on: 'Übergeben am',
  deputy: 'Vertretung',
  emergency_contact: 'Erreichbarkeit im Notfall',
  status_date: 'Stand des Projektstatus',
  special_notes: 'Besonders beachten',
  commitments: 'Offene Zusagen und Besonderheiten',
  confirmation: 'Bestätigung Vertretung',
};

const handoverSchema = z
  .object({
    period_from: isoDate,
    period_to: isoDate,
    handed_over_on: isoDate,
    deputy: text(200),
    emergency_contact: text(500),
    status_date: isoDate,
    special_notes: text(4000),
    commitments: text(4000),
    confirmation: text(500),
  })
  .refine((d) => !d.period_from || !d.period_to || d.period_from <= d.period_to, {
    path: ['period_to'],
    message: 'Das Ende der Vertretung liegt vor dem Beginn.',
  });

// ---------- Fundorte von Zugängen ----------
const ACCESS_LABELS = {
  system: 'System',
  location: 'Fundort',
  contact: 'Zugang über / Ansprechpartner',
  notes: 'Hinweise',
};

const accessSchema = z.object({
  system: required('Das System', 200),
  location: text(500),
  contact: text(300),
  notes: text(1000),
});

const secretsIn = (data, labels) =>
  findSecrets(Object.keys(labels).map((k) => ({ label: labels[k], value: data[k] })));

const handoverSecrets = (data) => secretsIn(data, HANDOVER_LABELS);
const accessSecrets = (data) => secretsIn(data, ACCESS_LABELS);

const getHandover = (db, projectId, id) =>
  db.prepare('SELECT * FROM handover WHERE id = ? AND project_id = ?').get(id, projectId);
const getAccess = (db, projectId, id) =>
  db.prepare('SELECT * FROM access_notes WHERE id = ? AND project_id = ?').get(id, projectId);

function listHandovers(db, projectId, { archived = false } = {}) {
  return db
    .prepare(
      `SELECT * FROM handover WHERE project_id = ? AND archived_at IS ${archived ? 'NOT' : ''} NULL
       ORDER BY COALESCE(handed_over_on, period_from, created_at) DESC, id DESC`,
    )
    .all(projectId)
    .map((h) => ({ ...h, secrets: handoverSecrets(h) }));
}

function listAccess(db, projectId, { archived = false } = {}) {
  return db
    .prepare(
      `SELECT * FROM access_notes WHERE project_id = ? AND archived_at IS ${archived ? 'NOT' : ''} NULL
       ORDER BY system COLLATE NOCASE, id`,
    )
    .all(projectId)
    .map((a) => ({ ...a, secrets: accessSecrets(a) }));
}

function createHandover(db, projectId, data) {
  return db.transaction(() => {
    const info = db
      .prepare(
        `INSERT INTO handover (project_id, period_from, period_to, handed_over_on, deputy,
           emergency_contact, status_date, special_notes, commitments, confirmation)
         VALUES (@project_id, @period_from, @period_to, @handed_over_on, @deputy,
           @emergency_contact, @status_date, @special_notes, @commitments, @confirmation)`,
      )
      .run({
        project_id: projectId,
        ...Object.fromEntries(Object.keys(HANDOVER_LABELS).map((k) => [k, data[k] ?? null])),
      });
    const id = Number(info.lastInsertRowid);
    logEvent(db, {
      projectId,
      type: 'handover',
      entityId: id,
      field: 'Übergabe',
      newValue: 'angelegt',
    });
    return id;
  })();
}

function updateHandover(db, projectId, id, data) {
  const before = getHandover(db, projectId, id);
  if (!before) return false;
  db.transaction(() => {
    const cols = Object.keys(HANDOVER_LABELS);
    db.prepare(
      `UPDATE handover SET ${cols.map((c) => `${c} = @${c}`).join(', ')}, updated_at = datetime('now')
       WHERE id = @id AND project_id = @project_id`,
    ).run({
      id,
      project_id: projectId,
      ...Object.fromEntries(cols.map((k) => [k, data[k] ?? null])),
    });
    logChanges(db, {
      projectId,
      type: 'handover',
      entityId: id,
      before,
      after: Object.fromEntries(cols.map((k) => [k, data[k] ?? null])),
      labels: HANDOVER_LABELS,
    });
  })();
  return true;
}

function createAccess(db, projectId, data) {
  return db.transaction(() => {
    const info = db
      .prepare(
        `INSERT INTO access_notes (project_id, system, location, contact, notes)
         VALUES (?, ?, ?, ?, ?)`,
      )
      .run(projectId, data.system, data.location, data.contact, data.notes);
    const id = Number(info.lastInsertRowid);
    logEvent(db, {
      projectId,
      type: 'access_note',
      entityId: id,
      field: 'Fundort',
      newValue: 'angelegt',
    });
    return id;
  })();
}

function updateAccess(db, projectId, id, data) {
  const before = getAccess(db, projectId, id);
  if (!before) return false;
  db.transaction(() => {
    db.prepare(
      `UPDATE access_notes SET system = ?, location = ?, contact = ?, notes = ?,
         updated_at = datetime('now') WHERE id = ? AND project_id = ?`,
    ).run(data.system, data.location, data.contact, data.notes, id, projectId);
    logChanges(db, {
      projectId,
      type: 'access_note',
      entityId: id,
      before,
      after: data,
      labels: ACCESS_LABELS,
    });
  })();
  return true;
}

function setArchived(table, type) {
  return (db, projectId, id, archived) => {
    const info = db
      .prepare(
        `UPDATE ${table} SET archived_at = ${archived ? "datetime('now')" : 'NULL'}
         WHERE id = ? AND project_id = ?`,
      )
      .run(id, projectId);
    if (info.changes)
      logEvent(db, {
        projectId,
        type,
        entityId: id,
        field: 'Archiv',
        newValue: archived ? 'archiviert' : 'wiederhergestellt',
      });
    return info.changes > 0;
  };
}
const setHandoverArchived = setArchived('handover', 'handover');
const setAccessArchived = setArchived('access_notes', 'access_note');

// ---------- Übersicht ----------
const DAY_RANGE = 28;

// Lesereihenfolge (Handbuch VERTRETUNG.md, Abschnitt 1) mit Seiten der App
const READING = [
  { n: 1, title: 'Startseite (Projektstand)', url: '/', purpose: 'Wo stehen wir?', min: 5 },
  {
    n: 2,
    title: 'Projektauftrag',
    url: '/projekt',
    purpose: 'Was ist das Ziel, was der Rahmen?',
    min: 10,
  },
  {
    n: 3,
    title: 'Stakeholder',
    url: '/stakeholder',
    purpose: 'Wer ist wichtig, wen muss ich kennen?',
    min: 10,
  },
  {
    n: 4,
    title: 'RAID-Log',
    url: '/raid',
    purpose: 'Was kann schiefgehen, was ist schiefgegangen?',
    min: 15,
  },
  {
    n: 5,
    title: 'Entscheidungen',
    url: '/entscheidungen?ansicht=alle',
    purpose: 'Was wurde warum entschieden?',
    min: 10,
  },
  { n: 6, title: 'Projekttagebuch', url: '/tagebuch', purpose: 'Die letzten 4 Wochen', min: 15 },
  {
    n: 7,
    title: 'Lieferanten',
    url: '/lieferanten',
    purpose: 'Wer liefert was bis wann?',
    min: 10,
  },
  {
    n: 8,
    title: 'Kommunikationsplan',
    url: '/kommunikation/termine',
    purpose: 'Welche Termine und Berichte sind fix?',
    min: 5,
  },
];

// Fälligkeiten der nächsten vier Wochen (und Überfälliges) quer über die Module
function upcoming(g, project, db, today) {
  const until = addDays(today, DAY_RANGE);
  const rows = [];
  const add = (date, kind, code, title, url, who = '') => {
    if (date && date <= until)
      rows.push({ date, kind, code, title, url, who, overdue: date < today });
  };
  for (const t of g.taskRows.filter((t) => t.open))
    add(t.due_date, 'Aufgabe', t.code, t.title, `/aufgaben/${t.id}`, t.responsible);
  for (const m of g.ms.filter((m) => !['abgenommen', 'abgebrochen'].includes(m.status)))
    add(
      m.forecast_date || m.plan_date,
      'Meilenstein',
      m.code,
      m.title,
      `/meilensteine/${m.id}`,
      m.responsible,
    );
  for (const d of g.decRows)
    add(d.due_date, 'Entscheidung', d.code, d.title, `/entscheidungen/${d.id}`, d.decider);
  for (const d of g.deliveryRows.filter((d) => !d.delivered))
    add(d.due_date, 'Lieferung', d.code, d.title, `/lieferungen/${d.id}`, d.supplierName);
  for (const r of g.raidRows.filter((r) => ['dependency', 'issue'].includes(r.type)))
    add(
      r.due_date,
      r.type === 'issue' ? 'Issue' : 'Abhängigkeit',
      r.code,
      r.title,
      `/raid/${r.id}`,
      r.responsible,
    );
  for (const r of comm.dueReports(db, project.id, today))
    add(r.due.dueDate, 'Bericht', r.code, r.title, `/kommunikation/berichte/${r.id}`, r.sender);
  return rows.sort(
    (a, b) => a.date.localeCompare(b.date) || a.code.localeCompare(b.code, 'de', { numeric: true }),
  );
}

// Eskalationswege aus den Stammdaten (Handbuch Abschnitt 6); fehlende Namen bleiben leer
function escalations(g, db, project) {
  const sh = db
    .prepare('SELECT * FROM stakeholders WHERE project_id = ? AND archived_at IS NULL ORDER BY id')
    .all(project.id);
  const named = (re) =>
    sh
      .filter((s) => re.test(`${s.function_area} ${s.role}`))
      .map((s) => s.name || s.function_area || s.role)
      .join(', ');
  const pl = project.manager || '';
  const client = project.client || '';
  const suppliers = g.supplierRows
    .filter((s) => s.stats.open)
    .map((s) => ({
      name: s.name,
      first: s.contact_name || '',
      second: s.escalation_contact || '',
    }));
  return {
    rows: [
      {
        situation: 'Fachliche Blockade im Team',
        first: pl,
        second: client,
        deadline: '2 Arbeitstage',
      },
      {
        situation: 'Lieferant liefert nicht / verspätet sich',
        first: suppliers.length ? 'siehe Lieferanten unten' : '',
        second: client,
        deadline: 'sofort bei Meilensteinbezug',
      },
      {
        situation: 'Sicherheitsvorfall / Ausfall Produktivsystem',
        first: named(/betrieb|security|sicherheit/i),
        second: client,
        deadline: 'sofort',
      },
      {
        situation: 'Budget- oder Umfangsüberschreitung',
        first: client,
        second: named(/lenkung/i),
        deadline: 'vor Zusage',
      },
    ],
    suppliers,
  };
}

// Offene Zusagen: zugesagte Abhängigkeiten, Lieferungen mit Zusage, bewertete Änderungen,
// offene Entscheidungen mit Frist
function commitments(g, latestHandover) {
  const out = [];
  for (const r of g.raidRows.filter((r) => r.type === 'dependency' && r.promised_date))
    out.push({
      kind: 'Abhängigkeit',
      code: r.code,
      title: r.title,
      url: `/raid/${r.id}`,
      note: `zugesagt für ${r.promised_date}`,
      date: r.promised_date,
    });
  for (const d of g.deliveryRows.filter((d) => !d.delivered && d.promised_date))
    out.push({
      kind: 'Lieferung',
      code: d.code,
      title: d.title,
      url: `/lieferungen/${d.id}`,
      note: `${d.supplierName} sagt ${d.promised_date} zu`,
      date: d.promised_date,
    });
  for (const c of g.crRows.filter((c) => c.status === 'bewertet'))
    out.push({
      kind: 'Änderungsantrag',
      code: c.code,
      title: c.title,
      url: `/aenderungen/${c.id}`,
      note: 'bewertet, wartet auf Entscheidung',
      date: null,
    });
  const manual = (latestHandover?.commitments || '')
    .split(/\r?\n/)
    .map((l) => l.replace(/^[-*•]\s*/, '').trim())
    .filter(Boolean);
  return {
    derived: out.sort((a, b) => (a.date || '9999').localeCompare(b.date || '9999')),
    manual,
  };
}

// Automatisch zusammengestellte Übersicht
function overview(db, project, today) {
  const g = cockpit.gather(db, project, today);
  const { ampeln } = cockpit.ampeln(db, project, today, g);
  const handovers = listHandovers(db, project.id);
  const latest = handovers[0] || null;
  const risks = g.raidRows
    .filter((r) => r.type === 'risk')
    .sort((a, b) => (b.value ?? -1) - (a.value ?? -1));
  const nextMs = g.ms
    .filter(
      (m) => !['abgenommen', 'abgebrochen'].includes(m.status) && (m.forecast_date || m.plan_date),
    )
    .sort((a, b) =>
      (a.forecast_date || a.plan_date).localeCompare(b.forecast_date || b.plan_date),
    )[0];
  const urgentDec = g.decRows
    .slice()
    .sort((a, b) => (a.due_date || '9999').localeCompare(b.due_date || '9999'))[0];
  const counts = {
    '/stakeholder': `${db.prepare('SELECT COUNT(*) AS n FROM stakeholders WHERE project_id = ? AND archived_at IS NULL').get(project.id).n} Stakeholder`,
    '/raid': `${g.raidRows.length} offene Einträge`,
    '/entscheidungen?ansicht=alle': `${g.decRows.length} offen`,
    '/lieferanten': `${g.supplierRows.length} Lieferanten`,
  };
  return {
    reading: READING.map((r) => ({ ...r, figure: counts[r.url] || '' })),
    totalMinutes: READING.reduce((n, r) => n + r.min, 0),
    facts: {
      goal: project.main_goal || '',
      risk: risks[0] || null,
      milestone: nextMs || null,
      decision: urgentDec || null,
      gesamt: ampeln.gesamt,
    },
    events: comm.listEvents(db, project.id),
    upcoming: upcoming(g, project, db, today),
    escalation: escalations(g, db, project),
    commitments: commitments(g, latest),
    handovers,
    latest,
    access: listAccess(db, project.id),
    reviewOn: lastCompletedOn(db, project.id),
    today,
    toleranceDays: project.tolerance_days,
    daysRange: DAY_RANGE,
  };
}

module.exports = {
  HANDOVER_LABELS,
  ACCESS_LABELS,
  handoverSchema,
  accessSchema,
  handoverSecrets,
  accessSecrets,
  getHandover,
  getAccess,
  listHandovers,
  listAccess,
  createHandover,
  updateHandover,
  createAccess,
  updateAccess,
  setHandoverArchived,
  setAccessArchived,
  overview,
};
