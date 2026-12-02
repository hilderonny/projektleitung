import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createProjectStore, createStore } from './helpers.mjs';
import {
  exportProject,
  parseImport,
  commitImport,
  exportFileName,
} from '../app/js/core/transfer.mjs';

async function exported() {
  const store = await createProjectStore();
  store.action('x', () => store.insert('tasks', { code: 'T-001', title: 'Aufgabe' }));
  const data = await exportProject(store);
  return { store, text: JSON.stringify(data) };
}

test('Dateiname aus Projektname und Datum', () => {
  assert.equal(
    exportFileName('Einführung ERP / Phase 1', new Date(2026, 2, 5)),
    'Einführung-ERP-Phase-1-2026-03-05.plprojekt.json',
  );
});

test('Export und Import in eine andere Installation', async () => {
  const { text } = await exported();
  const other = await createStore();
  const parsed = parseImport(text);
  assert.equal(parsed.name, 'Testprojekt');
  assert.equal(parsed.counts.tasks, 1);
  const { uid } = await commitImport(other, parsed, 'neu');
  await other.openProject(uid);
  assert.equal(other.all('tasks')[0].title, 'Aufgabe');
  const audit = await other.auditAll(uid);
  assert.ok(audit.some((a) => a.tbl === 'tasks' && a.op === 'insert'));
  assert.equal(audit.at(-1).changes.Ereignis, 'Projekt importiert');
});

test('Konflikt: neu abgewiesen, überschreiben und Kopie möglich', async () => {
  const { store, text } = await exported();
  const parsed = parseImport(text);
  await assert.rejects(commitImport(store, parsed, 'neu'), /bereits vorhanden/);
  store.action('y', () => store.update('tasks', 1, { title: 'lokal geändert' }));
  await commitImport(store, parsed, 'ueberschreiben');
  assert.equal(store.all('tasks')[0].title, 'Aufgabe');
  const { uid } = await commitImport(store, parsed, 'kopie');
  assert.notEqual(uid, parsed.uid);
  assert.equal(store.state.projects.length, 2);
  assert.ok(store.state.projects.some((p) => p.name === 'Testprojekt (Kopie)'));
});

test('Ungültige Dateien werden mit lesbarer Meldung abgewiesen', () => {
  const base = () => JSON.parse(JSON.stringify(valid));
  const valid = {
    format: 'projektleitung',
    format_version: 1,
    schema: 1,
    uid: '0123456789abcdef',
    tables: { projects: [{ id: 1, name: 'P' }] },
  };
  assert.equal(parseImport(JSON.stringify(valid)).name, 'P');
  const bad = [
    ['', /leer/],
    ['kein json', /kein gültiges JSON/],
    [JSON.stringify({ ...base(), format: 'x' }), /keine Projektdatei/],
    [JSON.stringify({ ...base(), schema: 99 }), /neueren Version/],
    [JSON.stringify({ ...base(), uid: '../etc' }), /Projektkennung/],
    [JSON.stringify({ ...base(), tables: { projects: [], evil: [] } }), /Unbekannte Tabelle/],
    [JSON.stringify({ ...base(), tables: { projects: [{ id: 'x' }] } }), /ungültige Zeile/],
    [JSON.stringify({ ...base(), tables: { projects: [{ id: 2, name: 'P' }] } }), /Projektauftrag/],
    [
      JSON.stringify({ ...base(), tables: { projects: [{ id: 1, name: 'P', 'a-b': 1 }] } }),
      /ungültiges Feld/,
    ],
  ];
  for (const [text, re] of bad) assert.throws(() => parseImport(text), re, text);
});
