// Export und Import einzelner Projekte als JSON-Datei (*.plprojekt.json).
// Die Datei beschreibt sich selbst (UID, Schema-Version) und enthält alle Tabellen samt
// Prüfprotokoll. Import: prüfen → Vorschau → einsetzen (neu / überschreiben / als Kopie).
// Kein Zusammenführen. Die Importdatei ist fremde Eingabe und wird streng geprüft.
import { TABLES, SCHEMA_VERSION, migrateTables, emptyTables } from './schema.mjs';
import { isUid } from './store.mjs';

export const FORMAT = 'projektleitung';
export const FORMAT_VERSION = 1;
export const EXT = '.plprojekt.json';
export const MAX_BYTES = 100 * 1024 * 1024;

const AUDIT_KEYS = [
  'at',
  'actor',
  'instance_id',
  'action_id',
  'origin',
  'op',
  'tbl',
  'row_id',
  'entity_type',
  'entity_id',
  'changes',
];
const META_KEYS = ['counters', 'seq', 'demo', 'created_at'];

const pad = (n) => String(n).padStart(2, '0');

export function exportFileName(name, now = new Date()) {
  const base =
    String(name || 'Projekt')
      .normalize('NFC')
      .replace(/[^\p{L}\p{N}_-]+/gu, '-')
      .replace(/-+/g, '-')
      .replace(/^-|-$/g, '')
      .slice(0, 60) || 'Projekt';
  return `${base}-${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}${EXT}`;
}

// Baut die Exportstruktur des geöffneten Projekts (store.project)
export async function exportProject(store) {
  const p = store.project;
  if (!p) throw new Error('Kein Projekt geöffnet');
  const audit = (await store.auditAll(p.uid)).map((a) =>
    Object.fromEntries(AUDIT_KEYS.map((k) => [k, a[k] ?? null])),
  );
  const data = {
    format: FORMAT,
    format_version: FORMAT_VERSION,
    schema: SCHEMA_VERSION,
    uid: p.uid,
    exported_at: store.now(),
    exported_by: store.state.user.name || '',
    exported_instance: store.state.user.login || '',
    meta: Object.fromEntries(META_KEYS.map((k) => [k, p.meta[k] ?? null])),
    tables: JSON.parse(JSON.stringify(p.tables)),
    audit,
  };
  return data;
}

export function importError(message) {
  const err = new Error(message);
  err.importError = true;
  return err;
}

const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isScalar = (v) => v === null || ['string', 'number', 'boolean'].includes(typeof v);

// Zeitpunkt der letzten inhaltlichen Änderung (für die Vorschau „welcher Stand ist neuer?“)
export function lastChange(tables, audit = []) {
  let max = null;
  for (const t of TABLES)
    for (const r of tables[t] || [])
      for (const k of ['updated_at', 'created_at', 'archived_at'])
        if (r[k] && (!max || r[k] > max)) max = r[k];
  for (const a of audit) if (a.op !== 'event' && a.at && (!max || a.at > max)) max = a.at;
  return max;
}

// Prüft den Dateiinhalt (Text) und liefert die Eckdaten. Wirft importError mit lesbarer Meldung.
export function parseImport(text) {
  if (typeof text !== 'string' || !text.length) throw importError('Die Datei ist leer.');
  if (text.length > MAX_BYTES) throw importError('Die Datei ist zu groß (höchstens 100 MB).');
  let data;
  try {
    data = JSON.parse(text);
  } catch {
    throw importError('Die Datei ist keine Projektdatei dieser Anwendung (kein gültiges JSON).');
  }
  if (!isPlain(data) || data.format !== FORMAT)
    throw importError('Die Datei ist keine Projektdatei dieser Anwendung.');
  if (data.format_version !== FORMAT_VERSION)
    throw importError('Das Dateiformat wird von dieser Version nicht unterstützt.');
  const schema = data.schema;
  if (!Number.isInteger(schema) || schema < 1)
    throw importError('Die Projektdatei hat keine gültige Versionsangabe.');
  if (schema > SCHEMA_VERSION)
    throw importError(
      'Die Projektdatei stammt aus einer neueren Version der Anwendung. Bitte die Seite neu laden und erneut versuchen.',
    );
  if (!isUid(data.uid)) throw importError('Die Projektdatei hat keine gültige Projektkennung.');
  if (!isPlain(data.tables)) throw importError('Die Projektdatei enthält keine Tabellen.');

  const tables = emptyTables();
  for (const [name, rows] of Object.entries(data.tables)) {
    if (!TABLES.includes(name)) throw importError(`Unbekannte Tabelle in der Datei: ${name}`);
    if (!Array.isArray(rows)) throw importError(`Tabelle ${name} ist ungültig.`);
    const ids = new Set();
    for (const row of rows) {
      if (!isPlain(row) || !Number.isInteger(row.id) || row.id < 1)
        throw importError(`Tabelle ${name} enthält eine ungültige Zeile.`);
      if (ids.has(row.id)) throw importError(`Tabelle ${name} enthält doppelte Zeilen.`);
      ids.add(row.id);
      for (const [k, v] of Object.entries(row)) {
        if (!/^[a-z_][a-z0-9_]*$/.test(k))
          throw importError(`Tabelle ${name} enthält ein ungültiges Feld.`);
        // Momentaufnahmen (Statusberichte, Review) sind verschachtelte JSON-Werte
        if (!isScalar(v) && !(isPlain(v) || Array.isArray(v)))
          throw importError(`Tabelle ${name} enthält einen ungültigen Wert.`);
      }
    }
    tables[name] = rows;
  }
  const projectRow = tables.projects.find((r) => r.id === 1);
  if (!projectRow || typeof projectRow.name !== 'string' || !projectRow.name.trim())
    throw importError('Die Projektdatei enthält keinen Projektauftrag.');

  const audit = Array.isArray(data.audit) ? data.audit : [];
  for (const a of audit)
    if (!isPlain(a) || typeof a.at !== 'string' || typeof a.op !== 'string')
      throw importError('Das Prüfprotokoll der Datei ist ungültig.');

  const metaIn = isPlain(data.meta) ? data.meta : {};
  const counters = isPlain(metaIn.counters) ? metaIn.counters : {};
  const seq = isPlain(metaIn.seq) ? metaIn.seq : {};
  for (const v of [...Object.values(counters), ...Object.values(seq)])
    if (!Number.isInteger(v) || v < 0) throw importError('Die Zähler der Datei sind ungültig.');
  // Zähler nie kleiner als vorhandene Zeilen (IDs werden nicht wiederverwendet)
  for (const t of TABLES) for (const r of tables[t]) if (r.id > (seq[t] || 0)) seq[t] = r.id;

  migrateTables(tables, schema);
  const counts = Object.fromEntries(TABLES.map((t) => [t, tables[t].length]));
  return {
    uid: data.uid,
    name: projectRow.name,
    client: projectRow.client ?? null,
    manager: projectRow.manager ?? null,
    archived_at: projectRow.archived_at ?? null,
    schema,
    exported_at: typeof data.exported_at === 'string' ? data.exported_at : null,
    exported_by: typeof data.exported_by === 'string' ? data.exported_by : '',
    exported_instance: typeof data.exported_instance === 'string' ? data.exported_instance : '',
    last_change: lastChange(tables, audit),
    counts,
    meta: {
      counters,
      seq,
      demo: metaIn.demo ? 1 : 0,
      created_at: typeof metaIn.created_at === 'string' ? metaIn.created_at : null,
    },
    tables,
    audit: audit.map((a) => Object.fromEntries(AUDIT_KEYS.map((k) => [k, a[k] ?? null]))),
  };
}

const MODE_LABEL = {
  neu: 'neu',
  ueberschreiben: 'überschreibt vorhandenes Projekt',
  kopie: 'als Kopie',
};

// Setzt ein geprüftes Projekt ein. mode: 'neu' | 'ueberschreiben' | 'kopie'
export async function commitImport(store, input, mode) {
  // Tiefe Kopie: die Vorschau kann ein reaktives Objekt (Proxy) übergeben
  const parsed = JSON.parse(JSON.stringify(input));
  const exists = store.state.projects.some((p) => p.uid === parsed.uid);
  let uid = parsed.uid;
  const tables = parsed.tables;
  const meta = { ...parsed.meta, schema: SCHEMA_VERSION, updated_at: store.now() };
  if (mode === 'neu') {
    if (exists)
      throw importError(
        'Dieses Projekt ist hier bereits vorhanden. Bitte wählen Sie, wie Sie fortfahren möchten.',
      );
  } else if (mode === 'ueberschreiben') {
    if (!exists)
      throw importError('Es gibt kein vorhandenes Projekt, das überschrieben werden könnte.');
  } else if (mode === 'kopie') {
    const a = new Uint8Array(8);
    globalThis.crypto.getRandomValues(a);
    uid = Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
    // Eine Kopie ist kein Demo-Projekt und erkennbar benannt
    meta.demo = 0;
    const p = tables.projects.find((r) => r.id === 1);
    p.name = `${p.name} (Kopie)`;
  } else {
    throw importError('Unbekannte Importart.');
  }
  meta.uid = uid;
  meta.created_at ||= store.now();
  await store.installProject({
    meta,
    tables,
    audit: parsed.audit,
    event: {
      origin: 'Import',
      entityType: 'project',
      entityId: 1,
      data: {
        Ereignis: 'Projekt importiert',
        Import: MODE_LABEL[mode],
        'Exportiert am': parsed.exported_at ?? '',
        'Exportiert von': parsed.exported_by ?? '',
        'Exportiert auf Instanz': parsed.exported_instance ?? '',
      },
    },
  });
  return { uid };
}
