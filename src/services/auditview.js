// Anzeige des Prüfprotokolls je Objekt („Änderungsverlauf“ auf den Detailseiten). Liest audit_log
// (src/db/audit.js) und den Altbestand aus change_log (vor Einführung des Prüfprotokolls,
// Bearbeiter „Unbekannt“). Rein lesend; Feld- und Tabellennamen, Werte lesbar aufbereitet.
const { REGISTRY } = require('./references');
const { DIMENSIONS } = require('./status');
const { formatDate, formatDateTime } = require('../lib/format');

const UNKNOWN = 'Unbekannt';

// Spalten, die im Verlauf nie erscheinen (Technik; die Objekt-ID steht im Eintrag selbst)
const HIDDEN = new Set(['id', 'project_id', 'created_at', 'updated_at']);

// Deutsche Namen der Tabellen (bei Teilen eines Objekts: „Teilnehmer hinzugefügt“)
const TABLE_LABELS = {
  projects: 'Projektauftrag',
  stakeholders: 'Stakeholder',
  work_packages: 'Arbeitspaket',
  milestones: 'Meilenstein',
  tasks: 'Aufgabe',
  raid_items: 'RAID-Eintrag',
  decisions: 'Entscheidung',
  change_requests: 'Änderungsantrag',
  suppliers: 'Lieferant',
  deliveries: 'Lieferung',
  defects: 'Mangel',
  interfaces: 'Schnittstelle',
  interface_questions: 'Schnittstellenfrage',
  meetings: 'Besprechung',
  diary_entries: 'Tagebucheintrag',
  acceptances: 'Abnahme',
  lessons: 'Lessons Learned',
  glossary: 'Glossarbegriff',
  comm_events: 'Regeltermin',
  comm_reports: 'Bericht',
  status_reports: 'Statusbericht',
  heads_up: 'Heads-up-Notiz',
  handover: 'Übergabe',
  access_notes: 'Zugang',
  status_overrides: 'Ampel-Überschreibung',
  review_runs: 'Wochenreview',
  raci_columns: 'RACI-Spalte',
  project_criteria: 'Erfolgskriterium',
  project_constraints: 'Rahmenbedingung',
  project_versions: 'Dokumentversion',
  expectations: 'Erwartung',
  stakeholder_contacts: 'Kontakt',
  comm_stakeholder: 'Kommunikation',
  wp_checklist: 'Checklistenpunkt',
  wp_dependencies: 'Abhängigkeit',
  raci_cells: 'RACI-Zuordnung',
  milestone_history: 'Terminänderung',
  supplier_checklist: 'Checklistenpunkt',
  meeting_attendees: 'Teilnehmer',
  diary_additions: 'Ergänzung',
  acceptance_items: 'Abnahmepunkt',
  links: 'Verknüpfung',
  settings: 'Einstellung',
};

// Feldnamen: allgemein je Spalte, BY_TABLE für abweichende Bedeutung in einer Tabelle
const FIELDS = {
  acceptance_by_id: 'Abnahme durch',
  acceptance_criteria: 'Abnahmekriterien',
  acceptance_date: 'Datum',
  acceptance_id: 'Abnahme',
  acceptor: 'Abnehmende Person(en)',
  achieved: 'Erreicht',
  addressee: 'An wen',
  agenda: 'Agenda',
  agreed_by: 'Abgestimmt von',
  agreed_on: 'Abgestimmt am',
  ampel: 'Ampel',
  ampel_override: 'Ampel (manuell)',
  answer: 'Antwort',
  approved_by: 'Freigabe durch',
  approved_on: 'Freigabe am',
  archive_reason: 'Begründung Archivierung',
  archived_at: 'Archiviert am',
  area: 'Bereich',
  areas: 'Betroffene Bereiche',
  attitude: 'Haltung',
  auth: 'Authentifizierung / Autorisierung',
  author: 'Verfasser',
  background: 'Ausgangslage',
  basis: 'Grundlage',
  body: 'Text',
  budget_external: 'Budget davon extern',
  budget_total: 'Budgetrahmen',
  category: 'Kategorie',
  cause: 'Ursache',
  change_process: 'Änderungsprozess',
  changed_on: 'Geändert am',
  channel: 'Kanal',
  checked: 'Abgehakte Punkte',
  client: 'Auftraggeber',
  closed_on: 'Geschlossen am',
  code: 'ID',
  collab_notes: 'Besonderheiten / Hinweise',
  column_id: 'Spalte',
  comm_report_id: 'Bericht (Kommunikationsplan)',
  comments: 'Kommentare',
  commitments: 'Offene Zusagen und Besonderheiten',
  completed_on: 'Abgeschlossen am',
  computed_ampel: 'Berechnete Ampel',
  conditions: 'Auflagen',
  confirmation: 'Bestätigung Vertretung',
  consequence: 'Konsequenz / Auswirkung',
  consequence_if_late: 'Folge bei Verzug',
  consumer: 'Konsument (nutzt)',
  contact: 'Kontaktperson',
  contact_date: 'Datum',
  contact_info: 'Kontakt',
  contact_interval_days: 'Kontaktintervall (Tage)',
  contact_name: 'Ansprechpartner (Firma)',
  contact_note: 'Notiz zum Kontakt',
  contact_owner: 'Kontaktverantwortlich',
  contacts: 'Ansprechpartner Anbieter / Konsument',
  context: 'Ausgangslage',
  contract_end: 'Laufzeit bis',
  contract_ref: 'Vertrag / Bestellung',
  contract_start: 'Laufzeit ab',
  contract_value: 'Vertragsvolumen (€)',
  contractor: 'Auftragnehmer / Lieferer',
  cost_eur: 'Zusatzkosten (€)',
  criterion: 'Kriterium',
  date_kind: 'Termin',
  decided_on: 'Entschieden am',
  decider_id: 'Entscheider',
  decision: 'Entscheidung',
  decision_reason: 'Begründung der Entscheidung',
  decisions_note: 'Entscheidungen',
  definition: 'Bedeutung',
  delivery_id: 'Lieferung',
  depends_on_id: 'Hängt ab von',
  deputy: 'Vertretung',
  description: 'Beschreibung',
  dimension: 'Bereich',
  direction: 'Von → An',
  distribution: 'Verteiler',
  doc_version: 'Dokumentversion',
  done: 'Erledigt',
  done_at: 'Erledigt am',
  draft: 'Entwurf',
  due_date: 'Fällig am',
  duration_min: 'Dauer (Min.)',
  effort_actual: 'Aufwand Ist (PT)',
  effort_external_pt: 'Aufwand davon extern (PT)',
  effort_internal_pt: 'Aufwand intern (PT)',
  effort_plan: 'Aufwand Plan (PT)',
  effort_pt: 'Zusatzaufwand (PT)',
  effort_rest: 'Aufwand Rest (PT)',
  email: 'E-Mail',
  emergency_contact: 'Erreichbarkeit im Notfall',
  end_date: 'Ende',
  end_note: 'Notiz zur Aufhebung',
  end_time: 'Ende',
  ended_at: 'Aufgehoben am',
  entry_date: 'Datum',
  entry_id: 'Tagebucheintrag',
  error_behavior: 'Fehlerverhalten / Timeouts',
  escalate: 'Eskalation nötig',
  escalation_contact: 'Eskalationskontakt',
  event_id: 'Regeltermin',
  evidence: 'Nachweis',
  excused: 'Entschuldigt',
  excused_text: 'Weitere Entschuldigte',
  expectation: 'Kernerwartung',
  fear: 'Befürchtung',
  fix_due: 'Frist Nachbesserung',
  forecast_date: 'Prognose',
  format: 'Format',
  from_id: 'Von',
  from_type: 'Von (Art)',
  function_area: 'Funktion / Bereich',
  goal: 'Ziel / Ergebnis',
  handed_over_on: 'Übergeben am',
  heard: 'Gehörte Beteiligte',
  impact: 'Auswirkungen',
  impl_status: 'Status Umsetzung',
  implemented_on: 'Umgesetzt am',
  influence: 'Einfluss',
  info_need: 'Info-Bedarf',
  inputs: 'Eingaben / Voraussetzungen',
  interest: 'Interesse',
  interface_id: 'Schnittstelle',
  interval_days: 'Abstand (Tage)',
  key: 'Einstellung',
  kind: 'Art',
  label: 'Bezeichnung',
  last_asked: 'Zuletzt nachgefragt',
  last_contact: 'Letzter Kontakt',
  last_reviewed: 'Zuletzt geprüft',
  last_sent: 'Zuletzt versendet',
  leader: 'Leitung',
  learned: 'Was haben wir gelernt?',
  lesson_date: 'Datum',
  load_info: 'Datenvolumen / Last',
  location: 'Ort / Medium',
  main_goal: 'Hauptziel',
  manager: 'Projektleitung',
  measure: 'Maßnahme',
  meeting_date: 'Datum',
  meeting_id: 'Besprechung',
  meeting_rhythm: 'Regeltermin',
  method: 'Messmethode',
  metric: 'Messgröße',
  milestone_id: 'Meilenstein',
  missed: 'Nicht erreicht',
  mood: 'Stimmung',
  name: 'Name',
  new_date: 'Neuer Termin',
  new_risks: 'Neue Risiken / Abhängigkeiten',
  next_contact: 'Nächster Kontakt',
  next_date: 'Nächster Termin',
  next_steps: 'Was probieren wir anders?',
  next_week: 'Nächste Woche',
  note: 'Notiz',
  notes: 'Notizen',
  old_date: 'Bisheriger Termin',
  open_points: 'Offene Punkte',
  options: 'Optionen',
  options_text: 'Optionen',
  origin_id: 'Hervorgegangen aus',
  other: 'Sonstiges',
  outcome: 'Erwartetes Ergebnis',
  override_reason: 'Begründung Ampel',
  parent_id: 'Übergeordnet',
  participants: 'Teilnehmer',
  participants_text: 'Weitere Teilnehmer',
  period_from: 'Zeitraum von',
  period_to: 'Zeitraum bis',
  phone: 'Telefon',
  plan_date: 'Plantermin',
  planned: 'Geplant',
  position: 'Reihenfolge',
  previous_id: 'Vorherige Version',
  priority: 'Priorität',
  privacy: 'Datenschutzrelevanz',
  probability: 'Wahrscheinlichkeit',
  progress: 'Fortschritt (%)',
  promised_date: 'Zugesagt bis',
  protocol: 'Protokoll / Format',
  provider: 'Anbieter (liefert)',
  purpose: 'Zweck',
  quality_impact: 'Auswirkung Qualität/Sicherheit/Betrieb',
  question: 'Frage',
  rationale: 'Begründung',
  reason: 'Begründung',
  recipients: 'Empfänger',
  recommendation: 'Empfehlung',
  recorder: 'Protokoll',
  reject_reason: 'Begründung (nicht abgenommen)',
  rejected: 'Verworfene Alternativen',
  remark: 'Bemerkung',
  report_date: 'Berichtsdatum',
  reported_on: 'Gemeldet am',
  request_date: 'Datum',
  requester: 'Antragsteller',
  requirement: 'Vorgabe',
  reservation_until: 'Nachbesserung bis',
  response: 'Antwort / Umgang',
  responsible_id: 'Verantwortlich',
  result: 'Ergebnis',
  results: 'Ergebnisse und Diskussion',
  rhythm: 'Rhythmus',
  risk_note: 'Risiko',
  risks_note: 'Risiken / Hinweise',
  role: 'Rolle im Projekt',
  scope_in: 'Im Umfang enthalten',
  scope_out: 'Nicht im Umfang',
  security: 'Sicherheitsanforderungen',
  sender_id: 'Von',
  sent_on: 'Versendet am',
  service: 'Leistung',
  severity: 'Schwere',
  shift_days: 'Terminfolge (Tage)',
  snapshot: 'Momentaufnahme',
  source: 'Quelle',
  spec_link: 'Spezifikation (Link)',
  spec_status: 'Status Spezifikation',
  spec_version: 'Spezifikation (Version)',
  special_notes: 'Besonders beachten',
  stakeholder_id: 'Stakeholder',
  start_date: 'Start',
  start_time: 'Beginn',
  started_on: 'Begonnen am',
  status: 'Status',
  status_date: 'Stand des Projektstatus',
  storage: 'Ablage',
  strategy: 'Strategie',
  summary: 'Zusammenfassung',
  supersede_reason: 'Grund (überholt)',
  superseded_by_id: 'Überholt durch',
  supplier_id: 'Lieferant',
  system: 'System',
  target: 'Zielwert',
  template: 'Vorlage',
  term: 'Begriff / Abkürzung',
  test_env: 'Testumgebung / Mock',
  testable_from: 'Testbar ab',
  text: 'Text',
  title: 'Titel',
  to_id: 'Ziel',
  to_type: 'Ziel (Art)',
  tolerance_budget_pct: 'Toleranz Budget (%)',
  tolerance_days: 'Toleranz Termin (Tage)',
  type: 'Typ',
  valid_until: 'Gültig bis',
  value: 'Wert',
  version: 'Version',
  version_date: 'Versionsdatum',
  wanted_by: 'Gewünscht bis',
  went_bad: 'Was lief schlecht?',
  went_well: 'Was lief gut?',
  what_happened: 'Was ist passiert?',
  wp_id: 'Arbeitspaket',
};

const BY_TABLE = {
  projects: { name: 'Projektname', start_date: 'Projektstart', end_date: 'Projektende' },
  suppliers: { name: 'Firma', responsible_id: 'Verantwortlich (intern)' },
  access_notes: { location: 'Fundort', contact: 'Zugang über / Ansprechpartner' },
  handover: { period_from: 'Vertretung von', period_to: 'Vertretung bis' },
  status_reports: { period_from: 'Berichtszeitraum von', period_to: 'Berichtszeitraum bis' },
  decisions: { due_date: 'Entscheiden bis', participants: 'Beteiligte' },
  comm_events: { purpose: 'Ziel / Agenda' },
  heads_up: { text: 'Notiz' },
  raci_cells: { value: 'Rolle' },
  tasks: { title: 'Aufgabe' },
  defects: { title: 'Mangel / Abweichung' },
  deliveries: { title: 'Lieferung / Leistung' },
  lessons: { recommendation: 'Empfehlung für künftige Projekte' },
};

// Werte mit festen Kürzeln
const AMPEL = { gruen: 'Grün', gelb: 'Gelb', rot: 'Rot' };
const VALUES = {
  ampel: AMPEL,
  ampel_override: AMPEL,
  computed_ampel: AMPEL,
  dimension: Object.fromEntries(Object.values(DIMENSIONS).map((d) => [d.key, d.label])),
  'raid_items.type': {
    risk: 'Risiko',
    assumption: 'Annahme',
    issue: 'Issue',
    dependency: 'Abhängigkeit',
  },
  'diary_entries.kind': { tag: 'Tageseintrag', woche: 'Wochenrückblick' },
  'lessons.kind': { lesson: 'Lessons Learned', retro: 'Retro' },
  'wp_checklist.kind': { deliverable: 'Lieferobjekt', criterion: 'Abnahmekriterium' },
  'acceptance_items.kind': { criterion: 'Kriterium', defect: 'Mangel' },
  'milestone_history.date_kind': { plan: 'Plantermin', forecast: 'Prognose' },
};
const BOOLEAN = new Set(['done', 'excused', 'escalate']);
// Große technische Inhalte: nur vermerken, nicht anzeigen
const SUMMARIZED = new Set(['snapshot', 'checked', 'draft']);
const LONG = 160;
// Höchstzahl anderer Objekte, die zu einer Aktion einzeln genannt werden
const MAX_RELATED = 10;

function fieldLabel(table, column) {
  return BY_TABLE[table]?.[column] ?? FIELDS[column] ?? column;
}

// Fremdschlüssel einer Tabelle (Spalte -> Tabelle), je Verbindung zwischengespeichert
const fkCache = new WeakMap();
function foreignKeys(db, table) {
  let perDb = fkCache.get(db);
  if (!perDb) fkCache.set(db, (perDb = new Map()));
  if (!perDb.has(table)) {
    perDb.set(
      table,
      new Map(
        db
          .prepare(`PRAGMA foreign_key_list(${table})`)
          .all()
          .map((f) => [f.from, f.table]),
      ),
    );
  }
  return perDb.get(table);
}

// Lesbare Bezeichnung einer Zeile („S-01 Erika Muster“, „R-003 Lieferverzug“)
function rowLabel(db, table, id, cache) {
  const key = `${table}:${id}`;
  if (cache.has(key)) return cache.get(key);
  let label = `#${id}`;
  if (/^[a-z_]+$/.test(table)) {
    const row = db.prepare(`SELECT * FROM ${table} WHERE rowid = ?`).get(id);
    if (row) {
      const name =
        row.title || row.name || row.term || row.label || row.text || row.function_area || '';
      label = [row.code, name].filter(Boolean).join(' ') || label;
    } else {
      label = `#${id} (gelöscht)`;
    }
  }
  cache.set(key, label);
  return label;
}

// Einen gespeicherten Wert für die Anzeige aufbereiten: { text, long }
function formatValue(db, table, column, value, cache) {
  if (value === null || value === undefined || value === '') return { text: '–', empty: true };
  if (SUMMARIZED.has(column)) return { text: '(gespeichert)' };
  if (BOOLEAN.has(column)) return { text: Number(value) ? 'ja' : 'nein' };
  const map = VALUES[`${table}.${column}`] ?? VALUES[column];
  if (map && Object.hasOwn(map, value)) return { text: map[value] };
  const ref = foreignKeys(db, table).get(column);
  if (ref && Number.isInteger(Number(value))) return { text: rowLabel(db, ref, value, cache) };
  const s = String(value);
  if (/^\d{4}-\d{2}-\d{2}$/.test(s)) return { text: formatDate(s) };
  if (/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(s)) return { text: formatDateTime(s) };
  if (typeof value === 'number')
    return { text: value.toLocaleString('de-DE', { maximumFractionDigits: 2 }) };
  return { text: s, long: s.length > LONG || s.includes('\n') };
}

// Zeitpunkt (UTC) in Ortszeit TT.MM.JJJJ HH:MM:SS
function formatTimestamp(date) {
  const p = (n) => String(n).padStart(2, '0');
  return `${p(date.getDate())}.${p(date.getMonth() + 1)}.${date.getFullYear()} ${p(date.getHours())}:${p(date.getMinutes())}:${p(date.getSeconds())}`;
}
const parseUtc = (s) => new Date(String(s).includes('T') ? s : `${String(s).replace(' ', 'T')}Z`);

function originLabel(origin) {
  if (!origin) return '';
  if (origin === 'Migration') return 'Programmaktualisierung';
  if (origin === 'npm run seed:demo') return 'Demo-Daten erzeugt';
  return origin;
}

const OWN_VERB = { insert: 'Angelegt', update: 'Geändert', delete: 'Gelöscht' };
const PART_VERB = { insert: 'hinzugefügt', update: 'geändert', delete: 'entfernt' };

// Ein Eintrag des Prüfprotokolls als Anzeigeobjekt
function describe(db, ownTable, e, cache) {
  const changes = JSON.parse(e.changes || '{}');
  if (e.op === 'event') {
    return {
      title: changes.Ereignis || (Object.hasOwn(changes, 'Import') ? 'Importiert' : 'Ereignis'),
      fields: Object.entries(changes)
        .filter(([k, v]) => k !== 'Ereignis' && v !== '' && v !== null)
        .map(([label, v]) => ({
          label,
          value: /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/.test(v)
            ? { text: formatDateTime(v) }
            : { text: String(v) },
        })),
    };
  }
  const own = e.tbl === ownTable;
  const part = own ? '' : partName(db, e, changes, cache);
  let title = own
    ? OWN_VERB[e.op]
    : `${TABLE_LABELS[e.tbl] ?? e.tbl}${part ? ` „${part}“` : ''} ${PART_VERB[e.op]}`;
  // Archivieren und Wiederherstellen eigens benennen
  if (own && e.op === 'update' && Object.keys(changes).includes('archived_at')) {
    const [, now] = changes.archived_at;
    if (Object.keys(changes).length === 1) title = now ? 'Archiviert' : 'Wiederhergestellt';
  }
  if (e.tbl === 'links') {
    const to = changes.to_type?.[0] ?? changes.to_type?.[1];
    const toId = changes.to_id?.[0] ?? changes.to_id?.[1];
    const target = REGISTRY[to] ? rowLabel(db, REGISTRY[to].table, toId, cache) : `#${toId}`;
    return {
      title: e.op === 'delete' ? 'Verknüpfung entfernt' : 'Verknüpfung hinzugefügt',
      fields: [{ label: REGISTRY[to]?.label ?? 'Ziel', value: { text: target } }],
    };
  }
  const parentColumn = own ? null : findParentColumn(e.tbl);
  const fields = Object.entries(changes)
    .filter(([col]) => !HIDDEN.has(col) && col !== parentColumn)
    .filter(([col]) => !(own && e.op === 'update' && col === 'archived_at' && title !== 'Geändert'))
    .map(([col, [before, after]]) => {
      const label = fieldLabel(e.tbl, col);
      const oldV = formatValue(db, e.tbl, col, before, cache);
      const newV = formatValue(db, e.tbl, col, after, cache);
      if (e.op === 'insert') return { label, value: newV };
      if (e.op === 'delete') return { label, value: oldV };
      return { label, old: oldV, value: newV };
    })
    // Beim Anlegen und Löschen nur befüllte Felder
    .filter((f) => f.old || !f.value.empty);
  return { title, fields, op: e.op };
}

// Kurzname eines Teils (Checklistenpunkt, Teilnehmer, RACI-Zelle …) aus den gespeicherten
// Werten, sonst aus der aktuellen Zeile
const PART_TEXT = ['text', 'criterion', 'requirement', 'label', 'description', 'note', 'body'];
const PART_REF = ['stakeholder_id', 'column_id', 'depends_on_id'];
function partName(db, e, changes, cache) {
  const pick = (col) => {
    const pair = changes[col];
    return pair ? (pair[1] ?? pair[0]) : undefined;
  };
  let row = null;
  const current = (col) => {
    if (row === null && /^[a-z_]+$/.test(e.tbl))
      row = db.prepare(`SELECT * FROM ${e.tbl} WHERE rowid = ?`).get(e.row_id) ?? {};
    return row?.[col];
  };
  const parent = findParentColumn(e.tbl);
  for (const col of PART_TEXT) {
    const v = pick(col) ?? current(col);
    if (v) return String(v).length > 60 ? `${String(v).slice(0, 57)}…` : String(v);
  }
  for (const col of PART_REF) {
    if (col === parent) continue;
    const v = pick(col) ?? current(col);
    if (v) return formatValue(db, e.tbl, col, v, cache).text;
  }
  return '';
}

// Spalte, über die eine Teil-Tabelle an ihrem Objekt hängt (wird nicht angezeigt)
const PARENT_COLUMNS = {
  acceptance_items: 'acceptance_id',
  diary_additions: 'entry_id',
  expectations: 'stakeholder_id',
  stakeholder_contacts: 'stakeholder_id',
  comm_stakeholder: 'stakeholder_id',
  wp_checklist: 'wp_id',
  wp_dependencies: 'wp_id',
  raci_cells: 'wp_id',
  milestone_history: 'milestone_id',
  supplier_checklist: 'supplier_id',
  meeting_attendees: 'meeting_id',
};
const findParentColumn = (table) => PARENT_COLUMNS[table] ?? null;

// Was dieselbe Aktion an anderen Objekten geändert hat (z. B. Abnahme setzt Meilensteinstatus,
// Protokoll legt Aufgaben an): kurz, mit Verweis auf das andere Objekt
function addRelated(db, type, entityId, groups, cache) {
  const byAction = new Map(groups.filter((g) => g.action).map((g) => [g.action, g]));
  if (!byAction.size) return;
  const ids = [...byAction.keys()];
  const rows = db
    .prepare(
      `SELECT * FROM audit_log WHERE action_id IN (${ids.map(() => '?').join(', ')})
       AND NOT (entity_type IS ? AND entity_id IS ?) AND op != 'event' ORDER BY id`,
    )
    .all(...ids, type, entityId);
  // Große Aktionen (z. B. Demo-Daten) nur zusammengefasst nennen
  const objects = new Map();
  for (const e of rows) {
    if (!tableOf(e.entity_type) || !e.entity_id) continue;
    if (!objects.has(e.action_id)) objects.set(e.action_id, new Set());
    objects.get(e.action_id).add(`${e.entity_type}:${e.entity_id}`);
  }
  for (const [action, set] of objects) {
    if (set.size <= MAX_RELATED) continue;
    byAction.get(action).items.push({
      title: `… und ${set.size} weitere Einträge geändert`,
      fields: [],
      related: true,
    });
  }
  const seen = new Set();
  for (const e of rows) {
    const otherTable = tableOf(e.entity_type);
    if (!otherTable || !e.entity_id) continue;
    if (objects.get(e.action_id).size > MAX_RELATED) continue;
    const g = byAction.get(e.action_id);
    const other = rowLabel(db, otherTable, e.entity_id, cache);
    const what = TABLE_LABELS[otherTable] ?? e.entity_type;
    const own = e.tbl === otherTable;
    if (own && e.op === 'update') {
      const d = describe(db, otherTable, e, cache);
      g.items.push({ ...d, title: `${what} ${other} geändert`, related: true });
      continue;
    }
    // Anlegen/Löschen anderer Objekte oder ihrer Teile: nur einmal je Objekt nennen
    const key = `${e.action_id}:${e.entity_type}:${e.entity_id}:${e.op}:${own}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const verb = own ? { insert: 'angelegt', delete: 'gelöscht' }[e.op] : 'geändert';
    g.items.push({ title: `${what} ${other} ${verb}`, fields: [], related: true });
  }
}

// Zeitpunkt, ab dem das Prüfprotokoll gilt (Migration 010); Altbestand davor aus change_log
function auditSince(db) {
  return (
    db.prepare('SELECT applied_at FROM schema_migrations WHERE version = 10').get()?.applied_at ??
    null
  );
}

// Verlauf eines Objekts, neueste Aktion zuerst, zusammengefasst je Aktion.
// Liefert { groups: [{ at, actor, origin, items: [{ title, fields }] }], truncated }
function entityHistory(db, type, entityId, { limit = 300 } = {}) {
  const ownTable = tableOf(type);
  const cache = new Map();
  const rows = db
    .prepare(
      `SELECT * FROM audit_log WHERE entity_type = ? AND entity_id = ? ORDER BY id DESC LIMIT ?`,
    )
    .all(type, entityId, limit + 1);
  const truncated = rows.length > limit;
  const groups = [];
  for (const e of rows.slice(0, limit)) {
    const last = groups.at(-1);
    const item = describe(db, ownTable, e, cache);
    if (last && last.action && last.action === e.action_id) {
      last.items.push(item);
      continue;
    }
    const date = parseUtc(e.at);
    groups.push({
      action: e.action_id,
      time: date.getTime(),
      at: formatTimestamp(date),
      actor: e.actor || UNKNOWN,
      unknown: !e.actor,
      origin: originLabel(e.origin),
      items: [item],
    });
  }
  // Einträge einer Aktion in Reihenfolge des Geschehens
  for (const g of groups) g.items.reverse();
  addRelated(db, type, entityId, groups, cache);

  const since = auditSince(db);
  const legacy = db
    .prepare(
      `SELECT * FROM change_log WHERE entity_type = ? AND entity_id = ?
       ${since ? 'AND changed_at < ?' : ''} ORDER BY id DESC LIMIT ?`,
    )
    .all(...[type, entityId, ...(since ? [since] : []), limit]);
  for (const c of legacy) {
    const date = parseUtc(c.changed_at);
    const item = {
      title: 'Geändert',
      fields: [
        {
          label: c.field,
          ...(c.old_value ? { old: textValue(c.old_value) } : {}),
          value: textValue(c.new_value),
        },
      ],
    };
    const last = groups.at(-1);
    if (last && last.legacy && last.time === date.getTime()) {
      last.items.push(item);
      continue;
    }
    groups.push({
      legacy: true,
      time: date.getTime(),
      at: formatTimestamp(date),
      actor: UNKNOWN,
      unknown: true,
      origin: 'Änderungsverlauf vor Einführung des Prüfprotokolls',
      items: [item],
    });
  }
  groups.sort((a, b) => b.time - a.time);
  return { groups, truncated };
}

function textValue(v) {
  const s = String(v ?? '');
  if (!s) return { text: '–', empty: true };
  return { text: s, long: s.length > LONG || s.includes('\n') };
}

// Tabelle zu einem Objekttyp (auch Typen ohne REGISTRY-Eintrag, z. B. project)
const TYPE_TABLES = {
  project: 'projects',
  status_report: 'status_reports',
  heads_up: 'heads_up',
  handover: 'handover',
  access_note: 'access_notes',
  status_override: 'status_overrides',
  review_run: 'review_runs',
  raci_column: 'raci_columns',
};
function tableOf(type) {
  return REGISTRY[type]?.table ?? TYPE_TABLES[type] ?? null;
}

// Wer hat das Objekt angelegt und wann? { actor, at } aus dem Prüfprotokoll, null ohne Eintrag
// (angelegt vor Einführung des Prüfprotokolls)
function createdBy(db, type, id) {
  const table = tableOf(type);
  if (!table) return null;
  const e = db
    .prepare(
      `SELECT actor, at FROM audit_log WHERE tbl = ? AND row_id = ? AND op = 'insert'
       ORDER BY id LIMIT 1`,
    )
    .get(table, id);
  if (!e) return null;
  return { actor: e.actor || UNKNOWN, at: formatTimestamp(parseUtc(e.at)) };
}

// Bezeichnung eines vorhandenen Objekts („T-001 Firewall freischalten“), null wenn es fehlt
function objectLabel(db, type, id) {
  const table = tableOf(type);
  if (!table) return null;
  const exists = db.prepare(`SELECT 1 AS x FROM ${table} WHERE id = ?`).get(id);
  return exists ? rowLabel(db, table, id, new Map()) : null;
}

module.exports = {
  TABLE_LABELS,
  objectLabel,
  createdBy,
  FIELDS,
  BY_TABLE,
  HIDDEN,
  PARENT_COLUMNS,
  fieldLabel,
  formatValue,
  formatTimestamp,
  entityHistory,
  tableOf,
  UNKNOWN,
};
