import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore, createProjectStore, auditOf } from './helpers.mjs';

test('Bearbeiter ist der angemeldete Benutzer', async () => {
  const store = await createStore({ user: 'Erika Muster' });
  assert.equal(store.state.user.name, 'Erika Muster');
  assert.match(store.state.user.login, /^user\d+$/);
});

test('Projekt anlegen: Registry, Projektzeile, Prüfprotokoll', async () => {
  const store = await createProjectStore();
  assert.equal(store.state.projects.length, 1);
  assert.equal(store.state.projects[0].name, 'Testprojekt');
  assert.equal(store.get('projects', 1).client, 'Auftraggeber');
  const audit = await auditOf(store, 'project', 1);
  assert.equal(audit.length, 1);
  assert.equal(audit[0].op, 'insert');
  assert.equal(audit[0].actor, 'Test');
  assert.equal(audit[0].origin, 'Projekt anlegen');
  assert.deepEqual(audit[0].changes.name, [null, 'Testprojekt']);
});

test('Änderungen protokollieren nur geänderte Felder, eine Aktion = eine Aktions-ID', async () => {
  const store = await createProjectStore();
  const s = store.action('Anlegen', () => {
    const row = store.insert('stakeholders', { code: 'S-01', name: 'Anna', role: 'Key User' });
    store.insert('expectations', { stakeholder_id: row.id, text: 'Schnell' });
    return row;
  });
  store.action('Ändern', () => store.update('stakeholders', s.id, { name: 'Anna', role: 'PO' }));
  store.action('Nichts', () => store.update('stakeholders', s.id, { role: 'PO' }));
  const audit = await auditOf(store, 'stakeholder', s.id);
  assert.equal(audit.length, 3);
  assert.equal(audit[0].action_id, audit[1].action_id);
  assert.equal(audit[1].tbl, 'expectations');
  assert.deepEqual(audit[2].changes, { role: ['Key User', 'PO'] });
});

test('Fehler in einer Aktion rollt alles zurück (auch Zähler)', async () => {
  const store = await createProjectStore();
  store.action('ok', () => store.insert('tasks', { code: 'T-001', title: 'A' }));
  assert.throws(() =>
    store.action('kaputt', () => {
      store.nextNumber('T');
      store.insert('tasks', { title: 'B' });
      store.update('tasks', 1, { title: 'geändert' });
      throw new Error('Abbruch');
    }),
  );
  assert.equal(store.all('tasks').length, 1);
  assert.equal(store.get('tasks', 1).title, 'A');
  assert.equal(store.project.meta.counters.T, undefined);
  store.action('neu', () => store.insert('tasks', { title: 'C' }));
  assert.equal(store.all('tasks')[1].id, 2);
});

test('Daten überstehen das Neuladen; Löschen entfernt Zeilen und Protokoll', async () => {
  const store = await createProjectStore();
  store.action('x', () => {
    store.nextNumber('T');
    store.insert('tasks', { code: 'T-001', title: 'A' });
    store.insert('tasks', { code: 'T-002', title: 'B' });
  });
  store.action('y', () => store.remove('tasks', 2));
  await store.flush();
  const uid = store.uid;
  await store.openProject(uid);
  assert.deepEqual(
    store.all('tasks').map((t) => t.title),
    ['A'],
  );
  assert.equal(store.project.meta.counters.T, 1);
  assert.equal(store.project.meta.seq.tasks, 2);
  await store.deleteProject(uid);
  assert.equal(store.state.projects.length, 0);
  assert.equal(store.project, null);
  assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM row').get().n, 0);
  assert.equal(store.db.prepare('SELECT COUNT(*) AS n FROM audit').get().n, 0);
});

test('Ereignisse ohne Datenänderung landen im Prüfprotokoll', async () => {
  const store = await createProjectStore();
  store.action('Export', () => store.event('project', 1, { Ereignis: 'Exportiert' }));
  const audit = await auditOf(store, 'project', 1);
  assert.equal(audit.at(-1).op, 'event');
  assert.equal(audit.at(-1).changes.Ereignis, 'Exportiert');
});

test('Änderungen außerhalb einer Aktion werden abgewiesen', async () => {
  const store = await createProjectStore();
  assert.throws(() => store.insert('tasks', { title: 'x' }), /store.action/);
  assert.throws(() => store.all('gibtsnicht'), /Unbekannte Tabelle/);
});
