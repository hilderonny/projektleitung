// Zentraler Datenspeicher. Das geöffnete Projekt liegt vollständig im Speicher (state.project),
// Lesen ist synchron. Jede Änderung läuft über store.action(herkunft, fn): fn ändert die Daten
// synchron über insert/update/remove; wirft fn, wird alles zurückgerollt (alles oder nichts).
// Danach schickt der Store die geänderten Zeilen samt Prüfprotokoll als einen Änderungssatz an
// den Server (Warteschlange, store.flush() wartet darauf). Jeder Änderungssatz nennt die
// Revision, auf der er beruht; hat inzwischen jemand anderes gespeichert, lehnt der Server ab
// (409). Der Store verwirft dann die eigenen ungespeicherten Änderungen, lädt das Projekt neu
// und meldet den Konflikt (state.conflict). Kein Zusammenführen.
//
// Das Prüfprotokoll entsteht hier zentral – Module schreiben nie selbst einen Verlauf.
// Bearbeiter ist der angemeldete Benutzer (der Server setzt ihn verbindlich).
import {
  ENTITIES,
  SCHEMA_VERSION,
  IGNORED_ON_UPDATE,
  IMMUTABLE,
  entityOf,
  emptyTables,
  migrateTables,
} from './schema.mjs';
import { todayIso } from '../lib/format.mjs';

const UID_RE = /^[0-9a-f]{16}$/;
export const isUid = (s) => typeof s === 'string' && UID_RE.test(s);

const clone = (v) => (v === undefined ? undefined : JSON.parse(JSON.stringify(v)));
const same = (a, b) => JSON.stringify(a ?? null) === JSON.stringify(b ?? null);

function randomHex(bytes) {
  const a = new Uint8Array(bytes);
  globalThis.crypto.getRandomValues(a);
  return Array.from(a, (b) => b.toString(16).padStart(2, '0')).join('');
}

// Felder der Registry, die aus der Projektzeile (projects, id 1) gespiegelt werden
const REGISTRY_FIELDS = ['name', 'client', 'manager', 'start_date', 'end_date', 'archived_at'];

export class Store {
  constructor({ backend, wrap = (x) => x, clock = () => new Date() } = {}) {
    this.backend = backend;
    this.clock = clock;
    this.state = wrap({
      ready: false,
      projects: [], // Registry
      project: null, // { uid, meta, tables }; meta.revision = Stand auf dem Server
      user: { id: '', login: '', name: '', role: '' }, // name = Anzeigename
      saveError: null,
      conflict: null, // Meldung, wenn eine Änderung wegen eines Konflikts verworfen wurde
      revision: 0, // zählt jede gespeicherte Änderung (für abgeleitete Ansichten)
    });
    this.pending = Promise.resolve();
    this.epoch = 0; // erhöht sich bei Konflikt/Fehler: wartende Änderungssätze verfallen
    this.tx = null; // laufende Aktion
  }

  // ---------- Grundlagen ----------
  now() {
    return this.clock().toISOString();
  }
  today() {
    return todayIso(this.clock());
  }

  // Angemeldeten Benutzer und Projektliste laden (wirft bei fehlender Anmeldung, status 401)
  async init() {
    const u = await this.backend.me();
    this.state.user = { id: u.id, login: u.name, name: u.display_name, role: u.role };
    await this.loadRegistry();
    this.state.ready = true;
  }

  async loadRegistry() {
    const list = await this.backend.listProjects();
    list.sort((a, b) => String(a.name).localeCompare(String(b.name), 'de'));
    this.state.projects = list.map((m) => ({
      uid: m.uid,
      demo: Boolean(m.demo),
      updated_at: m.updated_at,
      created_at: m.created_at,
      last_export_at: m.last_export_at || null,
      revision: m.revision ?? 0,
      updated_by: m.updated_by || '',
      ...Object.fromEntries(REGISTRY_FIELDS.map((f) => [f, m[f] ?? null])),
    }));
    return this.state.projects;
  }

  get project() {
    return this.state.project;
  }
  get uid() {
    return this.state.project?.uid ?? null;
  }

  async openProject(uid) {
    if (!isUid(uid)) throw new Error('Ungültige Projektkennung');
    await this.flush();
    return this.#load(uid);
  }

  async #load(uid) {
    let data;
    try {
      data = await this.backend.loadProject(uid);
    } catch (err) {
      if (err.status === 404) return null;
      throw err;
    }
    const meta = data.meta;
    if ((meta.schema ?? 1) > SCHEMA_VERSION) {
      const err = new Error(
        'Das Projekt wurde mit einer neueren Version der Anwendung gespeichert. Bitte die Seite neu laden.',
      );
      err.code = 'SCHEMA_NEWER';
      throw err;
    }
    const tables = { ...emptyTables(), ...data.tables };
    for (const t of Object.keys(tables)) tables[t].sort((a, b) => a.id - b.id);
    if ((meta.schema ?? 1) < SCHEMA_VERSION) {
      migrateTables(tables, meta.schema ?? 1);
      meta.schema = SCHEMA_VERSION;
      const res = await this.backend.migrate(uid, {
        base: meta.revision,
        schema: SCHEMA_VERSION,
        tables,
      });
      meta.revision = res.revision;
    }
    this.state.project = { uid, meta: { counters: {}, seq: {}, ...meta }, tables };
    return this.state.project;
  }

  closeProject() {
    this.state.project = null;
  }

  // ---------- Lesen ----------
  all(table) {
    this.#check(table);
    return this.state.project?.tables[table] ?? [];
  }
  active(table) {
    return this.all(table).filter((r) => !r.archived_at);
  }
  archived(table) {
    return this.all(table).filter((r) => r.archived_at);
  }
  get(table, id) {
    const n = Number(id);
    return this.all(table).find((r) => r.id === n) ?? null;
  }
  byCode(table, code) {
    return this.all(table).find((r) => r.code === code) ?? null;
  }
  where(table, pred) {
    return this.all(table).filter(pred);
  }
  setting(key) {
    return this.all('settings').find((r) => r.key === key)?.value ?? null;
  }

  // ---------- Schreiben ----------
  // Führt fn als eine Aktion aus (verschachtelte Aufrufe gehören zur äußeren Aktion).
  // actor: abweichender Urheber im Prüfprotokoll (z. B. „Demo-Daten“)
  action(origin, fn, { actor } = {}) {
    if (!this.state.project) throw new Error('Kein Projekt geöffnet');
    if (this.tx) return fn(this);
    const project = this.state.project;
    this.tx = {
      origin,
      actor,
      id: randomHex(8),
      touched: new Map(), // "tabelle:id" -> { table, id, before }
      audit: [],
      metaBefore: clone({ counters: project.meta.counters, seq: project.meta.seq }),
    };
    let result;
    try {
      result = fn(this);
    } catch (err) {
      this.#rollback();
      this.tx = null;
      throw err;
    }
    if (result && typeof result.then === 'function') {
      this.#rollback();
      this.tx = null;
      throw new Error('store.action erwartet eine synchrone Funktion');
    }
    const tx = this.tx;
    this.tx = null;
    if (tx.touched.size || tx.audit.length) this.#persist(project, tx);
    return result;
  }

  // Fügt eine Zeile ein; vergibt id, created_at, updated_at. Liefert die gespeicherte Zeile.
  insert(table, data) {
    this.#inTx(table);
    const meta = this.state.project.meta;
    const id = data.id ?? (meta.seq[table] = (meta.seq[table] || 0) + 1);
    if (data.id && data.id > (meta.seq[table] || 0)) meta.seq[table] = data.id;
    if (this.get(table, id)) throw new Error(`Doppelte ID ${id} in ${table}`);
    const ts = this.now();
    const row = { ...clean(data), id, created_at: ts, updated_at: ts };
    if (!('archived_at' in row)) row.archived_at = null;
    const list = this.state.project.tables[table];
    list.push(row);
    const stored = list[list.length - 1]; // ggf. reaktive Fassung
    this.#touch(table, id, null);
    const changes = {};
    for (const [k, v] of Object.entries(row))
      if (v !== null && v !== '' && !IGNORED_ON_UPDATE.has(k) && k !== 'created_at')
        changes[k] = [null, clone(v)];
    this.#audit('insert', table, row, changes);
    return stored;
  }

  // Ändert die übergebenen Felder; liefert die Zeile (oder null, wenn es sie nicht gibt).
  update(table, id, changes) {
    this.#inTx(table);
    const row = this.get(table, id);
    if (!row) return null;
    const diff = {};
    const values = clean(changes);
    for (const [k, v] of Object.entries(values)) {
      if (k === 'id' || k === 'created_at') continue;
      if (!same(row[k], v)) diff[k] = [clone(row[k] ?? null), clone(v)];
    }
    if (!Object.keys(diff).length) return row;
    const allowed = IMMUTABLE[table];
    if (allowed && Object.keys(diff).some((k) => !allowed.includes(k)))
      throw new Error('Dieser Eintrag ist unveränderlich. Legen Sie eine neue Version an.');
    this.#touch(table, row.id, clone(row));
    for (const k of Object.keys(diff)) row[k] = values[k];
    row.updated_at = this.now();
    this.#audit('update', table, row, diff);
    return row;
  }

  archive(table, id, archived = true) {
    return this.update(table, id, { archived_at: archived ? this.now() : null });
  }

  remove(table, id) {
    this.#inTx(table);
    if (IMMUTABLE[table])
      throw new Error('Dieser Eintrag ist unveränderlich und kann nicht gelöscht werden.');
    const list = this.state.project.tables[table];
    const idx = list.findIndex((r) => r.id === Number(id));
    if (idx < 0) return false;
    const row = list[idx];
    this.#touch(table, row.id, clone(row));
    const changes = {};
    for (const [k, v] of Object.entries(row))
      if (v !== null && v !== '' && !['created_at', 'updated_at'].includes(k))
        changes[k] = [clone(v), null];
    this.#audit('delete', table, row, changes);
    list.splice(idx, 1);
    return true;
  }

  // Projekteinstellung (Tabelle settings, Schlüssel/Wert)
  putProjectSetting(key, value) {
    const row = this.all('settings').find((r) => r.key === key);
    if (row) return this.update('settings', row.id, { value });
    return this.insert('settings', { key, value });
  }

  // Nächste Nummer für ein Präfix (nie zurückgesetzt, auch nicht nach Archivierung)
  nextNumber(prefix) {
    if (!this.tx) throw new Error('nextNumber nur innerhalb von store.action');
    const c = this.state.project.meta.counters;
    c[prefix] = (c[prefix] || 0) + 1;
    return c[prefix];
  }

  // Ereignis ohne Datenänderung im Prüfprotokoll (data.Ereignis = Titel im Verlauf)
  event(entityType, entityId, data) {
    if (!this.tx) throw new Error('event nur innerhalb von store.action');
    this.tx.audit.push(this.#auditEntry('event', null, null, entityType, entityId, data));
  }

  // Wartet, bis alle Änderungen gespeichert sind
  flush() {
    return this.pending;
  }

  // Abgleich mit dem Server (regelmäßig aus der Oberfläche): Projektliste neu laden; hat
  // jemand anderes das geöffnete Projekt geändert, wird es neu geladen. Liefert dann
  // { changedBy } (Anzeigename), sonst null.
  async refresh() {
    await this.flush();
    if (this.tx) return null;
    await this.loadRegistry();
    const uid = this.uid;
    if (!uid) return null;
    const reg = this.state.projects.find((p) => p.uid === uid);
    if (!reg) {
      this.closeProject();
      this.state.revision++;
      return { changedBy: '' };
    }
    if (reg.revision === this.state.project.meta.revision) return null;
    await this.#load(uid);
    this.state.revision++;
    return { changedBy: reg.updated_by };
  }

  // ---------- Projekte ----------
  // init(store): weitere Anfangsdaten in derselben Aktion (z. B. Version 1.0 des Auftrags)
  async createProject(data, { origin = 'Projekt anlegen', demo = false, uid, init, actor } = {}) {
    await this.flush();
    const newUid = uid || randomHex(8);
    await this.backend.createProject(newUid, { demo: demo ? 1 : 0, created_at: this.now() });
    await this.openProject(newUid);
    this.action(
      origin,
      () => {
        this.insert('projects', { ...data, id: 1 });
        init?.(this);
      },
      { actor },
    );
    await this.flush();
    await this.loadRegistry();
    return newUid;
  }

  // Endgültig löschen (nur nach Bestätigung in der Oberfläche)
  async deleteProject(uid) {
    if (!isUid(uid)) throw new Error('Ungültige Projektkennung');
    await this.flush();
    await this.backend.deleteProject(uid);
    if (this.uid === uid) this.closeProject();
    await this.loadRegistry();
  }

  // Metadaten direkt ändern (z. B. Zeitpunkt des letzten Exports), kein Fachdatum
  async patchMeta(uid, changes) {
    await this.flush();
    await this.backend.patchMeta(uid, changes);
    if (this.uid === uid) Object.assign(this.state.project.meta, changes);
    await this.loadRegistry();
  }

  // Prüfprotokoll eines Objekts (neueste zuerst)
  async auditFor(entityType, entityId, { uid = this.uid, limit = 300 } = {}) {
    await this.flush();
    const rows = await this.backend.audit(uid, {
      entity_type: entityType,
      entity_id: Number(entityId),
    });
    return rows.reverse().slice(0, limit);
  }

  async auditOfAction(actionId, { uid = this.uid } = {}) {
    await this.flush();
    return this.backend.audit(uid, { action_id: actionId });
  }

  async auditAll(uid = this.uid) {
    await this.flush();
    return this.backend.audit(uid);
  }

  // Schreibt ein vollständiges Projekt (Import); vorhandene Daten der UID werden ersetzt.
  // event: { origin, entityType, entityId, data } = Protokolleintrag zum Import
  async installProject({ meta, tables, audit = [], event }) {
    await this.flush();
    const uid = meta.uid;
    const entry = event && {
      ...this.#auditEntry('event', null, null, event.entityType, event.entityId, event.data),
      origin: event.origin,
      action_id: randomHex(8),
    };
    await this.backend.installProject(uid, {
      meta,
      tables,
      audit: audit.map(({ seq: _s, ...a }) => a),
      event: entry,
    });
    if (this.uid === uid) await this.#load(uid);
    await this.loadRegistry();
  }

  // ---------- intern ----------
  #check(table) {
    if (!ENTITIES[table]) throw new Error(`Unbekannte Tabelle: ${table}`);
  }
  #inTx(table) {
    this.#check(table);
    if (!this.tx) throw new Error('Änderungen nur innerhalb von store.action');
  }
  #touch(table, id, before) {
    const key = `${table}:${id}`;
    if (!this.tx.touched.has(key)) this.tx.touched.set(key, { table, id, before });
  }
  #auditEntry(op, table, row, entityType, entityId, changes) {
    return {
      at: this.now(),
      actor: this.tx?.actor ?? (this.state.user.name || ''),
      instance_id: this.state.user.login || '',
      action_id: this.tx?.id ?? '',
      origin: this.tx?.origin ?? '',
      op,
      tbl: table,
      row_id: row?.id ?? null,
      entity_type: entityType,
      entity_id: entityId == null ? null : Number(entityId),
      changes,
    };
  }
  #audit(op, table, row, changes) {
    if (op !== 'insert' && op !== 'delete' && !Object.keys(changes).length) return;
    const { entity_type, entity_id } = entityOf(table, row);
    this.tx.audit.push(this.#auditEntry(op, table, row, entity_type, entity_id, changes));
  }
  #rollback() {
    const { tables, meta } = this.state.project;
    for (const { table, id, before } of [...this.tx.touched.values()].reverse()) {
      const list = tables[table];
      const idx = list.findIndex((r) => r.id === id);
      if (before === null) {
        if (idx >= 0) list.splice(idx, 1);
      } else if (idx >= 0) {
        list.splice(idx, 1, before);
      } else {
        list.push(before);
        list.sort((a, b) => a.id - b.id);
      }
    }
    meta.counters = this.tx.metaBefore.counters;
    meta.seq = this.tx.metaBefore.seq;
  }

  #persist(project, tx) {
    const uid = project.uid;
    const puts = [];
    const dels = [];
    for (const { table, id } of tx.touched.values()) {
      const row = project.tables[table].find((r) => r.id === id);
      if (row) puts.push({ t: table, row: clone(row) });
      else dels.push([table, id]);
    }
    const updatedAt = this.now();
    const body = {
      base: project.meta.revision,
      puts,
      dels,
      audit: clone(tx.audit),
      meta: {
        counters: clone(project.meta.counters),
        seq: clone(project.meta.seq),
        updated_at: updatedAt,
      },
    };
    // Erwartete Revision nach dem Speichern: folgende Aktionen bauen darauf auf
    project.meta.revision = (project.meta.revision ?? 0) + 1;
    project.meta.updated_at = updatedAt;
    this.state.revision++;
    const epoch = this.epoch;
    this.pending = this.pending.then(async () => {
      if (epoch !== this.epoch) return; // nach Konflikt/Fehler verworfen
      try {
        await this.backend.commit(uid, body);
        this.state.saveError = null;
        const reg = this.state.projects.find((p) => p.uid === uid);
        if (reg) {
          Object.assign(reg, registryOf(project.tables), {
            updated_at: updatedAt,
            revision: body.base + 1,
            updated_by: this.state.user.name,
          });
        }
      } catch (err) {
        this.epoch++;
        if (err.status === 409) this.state.conflict = err.message;
        else
          this.state.saveError =
            (err?.message || String(err)) +
            ' Die letzte Änderung wurde nicht gespeichert; das Projekt wird neu geladen.';
        // Eigenen, nicht gespeicherten Stand verwerfen
        if (this.uid === uid) {
          try {
            await this.#load(uid);
            this.state.revision++;
          } catch {
            // Server nicht erreichbar: Meldung bleibt stehen
          }
        }
      }
    });
  }
}

// undefined-Werte entfernen (null bleibt als "leer" erhalten)
function clean(obj) {
  return Object.fromEntries(Object.entries(obj).filter(([, v]) => v !== undefined));
}

function registryOf(tables) {
  const p = tables.projects?.find((r) => r.id === 1) || {};
  return Object.fromEntries(REGISTRY_FIELDS.map((f) => [f, p[f] ?? null]));
}
