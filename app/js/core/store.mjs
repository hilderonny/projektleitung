// Zentraler Datenspeicher. Das geöffnete Projekt liegt vollständig im Speicher (state.project),
// Lesen ist synchron. Jede Änderung läuft über store.action(herkunft, fn): fn ändert die Daten
// synchron über insert/update/remove; wirft fn, wird alles zurückgerollt (alles oder nichts).
// Danach schreibt der Store die geänderten Zeilen samt Prüfprotokoll in einer
// IndexedDB-Transaktion (Warteschlange, store.flush() wartet darauf).
//
// Das Prüfprotokoll entsteht hier zentral – Module schreiben nie selbst einen Verlauf.
import {
  ENTITIES,
  TABLES,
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
  constructor({ storage, wrap = (x) => x, clock = () => new Date(), channel = null } = {}) {
    this.storage = storage;
    this.clock = clock;
    this.state = wrap({
      ready: false,
      projects: [], // Registry
      project: null, // { uid, meta, tables }
      user: { name: '', instanceId: '' },
      saveError: null,
      revision: 0, // zählt jede gespeicherte Änderung (für abgeleitete Ansichten)
    });
    this.pending = Promise.resolve();
    this.tx = null; // laufende Aktion
    this.channel = channel;
    if (channel) channel.onmessage = (e) => this.#onRemoteChange(e.data);
  }

  // ---------- Grundlagen ----------
  now() {
    return this.clock().toISOString();
  }
  today() {
    return todayIso(this.clock());
  }

  async init() {
    const s = this.storage;
    let instance = await s.settings.get('instance_id');
    if (!instance) {
      instance = { key: 'instance_id', value: randomHex(8) };
      await s.settings.put(instance);
    }
    const name = await s.settings.get('user_name');
    this.state.user = { name: name?.value || '', instanceId: instance.value };
    await this.loadRegistry();
    this.state.ready = true;
  }

  async setUserName(name) {
    const value = String(name || '').trim();
    await this.storage.settings.put({ key: 'user_name', value });
    this.state.user = { ...this.state.user, name: value };
  }

  async getSetting(key) {
    return (await this.storage.settings.get(key))?.value;
  }
  async putSetting(key, value) {
    await this.storage.settings.put({ key, value });
  }

  async loadRegistry() {
    const list = await this.storage.projects.toArray();
    list.sort((a, b) => String(a.name).localeCompare(String(b.name), 'de'));
    this.state.projects = list.map((m) => ({
      uid: m.uid,
      demo: Boolean(m.demo),
      updated_at: m.updated_at,
      created_at: m.created_at,
      last_export_at: m.last_export_at || null,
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
    const meta = await this.storage.projects.get(uid);
    if (!meta) return null;
    if ((meta.schema ?? 1) > SCHEMA_VERSION) {
      const err = new Error(
        'Das Projekt wurde mit einer neueren Version der Anwendung gespeichert. Bitte die Seite neu laden.',
      );
      err.code = 'SCHEMA_NEWER';
      throw err;
    }
    const rows = await this.storage.rows.where('p').equals(uid).toArray();
    const tables = emptyTables();
    for (const r of rows) {
      const { p: _p, t, ...row } = r;
      (tables[t] ||= []).push(row);
    }
    for (const t of Object.keys(tables)) tables[t].sort((a, b) => a.id - b.id);
    if ((meta.schema ?? 1) < SCHEMA_VERSION) {
      migrateTables(tables, meta.schema ?? 1);
      meta.schema = SCHEMA_VERSION;
      await this.#writeAll(uid, meta, tables);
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

  // ---------- Projekte ----------
  // init(store): weitere Anfangsdaten in derselben Aktion (z. B. Version 1.0 des Auftrags)
  async createProject(data, { origin = 'Projekt anlegen', demo = false, uid, init, actor } = {}) {
    await this.flush();
    const newUid = uid || randomHex(8);
    const ts = this.now();
    const meta = {
      uid: newUid,
      schema: SCHEMA_VERSION,
      demo: demo ? 1 : 0,
      counters: {},
      seq: {},
      created_at: ts,
      updated_at: ts,
    };
    await this.storage.projects.put(meta);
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
    const s = this.storage;
    await s.transaction('rw', s.projects, s.rows, s.audit, async () => {
      await s.rows.where('p').equals(uid).delete();
      await s.audit.where('p').equals(uid).delete();
      await s.projects.delete(uid);
    });
    if (this.uid === uid) this.closeProject();
    await this.loadRegistry();
    this.#broadcast(uid);
  }

  // Metadaten direkt ändern (z. B. Zeitpunkt des letzten Exports), kein Fachdatum
  async patchMeta(uid, changes) {
    await this.flush();
    await this.storage.projects.update(uid, changes);
    if (this.uid === uid) Object.assign(this.state.project.meta, changes);
    await this.loadRegistry();
  }

  // Prüfprotokoll eines Objekts (neueste zuerst)
  async auditFor(entityType, entityId, { uid = this.uid, limit = 300 } = {}) {
    await this.flush();
    const rows = await this.storage.audit
      .where('[p+entity_type+entity_id]')
      .equals([uid, entityType, Number(entityId)])
      .toArray();
    return rows.sort((a, b) => b.seq - a.seq).slice(0, limit);
  }

  async auditOfAction(actionId, { uid = this.uid } = {}) {
    await this.flush();
    return this.storage.audit.where('[p+action_id]').equals([uid, actionId]).toArray();
  }

  async auditAll(uid = this.uid) {
    await this.flush();
    return this.storage.audit.where('p').equals(uid).sortBy('seq');
  }

  // Schreibt ein vollständiges Projekt (Import). replace: vorhandene Daten der UID werden ersetzt.
  async installProject({ meta, tables, audit = [] }) {
    await this.flush();
    const uid = meta.uid;
    const s = this.storage;
    await s.transaction('rw', s.projects, s.rows, s.audit, async () => {
      await s.rows.where('p').equals(uid).delete();
      await s.audit.where('p').equals(uid).delete();
      await s.projects.put({ ...meta, ...registryOf(tables) });
      await s.rows.bulkAdd(flatRows(uid, tables));
      if (audit.length) await s.audit.bulkAdd(audit.map(({ seq: _s, ...a }) => ({ ...a, p: uid })));
    });
    if (this.uid === uid) await this.openProject(uid);
    await this.loadRegistry();
    this.#broadcast(uid);
  }

  // Zusätzlicher Protokolleintrag außerhalb einer Aktion (z. B. Import)
  async logEvent(uid, entityType, entityId, origin, data) {
    await this.flush();
    await this.storage.audit.add({
      ...this.#auditEntry('event', null, null, entityType, entityId, data),
      origin,
      action_id: randomHex(8),
      p: uid,
    });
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
      instance_id: this.state.user.instanceId || '',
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
      if (row) puts.push({ ...clone(row), p: uid, t: table });
      else dels.push([uid, table, id]);
    }
    const audit = tx.audit.map((a) => ({ ...clone(a), p: uid }));
    const meta = {
      ...clone(project.meta),
      ...registryOf(project.tables),
      updated_at: this.now(),
    };
    Object.assign(project.meta, { updated_at: meta.updated_at });
    this.state.revision++;
    const s = this.storage;
    this.pending = this.pending
      .then(() =>
        s.transaction('rw', s.projects, s.rows, s.audit, async () => {
          if (puts.length) await s.rows.bulkPut(puts);
          if (dels.length) await s.rows.bulkDelete(dels);
          if (audit.length) await s.audit.bulkAdd(audit);
          await s.projects.put(meta);
        }),
      )
      .then(() => {
        this.state.saveError = null;
        const reg = this.state.projects.find((p) => p.uid === uid);
        if (reg) {
          for (const f of REGISTRY_FIELDS) reg[f] = meta[f] ?? null;
          reg.updated_at = meta.updated_at;
        }
        this.#broadcast(uid);
      })
      .catch((err) => {
        this.state.saveError = err?.message || String(err);
      });
  }

  async #writeAll(uid, meta, tables) {
    const s = this.storage;
    await s.transaction('rw', s.projects, s.rows, async () => {
      await s.rows.where('p').equals(uid).delete();
      await s.rows.bulkAdd(flatRows(uid, tables));
      await s.projects.put(meta);
    });
  }

  #broadcast(uid) {
    try {
      this.channel?.postMessage({ type: 'changed', uid });
    } catch {
      // Kanal geschlossen
    }
  }

  async #onRemoteChange(msg) {
    if (msg?.type !== 'changed') return;
    await this.loadRegistry();
    if (this.uid && msg.uid === this.uid && !this.tx) {
      const exists = this.state.projects.some((p) => p.uid === msg.uid);
      if (exists) await this.openProject(msg.uid);
      else this.closeProject();
      this.state.revision++;
    }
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

function flatRows(uid, tables) {
  const out = [];
  for (const t of TABLES) for (const r of tables[t] || []) out.push({ ...clone(r), p: uid, t });
  return out;
}
