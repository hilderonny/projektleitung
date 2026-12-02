// Demo-Projekt: läuft fehlerfrei durch und füllt alle Module
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createStore } from './helpers.mjs';
import { createDemoProject } from '../app/js/logic/demo.mjs';
import * as cockpit from '../app/js/logic/cockpit.mjs';
import * as gaps from '../app/js/logic/gaps.mjs';
import * as timeline from '../app/js/logic/timeline.mjs';
import * as handover from '../app/js/logic/handover.mjs';
import { exportProject, parseImport } from '../app/js/core/transfer.mjs';

test('Demo-Projekt', async () => {
  const store = await createStore();
  const uid = await createDemoProject(store);
  assert.equal(store.state.project.meta.demo, 1);
  const count = (t) => store.active(t).length;
  for (const t of [
    'stakeholders',
    'work_packages',
    'milestones',
    'tasks',
    'raid_items',
    'decisions',
    'change_requests',
    'suppliers',
    'deliveries',
    'interfaces',
    'meetings',
    'diary_entries',
    'acceptances',
    'lessons',
    'glossary',
    'comm_events',
    'status_reports',
    'heads_up',
    'handover',
    'access_notes',
  ])
    assert.ok(count(t) > 0, `keine Daten in ${t}`);
  const today = store.today();
  cockpit.build(store, today);
  gaps.collect(store, today);
  timeline.build(store, today);
  handover.overview(store, today);
  const audit = await store.auditAll();
  assert.ok(audit.every((a) => a.actor === 'Demo-Daten'));
  const file = await exportProject(store, uid);
  assert.ok(parseImport(JSON.stringify(file)).tables);
});
