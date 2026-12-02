// Fachlogik der Planungs- und Steuerungsmodule (Store auf fake-indexeddb)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createProjectStore, auditOf } from './helpers.mjs';
import * as SH from '../app/js/logic/stakeholders.mjs';
import * as W from '../app/js/logic/workpackages.mjs';
import * as RACI from '../app/js/logic/raci.mjs';
import * as M from '../app/js/logic/milestones.mjs';
import * as T from '../app/js/logic/tasks.mjs';
import * as R from '../app/js/logic/raid.mjs';
import * as D from '../app/js/logic/decisions.mjs';
import * as C from '../app/js/logic/changes.mjs';
import * as S from '../app/js/logic/suppliers.mjs';
import * as DL from '../app/js/logic/deliveries.mjs';
import * as I from '../app/js/logic/interfaces.mjs';
import { forEntity, linkByCode } from '../app/js/logic/references.mjs';

const TODAY = '2026-03-02';

test('IDs: Stakeholder zweistellig, Arbeitspakete hierarchisch, nie wiederverwendet', async () => {
  const store = await createProjectStore();
  assert.equal(store.get('stakeholders', SH.create(store, { name: 'A' })).code, 'S-01');
  const ap1 = W.create(store, { title: 'Server' });
  const ap2 = W.create(store, { title: 'Client' });
  const ap21 = W.create(store, { title: 'UI', parent_id: ap2 });
  W.setArchived(store, ap21, true);
  const ap22 = W.create(store, { title: 'Druck', parent_id: ap2 });
  assert.deepEqual(
    [ap1, ap2, ap21, ap22].map((id) => store.get('work_packages', id).code),
    ['AP-1', 'AP-2', 'AP-2.1', 'AP-2.2'],
  );
  assert.equal(
    W.checkParent(store, ap22, ap2),
    'Das Paket kann nicht einem eigenen Unterpaket untergeordnet werden.',
  );
});

test('Arbeitspakete: Summen aus Unterpaketen, zirkuläre Abhängigkeit abgewiesen', async () => {
  const store = await createProjectStore();
  const p = W.create(store, { title: 'P' });
  const a = W.create(store, { title: 'A', parent_id: p, effort_plan: 4 });
  const b = W.create(store, { title: 'B', parent_id: p, effort_plan: 6 });
  assert.equal(W.getWithMeta(store, p, TODAY).effort_plan, 10);
  assert.equal(W.addDependency(store, a, b).ok, true);
  assert.match(W.addDependency(store, b, a).error, /Zirkuläre/);
  W.setStatus(store, a, 'erledigt');
  assert.equal(store.get('work_packages', a).progress, 100);
});

test('RACI: genau ein A, mindestens ein R; Zellen im Verlauf des Arbeitspakets', async () => {
  const store = await createProjectStore();
  const wp = W.create(store, { title: 'Server' });
  const col1 = RACI.addColumn(store, { label: 'Architekt' });
  const col2 = RACI.addColumn(store, { label: 'Betrieb' });
  RACI.setCell(store, wp, col1, 'A');
  assert.deepEqual(RACI.getMatrix(store).rows[0].check.problems, ['Kein R (niemand führt aus)']);
  RACI.setCell(store, wp, col2, 'R');
  assert.equal(RACI.getMatrix(store).invalidCount, 0);
  RACI.setCell(store, wp, col2, '');
  assert.equal(store.all('raci_cells').length, 1);
  const audit = await auditOf(store, 'work_package', wp);
  assert.ok(audit.some((a) => a.tbl === 'raci_cells' && a.op === 'delete'));
});

test('Meilenstein: Verschiebung nur mit Begründung, landet in der Terminhistorie', async () => {
  const store = await createProjectStore();
  const id = M.create(store, { title: 'Go-live', plan_date: '2026-06-01' });
  const data = { ...store.get('milestones', id), plan_date: '2026-06-15' };
  assert.equal(M.update(store, id, data, TODAY).ok, false);
  assert.equal(M.update(store, id, { ...data, shift_reason: 'Lieferverzug' }, TODAY).ok, true);
  const h = M.listHistory(store, id);
  assert.equal(h.length, 1);
  assert.equal(h[0].old_date, '2026-06-01');
});

test('Aufgaben: Sichten und Überfälligkeit', async () => {
  const store = await createProjectStore();
  T.register.create(store, { title: 'Alt', due_date: '2026-03-01', status: 'offen' });
  T.register.create(store, { title: 'Bald', due_date: '2026-03-10', status: 'offen' });
  T.register.create(store, { title: 'Hängt', status: 'blockiert' });
  const c = T.viewCounts(store, TODAY);
  assert.deepEqual([c.alle, c.heute, c['14tage'], c.blockiert], [3, 1, 1, 1]);
  assert.equal(T.listItems(store, TODAY, { view: 'heute' })[0].overdue, true);
  assert.ok(
    T.listItems(store, TODAY, { view: 'blockiert' })[0].hints.includes(
      'Blockiert, aber nicht notiert, woran es hängt.',
    ),
  );
});

test('RAID: Codes je Typ, Risiko in Issue umwandeln (eine Aktion, verknüpft)', async () => {
  const store = await createProjectStore();
  const r = R.create(
    store,
    { type: 'risk', title: 'Verzug', probability: 3, impact: 4, status: 'offen' },
    TODAY,
  );
  const d = R.create(store, { type: 'dependency', title: 'Firewall', status: 'offen' }, TODAY);
  assert.equal(store.get('raid_items', r).code, 'R-001');
  assert.equal(store.get('raid_items', d).code, 'D-001');
  assert.equal(R.getDetail(store, r, TODAY).cls.escalate, true);
  const res = R.convertToIssue(store, r, TODAY);
  assert.equal(res.code, 'I-001');
  assert.equal(store.get('raid_items', r).status, 'eingetreten');
  assert.equal(R.convertToIssue(store, r, TODAY).existing, true);
  assert.deepEqual(
    forEntity(store, 'raid_item', r).mentioned.map((x) => x.code),
    ['I-001'],
  );
  const audit = await auditOf(store, 'raid_item', res.issueId);
  assert.equal(new Set(audit.map((a) => a.action_id)).size, 1);
});

test('Entscheidungen: Datum beim Beschluss, überholt nur mit Verweis', async () => {
  const store = await createProjectStore();
  const a = D.create(store, { title: 'SSO?', status: 'beschlossen' }, TODAY);
  assert.equal(store.get('decisions', a).decided_on, TODAY);
  const b = D.create(store, { title: 'Doch nicht', status: 'vorgeschlagen' }, TODAY);
  assert.equal(
    D.checkSuperseded(store, a, a),
    'Eine Entscheidung kann sich nicht selbst ersetzen.',
  );
  D.update(
    store,
    a,
    { ...store.get('decisions', a), status: 'überholt', superseded_by_id: b },
    TODAY,
  );
  assert.equal(D.getDetail(store, a, TODAY).supersededBy.code, 'E-002');
});

test('Änderungen: Summen genehmigter Anträge gegen den Projektauftrag', async () => {
  const store = await createProjectStore({
    project: { budget_total: 100000, end_date: '2026-12-31' },
  });
  C.create(
    store,
    {
      title: 'A',
      status: 'genehmigt',
      cost_eur: 5000,
      shift_days: 10,
      effort_pt: 4,
      effort_external_pt: 1,
    },
    TODAY,
  );
  C.create(store, { title: 'B', status: 'abgelehnt', cost_eur: 9000 }, TODAY);
  const s = C.summary(store, TODAY);
  assert.equal(s.budget.current, 105000);
  assert.equal(s.endDate.current, '2027-01-10');
  assert.equal(s.effort.delta, 3);
  assert.equal(
    C.validate({ effort_pt: 1, effort_external_pt: 2 }).effort_external_pt.length > 0,
    true,
  );
});

test('Lieferanten: Checkliste, Lieferungscode am Lieferanten, Mangel setzt Status', async () => {
  const store = await createProjectStore();
  const s = S.create(store, { name: 'Nordlicht' });
  assert.equal(S.listChecklist(store, s).total, 8);
  const d1 = DL.createDelivery(store, { supplier_id: s, title: 'Server', status: 'geliefert' });
  const d2 = DL.createDelivery(store, { supplier_id: s, title: 'Lizenz' });
  assert.deepEqual(
    [d1, d2].map((id) => store.get('deliveries', id).code),
    ['L-01.1', 'L-01.2'],
  );
  DL.createDefect(store, { delivery_id: d1, title: 'RAM fehlt', status: 'offen' }, TODAY);
  assert.equal(store.get('deliveries', d1).status, 'Mangel');
  assert.equal(store.get('defects', 1).code, 'MG-001');
});

test('Schnittstellen: eingefrorene Spezifikation nur mit genehmigtem CR änderbar', async () => {
  const store = await createProjectStore();
  const id = I.create(store, { name: 'ERP-API', spec_status: 'eingefroren', spec_version: '1.0' });
  const before = store.get('interfaces', id);
  const change = { ...before, spec_version: '2.0' };
  assert.match(I.checkFrozen(store, before, change).change_ref, /CR-ID/);
  const cr = C.create(store, { title: 'API v2', status: 'beantragt' }, TODAY);
  assert.match(
    I.checkFrozen(store, before, { ...change, change_ref: 'cr-001' }).change_ref,
    /noch nicht genehmigt/,
  );
  C.setStatus(store, cr, 'genehmigt', TODAY);
  assert.equal(I.checkFrozen(store, before, { ...change, change_ref: 'CR-001' }), null);
  I.update(store, id, { ...change, change_ref: 'CR-001' });
  assert.equal(store.get('interfaces', id).spec_version, '2.0');
  const audit = await auditOf(store, 'interface', id);
  assert.equal(audit.at(-1).changes['Begründet durch'], 'CR-001');
  assert.equal(I.setSpecStatus(store, id, 'Entwurf').frozen, true);
});

test('Verknüpfungen per ID und Textverweise', async () => {
  const store = await createProjectStore();
  const t = T.register.create(store, { title: 'Nachfassen' });
  const r = R.create(
    store,
    { type: 'risk', title: 'Verzug', notes: 'siehe T-001', status: 'offen' },
    TODAY,
  );
  assert.equal(linkByCode(store, 'task', t, 'r-001').ok, true);
  assert.equal(linkByCode(store, 'raid_item', r, 'T-001').ok, false);
  assert.equal(linkByCode(store, 'task', t, 'X-999').ok, false);
  const refs = forEntity(store, 'task', t);
  assert.deepEqual(
    refs.linked.map((x) => x.code),
    ['R-001'],
  );
  assert.deepEqual(
    refs.mentioned.map((x) => x.code),
    ['R-001'],
  );
});

test('Abnahme: Kriterien aus dem Meilenstein, Ergebnis setzt Meilensteinstatus', async () => {
  const { default: _ } = { default: null };
  const AB = await import('../app/js/logic/acceptances.mjs');
  const store = await createProjectStore();
  const m = M.create(store, {
    title: 'Server',
    acceptance_criteria: '- erreichbar\n2) Backup getestet',
  });
  const { id } = AB.create(store, { milestone_id: m, result: 'offen' });
  assert.deepEqual(
    AB.getItems(store, id).criteria.map((c) => c.text),
    ['erreichbar', 'Backup getestet'],
  );
  assert.equal(store.get('milestones', m).status, 'in Abnahme');
  const res = AB.update(store, id, { result: 'mit Mängeln' });
  assert.deepEqual(res.milestoneChange, { code: 'M-01', from: 'in Abnahme', to: 'abgenommen' });
  assert.ok(
    AB.getDetail(store, id, TODAY).hints.includes(
      '„Mit Mängeln“ gewählt, aber keine Mängel erfasst.',
    ),
  );
});

test('Besprechung: Übernahme ist alles oder nichts und verknüpft mit dem Protokoll', async () => {
  const BP = await import('../app/js/logic/meetings.mjs');
  const store = await createProjectStore();
  const s = SH.create(store, { name: 'Anna' });
  const id = BP.create(
    store,
    { title: 'Jour fixe', meeting_date: TODAY, status: 'Entwurf' },
    { attendee: [s] },
    TODAY,
  );
  const meeting = store.get('meetings', id);
  const bad = BP.createFromProtocol(
    store,
    meeting,
    { tasks: [{ title: 'A' }], raid: [{ type: 'x', title: 'R' }] },
    TODAY,
  );
  assert.equal(bad.ok, false);
  assert.equal(store.all('tasks').length, 0);
  const ok = BP.createFromProtocol(
    store,
    meeting,
    {
      tasks: [{ title: 'Mock bauen', responsible_id: String(s) }],
      decisions: [{ title: 'SSO?', decision: 'Ja' }],
      raid: [{ type: 'risk', title: 'Verzug' }],
    },
    TODAY,
  );
  assert.equal(ok.ok, true);
  assert.equal(
    BP.createdSummary(ok.created),
    '1 Aufgabe, 1 Entscheidung, 1 RAID-Eintrag angelegt und mit dem Protokoll verknüpft.',
  );
  assert.equal(store.get('decisions', 1).status, 'beschlossen');
  assert.equal(BP.producedObjects(store, id).total, 3);
  assert.equal(BP.getDetail(store, id, TODAY).attendees.length, 1);
});

test('Statusbericht: eingefroren, Korrektur als neue Version, Trend-Basis', async () => {
  const SB = await import('../app/js/logic/statusreports.mjs');
  const CK = await import('../app/js/logic/cockpit.mjs');
  const store = await createProjectStore();
  const id = SB.create(store, { ...SB.draftFor(store, TODAY).values, summary: 'Gut' }, TODAY);
  const r = store.get('status_reports', id);
  assert.equal(r.code, 'SB-001');
  assert.throws(
    () => store.action('x', () => store.update('status_reports', id, { summary: 'anders' })),
    /unveränderlich/,
  );
  const v2 = SB.create(store, { ...SB.draftFor(store, TODAY, { basisId: id }).values }, TODAY);
  assert.equal(store.get('status_reports', v2).version, 2);
  assert.equal(SB.listItems(store, { aktuell: true }).length, 1);
  assert.equal(CK.baseline(store).label, 'Statusbericht SB-002');
});

test('Einarbeitung: Übersicht, Zusagen, Passwort-Warnung', async () => {
  const store = await createProjectStore();
  const H = await import('../app/js/logic/handover.mjs');
  H.createHandover(store, { deputy: 'B', commitments: '- Eins\n* Zwei\n' });
  H.createAccess(store, { system: 'Repo', location: 'token: abcdefgh1234' });
  const o = H.overview(store, '2026-01-10');
  assert.deepEqual(o.commitments.manual, ['Eins', 'Zwei']);
  assert.equal(o.latest.deputy, 'B');
  assert.deepEqual(o.access[0].secrets, ['Fundort']);
  assert.equal(o.totalMinutes, 80);
  assert.ok(H.validateHandover({ period_from: '2026-02-01', period_to: '2026-01-01' }).period_to);
});

test('Suche: Wortanfänge, Umlaute, ID zuerst, Archiv', async () => {
  const store = await createProjectStore();
  const S = await import('../app/js/logic/search.mjs');
  const t1 = T.register.create(store, { title: 'Prüfung der Schnittstelle', status: 'offen' });
  T.register.create(store, {
    title: 'Abnahmetest vorbereiten',
    status: 'offen',
    notes: 'Lange Notiz zur Prüfung der Schnittstellen und mehr',
  });
  let r = S.search(store, 'pruefung schnitt');
  assert.equal(r.total, 2);
  assert.ok(r.groups[0].hits[0].titleParts.some((p) => p.mark && p.text === 'Prüfung'));
  const code = store.get('tasks', t1).code;
  r = S.search(store, code);
  assert.equal(r.exact.id, t1);
  store.action('x', () => store.archive('tasks', t1, true));
  assert.equal(S.search(store, 'prüfung').total, 1);
  assert.equal(S.search(store, 'prüfung', { archived: true }).total, 2);
  assert.ok(S.search(store, '!!!').empty);
});
