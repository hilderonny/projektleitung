// Projektdaten auf dem Server. Die Fachlogik läuft im Browser (Store); der Server speichert
// Änderungssätze einer Store-Aktion atomar und prüft dabei:
//   - Revision: jede Aktion beruht auf einer Revision des Projekts; ist sie veraltet
//     (jemand anderes hat inzwischen gespeichert), wird abgelehnt (409). Kein Zusammenführen.
//   - Struktur: nur bekannte Tabellen, Zeilen mit numerischer ID, gültige Feldnamen
//   - Unveränderlichkeit (IMMUTABLE) und Bearbeiter im Prüfprotokoll (aus der Anmeldung)
// Alle Funktionen sind synchron und erhalten die Datenbank als ersten Parameter.
import { TABLES, IMMUTABLE, SCHEMA_VERSION } from '../app/js/core/schema.mjs';
import { inTransaction } from './database.mjs';
import { ClientError } from './errors.mjs';

const UID_RE = /^[0-9a-f]{16}$/;
const FIELD_RE = /^[a-z_][a-z0-9_]*$/;
// Kopfdaten, die aus der Projektzeile (projects, id 1) in die Projektliste gespiegelt werden
const REGISTRY_FIELDS = ['name', 'client', 'manager', 'start_date', 'end_date', 'archived_at'];
const META_KEYS = ['schema', 'demo', 'counters', 'seq', 'created_at', 'updated_at'];
export const AUDIT_KEYS = [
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
// Bearbeiter, den der Browser selbst setzen darf (Demo-Projekt); sonst gilt der angemeldete Benutzer
const ALLOWED_ACTORS = new Set(['Demo-Daten']);

const isPlain = (v) => v !== null && typeof v === 'object' && !Array.isArray(v);
const isCount = (v) => Number.isInteger(v) && v >= 0;

function checkUid(uid) {
  if (typeof uid !== 'string' || !UID_RE.test(uid))
    throw new ClientError('Ungültige Projektkennung.');
}

function getProjectRow(db, uid) {
  return db.prepare('SELECT uid, revision, data FROM project WHERE uid = ?').get(uid);
}

function requireProject(db, uid) {
  checkUid(uid);
  const p = getProjectRow(db, uid);
  if (!p) throw new ClientError('Das Projekt gibt es nicht (mehr).', 404);
  return p;
}

function metaOf(p) {
  return { ...JSON.parse(p.data), uid: p.uid, revision: p.revision };
}

function checkRow(t, row) {
  if (!TABLES.includes(t)) throw new ClientError(`Unbekannte Tabelle: ${t}`);
  if (!isPlain(row) || !Number.isInteger(row.id) || row.id < 1)
    throw new ClientError(`Ungültige Zeile in ${t}.`);
  for (const k of Object.keys(row))
    if (!FIELD_RE.test(k)) throw new ClientError(`Ungültiges Feld in ${t}.`);
}

function checkCounters(obj) {
  if (obj === undefined) return {};
  if (!isPlain(obj) || !Object.values(obj).every(isCount))
    throw new ClientError('Ungültige Zähler.');
  return obj;
}

// Prüfprotokolleintrag: nur bekannte Felder, Bearbeiter aus der Anmeldung
function auditEntry(a, user) {
  if (!isPlain(a) || typeof a.at !== 'string' || typeof a.op !== 'string')
    throw new ClientError('Ungültiger Eintrag im Prüfprotokoll.');
  const e = Object.fromEntries(AUDIT_KEYS.map((k) => [k, a[k] ?? null]));
  if (user) {
    if (!ALLOWED_ACTORS.has(e.actor)) e.actor = user.display_name;
    e.instance_id = user.name;
  }
  return e;
}

function insertAudit(db, uid, entries) {
  const stmt = db.prepare(
    'INSERT INTO audit (p, entity_type, entity_id, action_id, data) VALUES (?, ?, ?, ?, ?)',
  );
  for (const e of entries)
    stmt.run(
      uid,
      e.entity_type ?? null,
      e.entity_id == null ? null : Number(e.entity_id),
      e.action_id ?? null,
      JSON.stringify(e),
    );
}

// Kopfdaten aus der Projektzeile übernehmen (der Server spiegelt selbst, nicht der Browser)
function registryFrom(db, uid) {
  const r = db.prepare("SELECT data FROM row WHERE p = ? AND t = 'projects' AND id = 1").get(uid);
  const row = r ? JSON.parse(r.data) : {};
  return Object.fromEntries(REGISTRY_FIELDS.map((f) => [f, row[f] ?? null]));
}

function saveMeta(db, uid, revision, meta) {
  db.prepare(
    'INSERT INTO project (uid, revision, data) VALUES (?, ?, ?) ON CONFLICT(uid) DO UPDATE SET revision = excluded.revision, data = excluded.data',
  ).run(uid, revision, JSON.stringify(meta));
}

// ---------- Lesen ----------

// Projektliste (Metadaten ohne Zähler)
export function listProjects(db) {
  return db
    .prepare('SELECT uid, revision, data FROM project')
    .all()
    .map((p) => {
      const { counters: _c, seq: _s, ...m } = metaOf(p);
      return m;
    });
}

// Ein Projekt vollständig: { meta, tables }
export function loadProject(db, uid) {
  const p = requireProject(db, uid);
  const tables = Object.fromEntries(TABLES.map((t) => [t, []]));
  for (const r of db.prepare('SELECT t, data FROM row WHERE p = ? ORDER BY t, id').iterate(uid))
    (tables[r.t] ||= []).push(JSON.parse(r.data));
  return { meta: metaOf(p), tables };
}

// Prüfprotokoll: { entity_type, entity_id } | { action_id } | alles; älteste zuerst, mit seq
export function readAudit(db, uid, query = {}) {
  requireProject(db, uid);
  let rows;
  if (query.action_id)
    rows = db
      .prepare('SELECT seq, data FROM audit WHERE p = ? AND action_id = ? ORDER BY seq')
      .all(uid, String(query.action_id));
  else if (query.entity_type)
    rows = db
      .prepare(
        'SELECT seq, data FROM audit WHERE p = ? AND entity_type = ? AND entity_id = ? ORDER BY seq',
      )
      .all(uid, String(query.entity_type), Number(query.entity_id));
  else rows = db.prepare('SELECT seq, data FROM audit WHERE p = ? ORDER BY seq').all(uid);
  return rows.map((r) => ({ ...JSON.parse(r.data), seq: r.seq }));
}

// ---------- Schreiben ----------

// Legt ein leeres Projekt an (die Projektzeile folgt als erste Aktion)
export function createProject(db, uid, meta, user) {
  checkUid(uid);
  if (getProjectRow(db, uid)) throw new ClientError('Das Projekt gibt es bereits.', 409);
  const m = {
    schema: SCHEMA_VERSION,
    demo: meta?.demo ? 1 : 0,
    counters: {},
    seq: {},
    created_at: String(meta?.created_at || new Date().toISOString()),
    updated_at: String(meta?.created_at || new Date().toISOString()),
    updated_by: user.display_name,
    last_export_at: null,
    ...Object.fromEntries(REGISTRY_FIELDS.map((f) => [f, null])),
  };
  saveMeta(db, uid, 0, m);
  return { ...m, uid, revision: 0 };
}

// Speichert den Änderungssatz einer Store-Aktion.
// body: { base, puts: [{ t, row }], dels: [[t, id]], audit: [...], meta: { counters, seq, updated_at } }
export function commit(db, uid, body, user) {
  if (!isPlain(body)) throw new ClientError('Ungültige Anfrage.');
  const puts = Array.isArray(body.puts) ? body.puts : [];
  const dels = Array.isArray(body.dels) ? body.dels : [];
  const audit = Array.isArray(body.audit) ? body.audit : [];
  for (const p of puts) checkRow(p?.t, p?.row);
  for (const d of dels)
    if (!Array.isArray(d) || !TABLES.includes(d[0]) || !Number.isInteger(d[1]))
      throw new ClientError('Ungültige Löschung.');
  const counters = checkCounters(body.meta?.counters);
  const seq = checkCounters(body.meta?.seq);
  const entries = audit.map((a) => auditEntry(a, user));

  return inTransaction(db, () => {
    const p = requireProject(db, uid);
    const meta = metaOf(p);
    if (body.base !== p.revision) {
      const by = meta.updated_by ? ` von ${meta.updated_by}` : '';
      throw new ClientError(
        `Das Projekt wurde inzwischen${by} geändert. Ihre letzte Änderung wurde nicht gespeichert; das Projekt wird neu geladen. Bitte wiederholen Sie die Änderung.`,
        409,
      );
    }
    const get = db.prepare('SELECT data FROM row WHERE p = ? AND t = ? AND id = ?');
    const put = db.prepare('INSERT OR REPLACE INTO row (p, t, id, data) VALUES (?, ?, ?, ?)');
    const del = db.prepare('DELETE FROM row WHERE p = ? AND t = ? AND id = ?');
    for (const { t, row } of puts) {
      const allowed = IMMUTABLE[t];
      const old = allowed && get.get(uid, t, row.id);
      if (old) {
        const before = JSON.parse(old.data);
        const keys = new Set([...Object.keys(before), ...Object.keys(row)]);
        for (const k of keys)
          if (
            k !== 'updated_at' &&
            !allowed.includes(k) &&
            JSON.stringify(before[k] ?? null) !== JSON.stringify(row[k] ?? null)
          )
            throw new ClientError(
              'Dieser Eintrag ist unveränderlich. Legen Sie eine neue Version an.',
            );
      }
      put.run(uid, t, row.id, JSON.stringify(row));
    }
    for (const [t, id] of dels) {
      if (IMMUTABLE[t])
        throw new ClientError('Dieser Eintrag ist unveränderlich und kann nicht gelöscht werden.');
      del.run(uid, t, id);
    }
    insertAudit(db, uid, entries);
    const next = {
      ...meta,
      counters,
      seq,
      ...registryFrom(db, uid),
      updated_at:
        typeof body.meta?.updated_at === 'string' ? body.meta.updated_at : meta.updated_at,
      updated_by: user.display_name,
    };
    delete next.uid;
    delete next.revision;
    saveMeta(db, uid, p.revision + 1, next);
    return { revision: p.revision + 1 };
  });
}

// Metadaten ohne Fachbezug ändern (nur Zeitpunkt des letzten Exports); keine neue Revision
export function patchMeta(db, uid, changes) {
  const p = requireProject(db, uid);
  const meta = JSON.parse(p.data);
  if (!isPlain(changes)) throw new ClientError('Ungültige Anfrage.');
  if ('last_export_at' in changes) meta.last_export_at = String(changes.last_export_at);
  saveMeta(db, uid, p.revision, meta);
  return {};
}

export function deleteProject(db, uid) {
  requireProject(db, uid);
  inTransaction(db, () => {
    db.prepare('DELETE FROM row WHERE p = ?').run(uid);
    db.prepare('DELETE FROM audit WHERE p = ?').run(uid);
    db.prepare('DELETE FROM project WHERE uid = ?').run(uid);
  });
  return {};
}

// Setzt ein vollständiges Projekt ein (Import); vorhandene Daten der UID werden ersetzt.
// body: { meta: { counters, seq, demo, created_at, updated_at, schema }, tables, audit, event }
// Das Prüfprotokoll der Datei bleibt unverändert; event (Importvermerk) erhält den Bearbeiter.
export function installProject(db, uid, body, user) {
  checkUid(uid);
  if (!isPlain(body) || !isPlain(body.tables)) throw new ClientError('Ungültige Projektdaten.');
  const rows = [];
  for (const [t, list] of Object.entries(body.tables)) {
    if (!Array.isArray(list)) throw new ClientError(`Tabelle ${t} ist ungültig.`);
    for (const row of list) {
      checkRow(t, row);
      rows.push([t, row]);
    }
  }
  const audit = (Array.isArray(body.audit) ? body.audit : []).map((a) => auditEntry(a, null));
  if (body.event) audit.push(auditEntry(body.event, user));
  const metaIn = isPlain(body.meta) ? body.meta : {};
  const meta = Object.fromEntries(META_KEYS.map((k) => [k, metaIn[k] ?? null]));
  meta.counters = checkCounters(metaIn.counters ?? {});
  meta.seq = checkCounters(metaIn.seq ?? {});
  meta.demo = metaIn.demo ? 1 : 0;
  meta.updated_by = user.display_name;
  meta.last_export_at = typeof metaIn.last_export_at === 'string' ? metaIn.last_export_at : null;
  return inTransaction(db, () => {
    const old = getProjectRow(db, uid);
    db.prepare('DELETE FROM row WHERE p = ?').run(uid);
    db.prepare('DELETE FROM audit WHERE p = ?').run(uid);
    const put = db.prepare('INSERT INTO row (p, t, id, data) VALUES (?, ?, ?, ?)');
    for (const [t, row] of rows) put.run(uid, t, row.id, JSON.stringify(row));
    insertAudit(db, uid, audit);
    const revision = (old?.revision ?? 0) + 1;
    saveMeta(db, uid, revision, { ...meta, ...registryFrom(db, uid) });
    return { revision };
  });
}

// Ersetzt die Zeilen eines Projekts nach einer Migration beim Öffnen (Revision bleibt geprüft)
export function replaceTables(db, uid, body, user) {
  const p = requireProject(db, uid);
  if (body?.base !== p.revision)
    throw new ClientError('Das Projekt wurde inzwischen geändert. Bitte laden Sie neu.', 409);
  const old = loadProject(db, uid);
  return installProject(
    db,
    uid,
    {
      meta: { ...old.meta, schema: body.schema },
      tables: body.tables,
      audit: readAudit(db, uid).map(({ seq: _s, ...a }) => a),
    },
    user,
  );
}
