// Abnahmen je Meilenstein (AB-001 …): Prüfung der Kriterien, Mängel, Ergebnis.
// Das Ergebnis setzt den Meilensteinstatus (über services/milestones, mit Verlauf).
const { z, text, required, isoDate, optionalId, choice } = require('../lib/validate');
const { sortRows, byDate, byText, matchesText, groupBy } = require('../lib/list');
const { createRegister, personMap } = require('./register');
const { logEvent } = require('./history');
const { milestoneStatusFor } = require('./status');
const links = require('./links');
const ms = require('./milestones');

const RESULTS = ['offen', 'abgenommen', 'mit Mängeln', 'nicht abgenommen'];
const CRITERION_RESULTS = ['offen', 'erfüllt', 'teilweise', 'nicht erfüllt'];
const SEVERITIES = ['kritisch', 'wesentlich', 'geringfügig'];

const LABELS = {
  acceptance_date: 'Datum',
  contractor: 'Auftragnehmer / Lieferer',
  acceptor: 'Abnehmende Person(en)',
  participants: 'Teilnehmer',
  basis: 'Grundlage',
  result: 'Ergebnis',
  reservation_until: 'Nachbesserung bis',
  reject_reason: 'Begründung (nicht abgenommen)',
  new_date: 'Neutermin',
  notes: 'Notizen',
};

const acceptanceSchema = z.object({
  milestone_id: optionalId,
  acceptance_date: isoDate,
  contractor: text(300),
  acceptor: text(300),
  participants: text(1000),
  basis: text(1000),
  result: choice(RESULTS, 'offen'),
  reservation_until: isoDate,
  reject_reason: text(1000),
  new_date: isoDate,
  notes: text(3000),
});

const criterionSchema = z.object({ text: required('Das Kriterium', 500) });
const defectSchema = z.object({
  text: required('Die Beschreibung', 1000),
  severity: z
    .enum(['', ...SEVERITIES], { error: 'Bitte einen gültigen Schweregrad wählen.' })
    .default('')
    .transform((v) => v || null),
  due_date: isoDate,
  responsible_id: optionalId,
});

const register = createRegister({
  table: 'acceptances',
  type: 'acceptance',
  label: 'Abnahme',
  prefix: 'AB',
  fields: ['milestone_id', ...Object.keys(LABELS)],
  labels: LABELS,
});

// Kriterien des Meilensteins: eine Zeile je Kriterium, Aufzählungszeichen entfernen
function criteriaOf(milestone) {
  return String(milestone.acceptance_criteria || '')
    .split(/\r?\n/)
    .map((l) => l.replace(/^\s*(?:[-*•]|\d+[.)])\s*(?:\[[ xX]?\]\s*)?/, '').trim())
    .filter(Boolean);
}

// Meilensteinstatus folgt dem Ergebnis. Beim Anlegen einer offenen Abnahme wird ein bereits
// abgenommener Meilenstein nicht zurückgestuft.
function syncMilestone(
  db,
  projectId,
  acceptanceId,
  milestoneId,
  result,
  { creating = false } = {},
) {
  const m = ms.getMilestone(db, projectId, milestoneId);
  if (!m) return null;
  if (creating && result === 'offen' && !['offen', 'in Arbeit'].includes(m.status)) return null;
  const target = milestoneStatusFor(result, m.status);
  if (!target) return null;
  ms.setStatus(db, projectId, m.id, target);
  logEvent(db, {
    projectId,
    type: 'acceptance',
    entityId: acceptanceId,
    field: `Meilenstein ${m.code}: Status`,
    oldValue: m.status,
    newValue: target,
  });
  return { code: m.code, from: m.status, to: target };
}

function checkMilestone(db, projectId, milestoneId) {
  if (!milestoneId) return 'Bitte einen Meilenstein wählen.';
  return ms.getMilestone(db, projectId, milestoneId) ? null : 'Diesen Meilenstein gibt es nicht.';
}

function create(db, projectId, data) {
  return db.transaction(() => {
    const id = register.create(db, projectId, data);
    const m = ms.getMilestone(db, projectId, data.milestone_id);
    const ins = db.prepare(
      `INSERT INTO acceptance_items (project_id, acceptance_id, kind, position, text)
       VALUES (?, ?, 'criterion', ?, ?)`,
    );
    criteriaOf(m).forEach((t, i) => ins.run(projectId, id, i + 1, t));
    links.addLink(db, projectId, 'acceptance', id, 'milestone', m.id);
    const change = syncMilestone(db, projectId, id, m.id, data.result, { creating: true });
    return { id, milestoneChange: change };
  })();
}

// milestone_id bleibt nach dem Anlegen fest
function update(db, projectId, id, data) {
  const before = register.get(db, projectId, id);
  if (!before) return { ok: false };
  return db.transaction(() => {
    const rest = { ...data };
    delete rest.milestone_id;
    register.patch(db, projectId, id, rest);
    const change =
      rest.result !== before.result
        ? syncMilestone(db, projectId, id, before.milestone_id, rest.result)
        : null;
    return { ok: true, milestoneChange: change };
  })();
}

function setStatus(db, projectId, id, result) {
  if (!RESULTS.includes(result)) return false;
  const before = register.get(db, projectId, id);
  if (!before) return false;
  return update(db, projectId, id, { result }).ok;
}

// --- Prüfung und Mängel ---
function getItems(db, acceptanceId) {
  const rows = db
    .prepare('SELECT * FROM acceptance_items WHERE acceptance_id = ? ORDER BY kind, position, id')
    .all(acceptanceId);
  return {
    criteria: rows.filter((r) => r.kind === 'criterion'),
    defects: rows.filter((r) => r.kind === 'defect'),
  };
}

const ownItem = (db, projectId, acceptanceId, itemId) =>
  db
    .prepare('SELECT * FROM acceptance_items WHERE id = ? AND acceptance_id = ? AND project_id = ?')
    .get(itemId, acceptanceId, projectId);

function nextPosition(db, acceptanceId, kind) {
  return db
    .prepare(
      'SELECT COALESCE(MAX(position), 0) + 1 AS n FROM acceptance_items WHERE acceptance_id = ? AND kind = ?',
    )
    .get(acceptanceId, kind).n;
}

// rows: [{id, result, evidence, remark}] – nur Kriterien dieser Abnahme
function saveCriteria(db, projectId, acceptanceId, rows) {
  let changed = 0;
  db.transaction(() => {
    for (const r of rows) {
      const item = ownItem(db, projectId, acceptanceId, r.id);
      if (!item || item.kind !== 'criterion' || !CRITERION_RESULTS.includes(r.result)) continue;
      const evidence = String(r.evidence ?? '').slice(0, 500);
      const remark = String(r.remark ?? '').slice(0, 500);
      if (item.result === r.result && item.evidence === evidence && item.remark === remark)
        continue;
      db.prepare(
        'UPDATE acceptance_items SET result = ?, evidence = ?, remark = ? WHERE id = ?',
      ).run(r.result, evidence, remark, item.id);
      changed++;
      if (item.result !== r.result)
        logEvent(db, {
          projectId,
          type: 'acceptance',
          entityId: acceptanceId,
          field: `Kriterium ${item.position}`,
          oldValue: item.result,
          newValue: r.result,
        });
    }
  })();
  return changed;
}

function addCriterion(db, projectId, acceptanceId, data) {
  db.prepare(
    `INSERT INTO acceptance_items (project_id, acceptance_id, kind, position, text)
     VALUES (?, ?, 'criterion', ?, ?)`,
  ).run(projectId, acceptanceId, nextPosition(db, acceptanceId, 'criterion'), data.text);
  logEvent(db, {
    projectId,
    type: 'acceptance',
    entityId: acceptanceId,
    field: 'Kriterium ergänzt',
    newValue: data.text.slice(0, 120),
  });
}

function checkPerson(db, projectId, personId) {
  if (!personId) return null;
  return db
    .prepare('SELECT 1 FROM stakeholders WHERE id = ? AND project_id = ?')
    .get(personId, projectId)
    ? null
    : 'Diese Person gibt es nicht.';
}

function addDefect(db, projectId, acceptanceId, data) {
  db.transaction(() => {
    db.prepare(
      `INSERT INTO acceptance_items
         (project_id, acceptance_id, kind, position, text, severity, due_date, responsible_id)
       VALUES (?, ?, 'defect', ?, ?, ?, ?, ?)`,
    ).run(
      projectId,
      acceptanceId,
      nextPosition(db, acceptanceId, 'defect'),
      data.text,
      data.severity,
      data.due_date,
      data.responsible_id,
    );
    logEvent(db, {
      projectId,
      type: 'acceptance',
      entityId: acceptanceId,
      field: 'Mangel festgestellt',
      newValue: data.text.slice(0, 120),
    });
  })();
}

function toggleDefect(db, projectId, acceptanceId, itemId) {
  const item = ownItem(db, projectId, acceptanceId, itemId);
  if (!item || item.kind !== 'defect') return false;
  const done = item.done ? 0 : 1;
  db.prepare('UPDATE acceptance_items SET done = ? WHERE id = ?').run(done, item.id);
  logEvent(db, {
    projectId,
    type: 'acceptance',
    entityId: acceptanceId,
    field: `Mangel ${item.position}`,
    oldValue: item.done ? 'behoben' : 'offen',
    newValue: done ? 'behoben' : 'offen',
  });
  return true;
}

// Löscht eine Zeile (Kriterium oder Mangel) endgültig; im Verlauf bleibt der Text erhalten
function removeItem(db, projectId, acceptanceId, itemId) {
  const item = ownItem(db, projectId, acceptanceId, itemId);
  if (!item) return false;
  db.transaction(() => {
    db.prepare('DELETE FROM acceptance_items WHERE id = ?').run(item.id);
    logEvent(db, {
      projectId,
      type: 'acceptance',
      entityId: acceptanceId,
      field: item.kind === 'criterion' ? 'Kriterium entfernt' : 'Mangel entfernt',
      oldValue: item.text.slice(0, 120),
    });
  })();
  return true;
}

// --- Auswertung, Hinweise ---
function stats(items) {
  const c = items.criteria;
  const count = (r) => c.filter((x) => x.result === r).length;
  return {
    criteria: c.length,
    met: count('erfüllt'),
    partial: count('teilweise'),
    failed: count('nicht erfüllt'),
    open: count('offen'),
    defects: items.defects.length,
    defectsOpen: items.defects.filter((d) => !d.done).length,
  };
}

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;

// Empfohlene Formularfelder je Ergebnis (Hinweise statt Hürden). Die abnehmende Person gilt immer.
// Dieselben Listen markieren im Formular die Felder für das Ergebnis, mit dem es geöffnet wird.
const RECOMMENDED_BASE = { acceptor: 'Keine abnehmende Person angegeben.' };
const RECOMMENDED_BY_RESULT = {
  offen: { acceptance_date: 'Noch kein Abnahmedatum.' },
  abgenommen: {},
  'mit Mängeln': { reservation_until: 'Keine Frist für die Nachbesserung angegeben.' },
  'nicht abgenommen': {
    reject_reason: 'Keine Begründung für die Nicht-Abnahme.',
    new_date: 'Kein Neutermin genannt.',
  },
};
const recommendedFor = (result) => ({
  ...(RECOMMENDED_BY_RESULT[result] || {}),
  ...RECOMMENDED_BASE,
});
const recommendedFields = Object.fromEntries(
  Object.keys(RECOMMENDED_BY_RESULT).map((r) => [
    r,
    Object.fromEntries(Object.keys(recommendedFor(r)).map((k) => [k, true])),
  ]),
);

const isEmpty = (v) => v == null || String(v).trim() === '';

function hintsFor(a, s, items, today) {
  const out = [];
  const fieldHints = Object.entries(recommendedFor(a.result))
    .filter(([k]) => isEmpty(a[k]))
    .map(([, msg]) => msg);
  if (a.result === 'offen') {
    if (s.open)
      out.push(`${plural(s.open, 'Kriterium ist', 'Kriterien sind')} noch nicht geprüft.`);
    out.push('Ergebnis noch nicht festgehalten.');
  }
  if (a.result === 'abgenommen' && s.criteria && s.met < s.criteria)
    out.push(
      `Abgenommen, aber ${plural(s.criteria - s.met, 'Kriterium ist', 'Kriterien sind')} nicht als erfüllt markiert.`,
    );
  if (a.result === 'mit Mängeln') {
    if (!s.defects) out.push('„Mit Mängeln“ gewählt, aber keine Mängel erfasst.');
    if (a.reservation_until && a.reservation_until < today && s.defectsOpen)
      out.push(
        `Nachbesserungsfrist abgelaufen, ${plural(s.defectsOpen, 'Mangel', 'Mängel')} offen.`,
      );
  }
  out.unshift(...fieldHints);
  const missing = items.defects.filter((d) => !d.done && !d.due_date).length;
  if (missing)
    out.push(`${plural(missing, 'offener Mangel hat', 'offene Mängel haben')} keine Frist.`);
  return [...new Set(out)];
}

// Retro/Lessons Learned zum Meilenstein vorhanden?
function retroCount(db, projectId, milestoneId) {
  return db
    .prepare(
      `SELECT COUNT(*) AS n FROM lessons
       WHERE project_id = ? AND milestone_id = ? AND kind = 'retro' AND archived_at IS NULL`,
    )
    .get(projectId, milestoneId).n;
}

function enrich(a, ctx, today) {
  const items = getItems(ctx.db, a.id);
  const s = stats(items);
  const m = ctx.milestones.get(a.milestone_id);
  return {
    ...a,
    milestone: m || null,
    stats: s,
    hints: hintsFor(a, s, items, today),
    needsRetro:
      ['abgenommen', 'mit Mängeln'].includes(a.result) &&
      !retroCount(ctx.db, a.project_id, a.milestone_id),
  };
}

function context(db, projectId) {
  return {
    db,
    milestones: new Map(
      db
        .prepare('SELECT id, code, title, status, plan_date FROM milestones WHERE project_id = ?')
        .all(projectId)
        .map((m) => [m.id, m]),
    ),
  };
}

const RANK = Object.fromEntries(RESULTS.map((r, i) => [r, i]));
const CMPS = {
  date: byDate('acceptance_date'),
  code: () => 0,
  milestone: (a, b) =>
    String(a.milestone?.code ?? '').localeCompare(String(b.milestone?.code ?? ''), 'de', {
      numeric: true,
    }),
  result: (a, b) => RANK[a.result] - RANK[b.result],
  title: byText('title'),
};
const SORT_KEYS = Object.keys(CMPS).filter((k) => k !== 'title');

function listItems(
  db,
  projectId,
  today,
  { q = '', result = '', milestone = '', archived = false, sort = 'date', dir = 'desc' } = {},
) {
  const ctx = context(db, projectId);
  const rows = register
    .all(db, projectId, { archived })
    .map((a) => enrich(a, ctx, today))
    .filter(
      (a) =>
        (!result || a.result === result) &&
        (!milestone || String(a.milestone_id) === String(milestone)) &&
        matchesText({ ...a, mtitle: `${a.milestone?.code} ${a.milestone?.title}` }, q, [
          'code',
          'mtitle',
          'acceptor',
          'notes',
        ]),
    );
  return sortRows(rows, sort, dir, CMPS, 'date');
}

// Nach Meilenstein gruppieren (nur Darstellung)
function groupByMilestone(rows) {
  return groupBy(
    rows,
    (a) => a.milestone_id,
    (k, a) => (a.milestone ? `${a.milestone.code} ${a.milestone.title}` : 'Ohne Meilenstein'),
  );
}

function getDetail(db, projectId, id, today) {
  const raw = register.get(db, projectId, id);
  if (!raw) return null;
  const ctx = context(db, projectId);
  const items = getItems(db, id);
  const a = enrich(raw, ctx, today);
  const people = personMap(db, projectId);
  return {
    ...a,
    criteria: items.criteria,
    defects: items.defects.map((d) => ({ ...d, responsible: people.get(d.responsible_id) || '' })),
  };
}

function milestoneOptions(db, projectId) {
  return db
    .prepare(
      'SELECT id, code, title FROM milestones WHERE project_id = ? AND archived_at IS NULL ORDER BY plan_date IS NULL, plan_date, id',
    )
    .all(projectId)
    .map((m) => ({ value: m.id, label: `${m.code} ${m.title}` }));
}

// Abnahmen eines Meilensteins (für die Meilensteinseite)
function forMilestone(db, projectId, milestoneId, today) {
  return listItems(db, projectId, today, { milestone: milestoneId, sort: 'date', dir: 'desc' });
}

module.exports = {
  RESULTS,
  CRITERION_RESULTS,
  SEVERITIES,
  recommendedFor,
  recommendedFields,
  SORT_KEYS,
  acceptanceSchema,
  criterionSchema,
  defectSchema,
  register,
  criteriaOf,
  checkMilestone,
  checkPerson,
  create,
  update,
  setStatus,
  saveCriteria,
  addCriterion,
  addDefect,
  toggleDefect,
  removeItem,
  listItems,
  groupByMilestone,
  getDetail,
  milestoneOptions,
  forMilestone,
  retroCount,
  get: register.get,
  setArchived: register.setArchived,
};
