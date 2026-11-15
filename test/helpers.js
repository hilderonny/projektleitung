const request = require('supertest');
const { load } = require('../src/config');
const { openDb } = require('../src/db');
const { migrate } = require('../src/db/migrate');
const { createApp } = require('../src/app');

const silent = { info() {}, warn() {}, error() {} };

function createTestDb() {
  const config = load();
  const db = openDb(':memory:');
  migrate(db, config.migrationsDir);
  return { db, config };
}

// Liefert einen Agent mit Cookies und eine Hilfsfunktion, die CSRF-Token automatisch mitsendet.
async function createClient() {
  const { db, config } = createTestDb();
  const app = createApp({ db, config, logger: silent });
  const agent = request.agent(app);
  agent.set('Host', 'localhost:3000');
  const home = await agent.get('/health');
  const csrfCookie = (home.headers['set-cookie'] || []).find((c) => c.startsWith('csrf='));
  const token = csrfCookie.split(';')[0].slice('csrf='.length);
  return {
    db,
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

module.exports = { createTestDb, createClient };
