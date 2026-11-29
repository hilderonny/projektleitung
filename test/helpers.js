const request = require('supertest');
const { load } = require('../src/config');
const { openDb } = require('../src/db');
const { migrate } = require('../src/db/migrate');
const { createManager } = require('../src/db/manager');
const { createApp } = require('../src/app');
const { tableOf } = require('../src/services/auditview');

const silent = { info() {}, warn() {}, error() {} };

// In-Memory-Projektdatenbank mit allen Projekt-Migrationen (für Service-Tests)
function createTestDb() {
  const config = load();
  const db = openDb(':memory:');
  migrate(db, config.projectMigrationsDir);
  return { db, config };
}

// Manager im Speichermodus (Registry und Projekte im Arbeitsspeicher)
function createTestManager(config = load()) {
  return createManager({ ...config, dataDir: ':memory:', logger: silent });
}

// App auf einer fertigen Projektdatenbank (muss ein Projekt enthalten)
function appForDb(db, config = load(), logger = silent) {
  const manager = createTestManager(config);
  manager.adopt(db);
  return createApp({ manager, config, logger });
}

// Liefert einen Agent mit Cookies und eine Hilfsfunktion, die CSRF-Token automatisch mitsendet.
// `db` ist die Datenbank des zuletzt angelegten Projekts (je Projekt eine eigene Datenbank).
async function createClient() {
  const config = load();
  const manager = createTestManager(config);
  let last = null;
  const provision = manager.provision;
  manager.provision = () => {
    last = provision();
    return last;
  };
  const app = createApp({ manager, config, logger: silent });
  const agent = request.agent(app);
  agent.set('Host', 'localhost:3000');
  const home = await agent.get('/health');
  const csrfCookie = (home.headers['set-cookie'] || []).find((c) => c.startsWith('csrf='));
  const token = csrfCookie.split(';')[0].slice('csrf='.length);
  return {
    get db() {
      return last?.db;
    },
    manager,
    // UID und Datenbank eines Projekts über den Namen
    uidOf: (name) => manager.list({ archived: false }).find((p) => p.name === name)?.uid,
    dbOf: (name) => manager.get(manager.list().find((p) => p.name === name)?.uid),
    app,
    agent,
    token,
    get: (url) => agent.get(url),
    post: (url, body = {}) =>
      agent
        .post(url)
        .type('form')
        .send({ _csrf: token, ...body }),
  };
}

// Felder, die ein gerendertes Formular als „empfohlen“ markiert (Makro ui.field, recommended=true)
const recommendedIn = (html) =>
  [...html.matchAll(/<div class="field[^"]*" data-recommended[^>]*>\s*<label for="f-(\w+)"/g)].map(
    (m) => m[1],
  );

// Prüfprotokoll (audit_log) eines Objekts, älteste zuerst: [{ tbl, op, action, changes }]
function auditOf(db, type, id) {
  return db
    .prepare('SELECT * FROM audit_log WHERE entity_type = ? AND entity_id = ? ORDER BY id')
    .all(type, id)
    .map((e) => ({ tbl: e.tbl, op: e.op, action: e.action_id, changes: JSON.parse(e.changes) }));
}

// Einträge des Prüfprotokolls mit freier Bedingung (nur feste SQL-Texte aus Tests)
function auditRows(db, where, ...args) {
  return db
    .prepare(`SELECT * FROM audit_log WHERE ${where} ORDER BY id`)
    .all(...args)
    .map((e) => ({ tbl: e.tbl, op: e.op, action: e.action_id, changes: JSON.parse(e.changes) }));
}

// Werteverlauf einer Spalte eines Objekts als [[alt, neu], …], älteste zuerst. tbl: Tabelle
// (Standard: die Tabelle des Objekts selbst; für Teile wie Checklisten angeben)
function auditValues(db, type, id, column, tbl = tableOf(type)) {
  return auditOf(db, type, id)
    .filter((e) => e.tbl === tbl && e.changes[column])
    .map((e) => e.changes[column]);
}

module.exports = {
  createTestDb,
  createTestManager,
  appForDb,
  createClient,
  recommendedIn,
  auditOf,
  auditRows,
  auditValues,
};
