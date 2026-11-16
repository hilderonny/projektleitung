const { test } = require('node:test');
const assert = require('node:assert/strict');
const { openDb } = require('../src/db');

function fresh() {
  const db = openDb(':memory:');
  db.exec('CREATE TABLE t (id INTEGER PRIMARY KEY, a TEXT, b TEXT)');
  return db;
}

test('DB: Zeilen sind einfache Objekte, run liefert lastInsertRowid', () => {
  const db = fresh();
  const info = db.prepare('INSERT INTO t (a) VALUES (?)').run('x');
  assert.equal(Number(info.lastInsertRowid), 1);
  const row = db.prepare('SELECT * FROM t').get();
  assert.deepStrictEqual(row, { id: 1, a: 'x', b: null });
  assert.equal(db.prepare('SELECT * FROM t WHERE id = 99').get(), undefined);
});

test('DB: Named-Parameter ignorieren unbenutzte Schlüssel, Arrays werden gespreizt', () => {
  const db = fresh();
  db.prepare('INSERT INTO t (a, b) VALUES (@a, @b)').run({ a: '1', b: '2', unused: 'z' });
  db.prepare('INSERT INTO t (a, b) VALUES (?, ?)').run(['3', '4']);
  const rows = db.prepare('SELECT a FROM t WHERE a IN (?, ?) ORDER BY a').all(['1', '3']);
  assert.deepStrictEqual(
    rows.map((r) => r.a),
    ['1', '3'],
  );
});

test('DB: pragma liefert Einzelwert und Zeilen', () => {
  const db = fresh();
  assert.equal(db.pragma('foreign_keys', { simple: true }), 1);
  assert.ok(Array.isArray(db.pragma('table_info(t)')));
});

test('DB: Transaktion bestätigt bei Erfolg und rollt bei Fehler komplett zurück', () => {
  const db = fresh();
  const ins = db.prepare('INSERT INTO t (a) VALUES (?)');
  const result = db.transaction(() => {
    ins.run('ok');
    return 42;
  })();
  assert.equal(result, 42);
  assert.throws(
    db.transaction(() => {
      ins.run('weg');
      throw new Error('boom');
    }),
    /boom/,
  );
  assert.deepStrictEqual(
    db
      .prepare('SELECT a FROM t')
      .all()
      .map((r) => r.a),
    ['ok'],
  );
});

test('DB: verschachtelte Transaktion – innerer Fehler wirkt auf die äußere nur, wenn er durchschlägt', () => {
  const db = fresh();
  const ins = db.prepare('INSERT INTO t (a) VALUES (?)');
  const inner = db.transaction(() => {
    ins.run('innen');
    throw new Error('innen kaputt');
  });
  // Äußere fängt den Fehler: nur der innere Teil wird zurückgenommen
  db.transaction(() => {
    ins.run('außen');
    try {
      inner();
    } catch {
      // bewusst ignoriert
    }
  })();
  // Äußere lässt den Fehler durch: alles zurück
  assert.throws(
    db.transaction(() => {
      ins.run('außen2');
      inner();
    }),
    /innen kaputt/,
  );
  assert.deepStrictEqual(
    db
      .prepare('SELECT a FROM t ORDER BY id')
      .all()
      .map((r) => r.a),
    ['außen'],
  );
});

test('DB: FTS5 ist verfügbar (Vorbereitung Volltextsuche)', () => {
  const db = fresh();
  db.exec('CREATE VIRTUAL TABLE idx USING fts5(body)');
  db.prepare('INSERT INTO idx (body) VALUES (?)').run('Lieferant Spezifikation');
  assert.equal(db.prepare('SELECT count(*) AS n FROM idx WHERE idx MATCH ?').get('lieferant').n, 1);
});
