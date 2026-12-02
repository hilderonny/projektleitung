// "Verknüpft mit" und "Erwähnt in" für alle Objekte mit Detailseite.
//  - Verknüpft mit: ausgehende Verknüpfungen (Tabelle links), vom Benutzer per ID gesetzt.
//  - Erwähnt in: eingehende Verknüpfungen plus Textverweise auf die ID in Freitextfeldern anderer Objekte.
import { formatDate } from '../lib/format.mjs';

// Registry: type -> Tabelle, Anzeigename, URL, Freitextspalten für Textverweise.
// `title` ist eine Spaltenliste (erste befüllte gewinnt), titleFn(row, store) ersetzt sie.
// Neuer Objekttyp mit Detailseite → hier eintragen (Suche, Verlauf und Verweise nutzen das).
export const REGISTRY = {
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
    titleFn: (r, store) => {
      const m = store.get('milestones', r.milestone_id);
      return m ? `${m.code} ${m.title}` : '';
    },
    text: ['basis', 'notes', 'reject_reason', 'participants'],
  },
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
  status_report: {
    table: 'status_reports',
    label: 'Statusbericht',
    url: (id) => `/statusberichte/${id}`,
    title: ['title'],
    text: ['summary', 'achieved', 'planned', 'other'],
  },
};

const pickTitle = (spec, row, store) =>
  spec.titleFn ? spec.titleFn(row, store) : spec.title.map((c) => row[c]).find(Boolean) || '';

export function toRef(store, type, row) {
  const spec = REGISTRY[type];
  return {
    type,
    id: row.id,
    code: row.code,
    title: pickTitle(spec, row, store),
    label: spec.label,
    url: spec.url(row.id),
    archived: Boolean(row.archived_at),
  };
}

export function describe(store, type, id) {
  const spec = REGISTRY[type];
  if (!spec) return null;
  const row = store.get(spec.table, id);
  return row ? toRef(store, type, row) : null;
}

// Findet ein Objekt über seine fachliche ID ("R-007", "ap-2.1"), Groß-/Kleinschreibung egal.
export function resolveCode(store, rawCode) {
  const code = String(rawCode || '')
    .trim()
    .toUpperCase();
  if (!code) return null;
  for (const [type, spec] of Object.entries(REGISTRY)) {
    const row = store.all(spec.table).find((r) => r.code === code);
    if (row) return toRef(store, type, row);
  }
  return null;
}

const escapeRe = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// ID als eigenständiges Wort: "AP-2" darf nicht in "AP-2.1" oder "XAP-2" treffen.
export function mentionRegex(code) {
  return new RegExp(`(?<![\\w-])${escapeRe(code)}(?![\\w-]|\\.\\d)`, 'i');
}

const CODE_IN_TEXT = /(?<![\w-])([A-Za-z]{1,3}-\d+(?:\.\d+)*)(?![\w-])/g;

// Objekte, deren ID im Text vorkommt: nur bekannte IDs, ohne Doppelte
export function extractRefs(store, text, cache = new Map()) {
  const codes = new Set(
    [...String(text ?? '').matchAll(CODE_IN_TEXT)].map((m) => m[1].toUpperCase()),
  );
  for (const code of codes) if (!cache.has(code)) cache.set(code, resolveCode(store, code));
  return [...codes].map((c) => cache.get(c)).filter(Boolean);
}

// Text in Teile zerlegen: [{ text }] und [{ ref }] für bekannte IDs (Anzeige als Link)
export function linkifyParts(store, text) {
  const s = String(text ?? '');
  const parts = [];
  let last = 0;
  const cache = new Map();
  for (const m of s.matchAll(CODE_IN_TEXT)) {
    const code = m[1].toUpperCase();
    if (!cache.has(code)) cache.set(code, resolveCode(store, code));
    const ref = cache.get(code);
    if (!ref) continue;
    if (m.index > last) parts.push({ text: s.slice(last, m.index) });
    parts.push({ text: m[1], ref });
    last = m.index + m[1].length;
  }
  if (last < s.length) parts.push({ text: s.slice(last) });
  return parts;
}

function outgoing(store, type, id) {
  return store
    .where('links', (l) => l.from_type === type && l.from_id === id)
    .map((l) => {
      const ref = describe(store, l.to_type, l.to_id);
      return ref ? { ...ref, linkId: l.id } : null;
    })
    .filter(Boolean);
}

function incoming(store, type, id) {
  return store
    .where('links', (l) => l.to_type === type && l.to_id === id)
    .map((l) => describe(store, l.from_type, l.from_id))
    .filter(Boolean);
}

// Objekte, in deren Freitext die ID des Objekts vorkommt
function textMentions(store, type, id) {
  const self = describe(store, type, id);
  if (!self?.code) return [];
  const re = mentionRegex(self.code);
  const needle = self.code.toUpperCase();
  const out = [];
  for (const [t, spec] of Object.entries(REGISTRY)) {
    for (const row of store.active(spec.table)) {
      if (t === type && row.id === id) continue;
      if (
        spec.text.some((c) => {
          const v = row[c];
          return v && String(v).toUpperCase().includes(needle) && re.test(String(v));
        })
      )
        out.push(toRef(store, t, row));
    }
  }
  return out;
}

// Map fromId -> [{type, id, code, url}] der verknüpften (aktiven) Objekte bestimmter Typen
export function linkedCodes(store, fromType, toTypes) {
  const map = new Map();
  for (const l of store.where('links', (x) => x.from_type === fromType)) {
    if (!toTypes.includes(l.to_type)) continue;
    const spec = REGISTRY[l.to_type];
    const row = store.get(spec.table, l.to_id);
    if (!row || row.archived_at) continue;
    if (!map.has(l.from_id)) map.set(l.from_id, []);
    map.get(l.from_id).push({ type: l.to_type, id: row.id, code: row.code, url: spec.url(row.id) });
  }
  for (const list of map.values())
    list.sort((a, b) => a.code.localeCompare(b.code, 'de', { numeric: true }));
  return map;
}

// { linked: Verknüpft mit, mentioned: Erwähnt in }
export function forEntity(store, type, id) {
  const linked = outgoing(store, type, id);
  const seen = new Set();
  const mentioned = [...incoming(store, type, id), ...textMentions(store, type, id)]
    .filter((r) => {
      const key = `${r.type}:${r.id}`;
      if (seen.has(key)) return false;
      seen.add(key);
      return true;
    })
    .sort((a, b) => a.code.localeCompare(b.code, 'de', { numeric: true }));
  return { linked, mentioned };
}

// Verknüpft (type,id) mit dem Objekt, das zur ID passt. Innerhalb oder außerhalb einer Aktion.
export function linkByCode(store, type, id, rawCode) {
  const from = describe(store, type, id);
  if (!from) return { ok: false, error: 'Das Ausgangsobjekt gibt es nicht.' };
  const target = resolveCode(store, rawCode);
  if (!target)
    return { ok: false, error: `Zur ID „${String(rawCode).trim()}“ gibt es kein Objekt.` };
  if (target.type === type && target.id === id)
    return { ok: false, error: 'Ein Objekt kann nicht mit sich selbst verknüpft werden.' };
  const exists = store
    .all('links')
    .some(
      (l) =>
        (l.from_type === type &&
          l.from_id === id &&
          l.to_type === target.type &&
          l.to_id === target.id) ||
        (l.from_type === target.type &&
          l.from_id === target.id &&
          l.to_type === type &&
          l.to_id === id),
    );
  if (exists) return { ok: false, error: `${target.code} ist bereits verknüpft.` };
  store.action(`Verknüpfen mit ${target.code}`, () =>
    addLink(store, type, id, target.type, target.id),
  );
  return { ok: true, target };
}

export function addLink(store, fromType, fromId, toType, toId) {
  const exists = store
    .all('links')
    .some(
      (l) =>
        l.from_type === fromType &&
        l.from_id === fromId &&
        l.to_type === toType &&
        l.to_id === toId,
    );
  if (exists) return false;
  store.insert('links', { from_type: fromType, from_id: fromId, to_type: toType, to_id: toId });
  return true;
}

export function unlink(store, linkId) {
  const row = store.get('links', linkId);
  if (!row) return false;
  store.action('Verknüpfung entfernen', () => store.remove('links', row.id));
  return true;
}

// IDs der Ziele, auf die (fromType, fromId) zeigt
export function targets(store, fromType, fromId, toType) {
  return store
    .where('links', (l) => l.from_type === fromType && l.from_id === fromId && l.to_type === toType)
    .map((l) => l.to_id);
}

// IDs der Quellen, die auf (toType, toId) zeigen
export function sources(store, toType, toId, fromType) {
  return store
    .where('links', (l) => l.to_type === toType && l.to_id === toId && l.from_type === fromType)
    .map((l) => l.from_id);
}
