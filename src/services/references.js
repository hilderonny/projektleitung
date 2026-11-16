// "Verknüpft mit" und "Erwähnt in" für alle Objekte mit Detailseite.
//  - Verknüpft mit: ausgehende Verknüpfungen (Tabelle links), vom Benutzer per ID gesetzt.
//  - Erwähnt in: eingehende Verknüpfungen plus Textverweise auf die ID in Freitextfeldern anderer Objekte.
const { addLink, removeLink: dropLink } = require('./links');
const { logEvent } = require('./history');
const { formatDate } = require('../lib/format');

// Registry: type -> Tabelle, Anzeigename, URL, Freitextspalten für Textverweise.
// Wird mit jedem Modul erweitert; `title` darf eine Spaltenliste sein (erste befüllte gewinnt).
const REGISTRY = {
  stakeholder: {
    table: 'stakeholders',
    label: 'Stakeholder',
    url: (id) => `/stakeholder/${id}`,
    title: ['name', 'function_area', 'role'],
    text: ['expectation', 'fear', 'strategy', 'contact_note'],
  },
  work_package: {
    table: 'work_packages',
    label: 'Arbeitspaket',
    url: (id) => `/arbeitspakete/${id}`,
    title: ['title'],
    text: ['title', 'goal', 'inputs', 'open_points', 'risks_note'],
  },
  milestone: {
    table: 'milestones',
    label: 'Meilenstein',
    url: (id) => `/meilensteine/${id}`,
    title: ['title'],
    text: ['title', 'acceptance_criteria', 'notes'],
  },
  task: {
    table: 'tasks',
    label: 'Aufgabe',
    url: (id) => `/aufgaben/${id}`,
    title: ['title'],
    text: ['title', 'outcome', 'notes'],
  },
  raid_item: {
    table: 'raid_items',
    label: 'RAID-Eintrag',
    url: (id) => `/raid/${id}`,
    title: ['title'],
    text: ['title', 'notes', 'measure', 'basis', 'consequence', 'result', 'direction'],
  },
  decision: {
    table: 'decisions',
    label: 'Entscheidung',
    url: (id) => `/entscheidungen/${id}`,
    title: ['title'],
    text: [
      'title',
      'context',
      'options',
      'recommendation',
      'decision',
      'rationale',
      'rejected',
      'participants',
      'source',
      'impact',
      'consequence_if_late',
    ],
  },
};

// Etappe 2 (Änderungen, Lieferanten, Schnittstellen)
Object.assign(REGISTRY, {
  change_request: {
    table: 'change_requests',
    label: 'Änderungsantrag',
    url: (id) => `/aenderungen/${id}`,
    title: ['title'],
    text: [
      'title',
      'description',
      'reason',
      'quality_impact',
      'new_risks',
      'options_text',
      'decision_reason',
      'conditions',
      'notes',
    ],
  },
  supplier: {
    table: 'suppliers',
    label: 'Lieferant',
    url: (id) => `/lieferanten/${id}`,
    title: ['name'],
    text: ['name', 'service', 'contract_ref', 'collab_notes'],
  },
  delivery: {
    table: 'deliveries',
    label: 'Lieferung',
    url: (id) => `/lieferungen/${id}`,
    title: ['title'],
    text: ['title', 'acceptance_criteria', 'notes'],
  },
  defect: {
    table: 'defects',
    label: 'Mangel',
    url: (id) => `/maengel/${id}`,
    title: ['title'],
    text: ['title', 'notes'],
  },
  interface: {
    table: 'interfaces',
    label: 'Schnittstelle',
    url: (id) => `/schnittstellen/${id}`,
    title: ['name'],
    text: [
      'name',
      'provider',
      'consumer',
      'purpose',
      'protocol',
      'security',
      'privacy',
      'contacts',
      'notes',
    ],
  },
  interface_question: {
    table: 'interface_questions',
    label: 'Schnittstellenfrage',
    url: (id) => `/fragen/${id}`,
    title: ['question'],
    text: ['question', 'answer'],
  },
});

// Etappe 3 (M4): Besprechungen, Tagebuch, Abnahmen. titleFn(row, db) ersetzt die Titelspalten,
// wenn der Titel aus mehreren Werten besteht.
Object.assign(REGISTRY, {
  meeting: {
    table: 'meetings',
    label: 'Besprechung',
    url: (id) => `/besprechungen/${id}`,
    title: ['title'],
    text: ['title', 'agenda', 'results', 'open_points', 'participants_text', 'distribution'],
  },
  diary_entry: {
    table: 'diary_entries',
    label: 'Tagebucheintrag',
    url: (id) => `/tagebuch/${id}`,
    title: ['body'],
    titleFn: (r) =>
      `${formatDate(r.entry_date)} ${r.kind === 'woche' ? 'Wochenrückblick' : 'Tageseintrag'}`,
    text: ['body', 'achieved', 'missed', 'new_risks', 'decisions_note', 'next_week'],
  },
  acceptance: {
    table: 'acceptances',
    label: 'Abnahme',
    url: (id) => `/abnahmen/${id}`,
    title: ['notes'],
    titleFn: (r, db) => {
      const m = db.prepare('SELECT code, title FROM milestones WHERE id = ?').get(r.milestone_id);
      return m ? `${m.code} ${m.title}` : '';
    },
    text: ['basis', 'notes', 'reject_reason', 'participants'],
  },
});

// Etappe 3 (M4): Lessons Learned, Kommunikationsplan, Glossar
Object.assign(REGISTRY, {
  lesson: {
    table: 'lessons',
    label: 'Lessons Learned',
    url: (id) => `/lessons/${id}`,
    title: ['title'],
    text: [
      'title',
      'what_happened',
      'went_well',
      'went_bad',
      'cause',
      'learned',
      'recommendation',
      'next_steps',
    ],
  },
  comm_event: {
    table: 'comm_events',
    label: 'Regeltermin',
    url: (id) => `/kommunikation/termine/${id}`,
    title: ['title'],
    text: ['title', 'purpose', 'participants'],
  },
  comm_report: {
    table: 'comm_reports',
    label: 'Bericht',
    url: (id) => `/kommunikation/berichte/${id}`,
    title: ['title'],
    text: ['title', 'recipients', 'template'],
  },
  glossary_term: {
    table: 'glossary',
    label: 'Glossar',
    url: (id) => `/glossar/${id}`,
    title: ['term'],
    text: ['term', 'definition', 'remark'],
  },
});

// M5: Statusberichte (gespeicherte Versionen)
Object.assign(REGISTRY, {
  status_report: {
    table: 'status_reports',
    label: 'Statusbericht',
    url: (id) => `/statusberichte/${id}`,
    title: ['title'],
    text: ['summary', 'achieved', 'planned', 'other'],
  },
});

const pickTitle = (spec, row, db) =>
  spec.titleFn ? spec.titleFn(row, db) : spec.title.map((c) => row[c]).find(Boolean) || '';

function toRef(type, row, db) {
  const spec = REGISTRY[type];
  return {
    type,
    id: row.id,
    code: row.code,
    title: pickTitle(spec, row, db),
    label: spec.label,
    url: spec.url(row.id),
    archived: Boolean(row.archived_at),
  };
}

function describe(db, projectId, type, id) {
  const spec = REGISTRY[type];
  if (!spec) return null;
  const row = db
    .prepare(`SELECT * FROM ${spec.table} WHERE id = ? AND project_id = ?`)
    .get(id, projectId);
  return row ? toRef(type, row, db) : null;
}

// Findet ein Objekt über seine fachliche ID ("R-007", "ap-2.1"), Groß-/Kleinschreibung egal.
function resolveCode(db, projectId, rawCode) {
  const code = String(rawCode || '')
    .trim()
    .toUpperCase();
  if (!code) return null;
  for (const [type, spec] of Object.entries(REGISTRY)) {
    const row = db
      .prepare(`SELECT * FROM ${spec.table} WHERE project_id = ? AND code = ?`)
      .get(projectId, code);
    if (row) return toRef(type, row, db);
  }
  return null;
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ID als eigenständiges Wort: "AP-2" darf nicht in "AP-2.1" oder "XAP-2" treffen.
function mentionRegex(code) {
  return new RegExp(`(?<![\\w-])${escapeRe(code)}(?![\\w-]|\\.\\d)`, 'i');
}

// Objekte, deren ID im Text vorkommt ("→ R-001 auf W=3 angehoben"): nur bekannte IDs, ohne Doppelte
const CODE_IN_TEXT = /(?<![\w-])([A-Za-z]{1,3}-\d+(?:\.\d+)*)(?![\w-])/g;

// cache: Map code -> Verweis oder null, damit eine Liste jede ID nur einmal nachschlägt
function extractRefs(db, projectId, text, cache = new Map()) {
  const codes = new Set(
    [...String(text ?? '').matchAll(CODE_IN_TEXT)].map((m) => m[1].toUpperCase()),
  );
  for (const code of codes) {
    if (!cache.has(code)) cache.set(code, resolveCode(db, projectId, code));
  }
  return [...codes].map((c) => cache.get(c)).filter(Boolean);
}

function outgoing(db, projectId, type, id) {
  const rows = db
    .prepare(
      `SELECT id, to_type, to_id FROM links WHERE project_id = ? AND from_type = ? AND from_id = ?
       ORDER BY id`,
    )
    .all(projectId, type, id);
  return rows
    .map((r) => {
      const ref = describe(db, projectId, r.to_type, r.to_id);
      return ref ? { ...ref, linkId: r.id } : null;
    })
    .filter(Boolean);
}

function incoming(db, projectId, type, id) {
  const rows = db
    .prepare(
      `SELECT from_type, from_id FROM links WHERE project_id = ? AND to_type = ? AND to_id = ?
       ORDER BY id`,
    )
    .all(projectId, type, id);
  return rows.map((r) => describe(db, projectId, r.from_type, r.from_id)).filter(Boolean);
}

// Objekte, in deren Freitext die ID des Objekts vorkommt
function textMentions(db, projectId, type, id) {
  const self = describe(db, projectId, type, id);
  if (!self) return [];
  const re = mentionRegex(self.code);
  const out = [];
  for (const [t, spec] of Object.entries(REGISTRY)) {
    const where = spec.text.map((c) => `${c} LIKE @like`).join(' OR ');
    const rows = db
      .prepare(
        `SELECT * FROM ${spec.table} WHERE project_id = @pid AND archived_at IS NULL AND (${where})`,
      )
      .all({ pid: projectId, like: `%${self.code}%` });
    for (const row of rows) {
      if (t === type && row.id === id) continue;
      if (spec.text.some((c) => re.test(String(row[c] ?? '')))) out.push(toRef(t, row, db));
    }
  }
  return out;
}

// Map fromId -> [{type, id, code}] der verknüpften (aktiven) Objekte bestimmter Typen, z. B. für Listen
function linkedCodes(db, projectId, fromType, toTypes) {
  const map = new Map();
  for (const t of toTypes) {
    const spec = REGISTRY[t];
    const rows = db
      .prepare(
        `SELECT l.from_id AS fid, x.id, x.code FROM links l JOIN ${spec.table} x ON x.id = l.to_id
         WHERE l.project_id = ? AND l.from_type = ? AND l.to_type = ? AND x.archived_at IS NULL
         ORDER BY x.code`,
      )
      .all(projectId, fromType, t);
    for (const r of rows) {
      if (!map.has(r.fid)) map.set(r.fid, []);
      map.get(r.fid).push({ type: t, id: r.id, code: r.code, url: spec.url(r.id) });
    }
  }
  return map;
}

// { linked: Verknüpft mit, mentioned: Erwähnt in }
function forEntity(db, projectId, type, id) {
  const linked = outgoing(db, projectId, type, id);
  const seen = new Set();
  const mentioned = [...incoming(db, projectId, type, id), ...textMentions(db, projectId, type, id)]
    .filter((r) => {
      const key = `${r.type}:${r.id}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => a.code.localeCompare(b.code, 'de', { numeric: true }));
  return { linked, mentioned };
}

// Verknüpft (type,id) mit dem Objekt, das zur ID passt.
function linkByCode(db, projectId, type, id, rawCode) {
  const from = describe(db, projectId, type, id);
  if (!from) return { ok: false, error: 'Das Ausgangsobjekt gibt es nicht.' };
  const target = resolveCode(db, projectId, rawCode);
  if (!target)
    return { ok: false, error: `Zur ID „${String(rawCode).trim()}“ gibt es kein Objekt.` };
  if (target.type === type && target.id === id)
    return { ok: false, error: 'Ein Objekt kann nicht mit sich selbst verknüpft werden.' };
  const exists = db
    .prepare(
      `SELECT 1 FROM links WHERE (from_type = @a AND from_id = @ai AND to_type = @b AND to_id = @bi)
         OR (from_type = @b AND from_id = @bi AND to_type = @a AND to_id = @ai)`,
    )
    .get({ a: type, ai: id, b: target.type, bi: target.id });
  if (exists) return { ok: false, error: `${target.code} ist bereits verknüpft.` };
  db.transaction(() => {
    addLink(db, projectId, type, id, target.type, target.id);
    logEvent(db, { projectId, type, entityId: id, field: 'Verknüpfung', newValue: target.code });
  })();
  return { ok: true, target };
}

function unlink(db, projectId, linkId) {
  const row = db
    .prepare('SELECT * FROM links WHERE id = ? AND project_id = ?')
    .get(linkId, projectId);
  if (!row) return false;
  const target = describe(db, projectId, row.to_type, row.to_id);
  dropLink(db, projectId, row.from_type, row.from_id, row.to_type, row.to_id);
  logEvent(db, {
    projectId,
    type: row.from_type,
    entityId: row.from_id,
    field: 'Verknüpfung entfernt',
    oldValue: target?.code || '',
  });
  return true;
}

module.exports = {
  REGISTRY,
  describe,
  resolveCode,
  extractRefs,
  linkedCodes,
  mentionRegex,
  forEntity,
  linkByCode,
  unlink,
};
