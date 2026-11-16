// M5: reine Ampel-Regeln des Cockpits (services/status.js)
const test = require('node:test');
const assert = require('node:assert/strict');
const status = require('../src/services/status');

test('worstAmpel: schlechteste gewinnt, null zählt nicht', () => {
  assert.equal(status.worstAmpel(['gruen', 'gelb', 'gruen']), 'gelb');
  assert.equal(status.worstAmpel(['gruen', 'rot', 'gelb']), 'rot');
  assert.equal(status.worstAmpel([null, 'gruen']), 'gruen');
  assert.equal(status.worstAmpel([null, undefined]), null);
  assert.equal(status.worstAmpel([]), null);
});

test('Termine: schlechteste Meilenstein-Ampel, überfällige Arbeitspakete mindestens gelb', () => {
  assert.equal(status.termineAmpel({ milestoneAmpels: ['gruen', 'gruen'] }).value, 'gruen');
  assert.equal(status.termineAmpel({ milestoneAmpels: ['gruen', 'gelb'] }).value, 'gelb');
  assert.equal(status.termineAmpel({ milestoneAmpels: ['gelb', 'rot'] }).value, 'rot');
  const wp = status.termineAmpel({ milestoneAmpels: ['gruen'], overdueWorkPackages: 2 });
  assert.equal(wp.value, 'gelb');
  assert.match(wp.reasons.join(' '), /2 Arbeitspakete über dem Endtermin/);
  // ohne Meilensteine keine Aussage, ein überfälliges Paket genügt für gelb
  assert.equal(status.termineAmpel({}).value, null);
  assert.equal(status.termineAmpel({ overdueWorkPackages: 1 }).value, 'gelb');
  // Pluralisierung
  assert.match(
    status.termineAmpel({ milestoneAmpels: ['rot'] }).reasons.join(' '),
    /1 Meilenstein rot/,
  );
});

test('Budget: Zusatzkosten gegen Toleranz, Aufwandsprognose gegen Plan', () => {
  const base = { budgetTotal: 100000, tolerancePct: 10 };
  assert.equal(status.budgetAmpel({ ...base, approvedCost: 0 }).value, 'gruen');
  assert.equal(status.budgetAmpel({ ...base, approvedCost: 5000 }).value, 'gruen'); // genau halbe Toleranz
  assert.equal(status.budgetAmpel({ ...base, approvedCost: 5001 }).value, 'gelb');
  assert.equal(status.budgetAmpel({ ...base, approvedCost: 10000 }).value, 'gelb'); // genau Toleranz
  assert.equal(status.budgetAmpel({ ...base, approvedCost: 10001 }).value, 'rot');
  // bewertete, noch nicht genehmigte Anträge: gelb, wenn sie die Toleranz sprengen würden
  assert.equal(status.budgetAmpel({ ...base, approvedCost: 0, pendingCost: 12000 }).value, 'gelb');
  // Standardtoleranz 10 %, wenn im Projektauftrag keine steht
  assert.equal(status.budgetAmpel({ budgetTotal: 1000, approvedCost: 150 }).value, 'rot');
  // Aufwand: über Plan gelb, über Toleranz rot, im Plan grün
  assert.equal(
    status.budgetAmpel({ effortPlan: 100, effortForecast: 100, tolerancePct: 10 }).value,
    'gruen',
  );
  assert.equal(
    status.budgetAmpel({ effortPlan: 100, effortForecast: 105, tolerancePct: 10 }).value,
    'gelb',
  );
  assert.equal(
    status.budgetAmpel({ effortPlan: 100, effortForecast: 111, tolerancePct: 10 }).value,
    'rot',
  );
  // schlechtester Teil gewinnt; ohne Angaben keine Bewertung
  assert.equal(
    status.budgetAmpel({ ...base, approvedCost: 0, effortPlan: 100, effortForecast: 130 }).value,
    'rot',
  );
  assert.equal(status.budgetAmpel({}).value, null);
});

test('Umfang/Qualität: Abnahmen, Schnittstellen, Änderungsanträge', () => {
  assert.equal(status.umfangAmpel({}).value, null); // keine Daten
  assert.equal(status.umfangAmpel({ hasData: true }).value, 'gruen');
  assert.equal(status.umfangAmpel({ hasData: true, rejectedAcceptances: 1 }).value, 'rot');
  assert.equal(status.umfangAmpel({ hasData: true, acceptanceDefectsOverdue: 1 }).value, 'rot');
  assert.equal(
    status.umfangAmpel({ hasData: true, interfaceAmpels: ['gruen', 'rot'] }).value,
    'rot',
  );
  assert.equal(status.umfangAmpel({ hasData: true, interfaceAmpels: ['gelb'] }).value, 'gelb');
  assert.equal(status.umfangAmpel({ hasData: true, crOverTolerance: 1 }).value, 'gelb');
  assert.equal(status.umfangAmpel({ hasData: true, crUnevaluated: 2 }).value, 'gelb');
  assert.equal(status.umfangAmpel({ hasData: true, acceptanceDefectsOpen: 1 }).value, 'gelb');
  assert.match(
    status.umfangAmpel({ hasData: true, crOverTolerance: 1 }).reasons.join(' '),
    /1 Änderungsantrag über der Toleranz/,
  );
});

test('Ressourcen: überfällige Aufgaben, blockierte Pakete, Personalrisiken', () => {
  assert.equal(status.ressourcenAmpel({}).value, null);
  assert.equal(status.ressourcenAmpel({ hasData: true, openTasks: 5 }).value, 'gruen');
  assert.equal(
    status.ressourcenAmpel({ hasData: true, openTasks: 10, overdueTasks: 1 }).value,
    'gelb',
  );
  // ab 3 überfälligen und mindestens 30 % der offenen Aufgaben: rot
  assert.equal(
    status.ressourcenAmpel({ hasData: true, openTasks: 10, overdueTasks: 3 }).value,
    'rot',
  );
  assert.equal(
    status.ressourcenAmpel({ hasData: true, openTasks: 11, overdueTasks: 3 }).value,
    'gelb',
  );
  assert.equal(status.ressourcenAmpel({ hasData: true, blockedWorkPackages: 1 }).value, 'gelb');
  assert.equal(status.ressourcenAmpel({ hasData: true, unassignedWorkPackages: 1 }).value, 'gelb');
  assert.equal(status.ressourcenAmpel({ hasData: true, resourceRisksMedium: 1 }).value, 'gelb');
  assert.equal(status.ressourcenAmpel({ hasData: true, resourceRisksHigh: 1 }).value, 'rot');
});

test('Zulieferer: schlechteste Ampel von Lieferanten und Abhängigkeiten', () => {
  assert.equal(status.zuliefererAmpel({}).value, null);
  assert.equal(status.zuliefererAmpel({ supplierAmpels: ['gruen'] }).value, 'gruen');
  assert.equal(
    status.zuliefererAmpel({ supplierAmpels: ['gruen'], dependencyAmpels: ['gelb'] }).value,
    'gelb',
  );
  assert.equal(status.zuliefererAmpel({ supplierAmpels: ['rot', 'gelb'] }).value, 'rot');
});

test('Gesamtampel = schlechteste Dimension', () => {
  assert.equal(status.overallAmpel(['gruen', 'gelb', null, 'gruen', 'gruen']).value, 'gelb');
  assert.equal(status.overallAmpel(['gruen', 'gruen', 'rot', 'gelb', null]).value, 'rot');
  assert.equal(status.overallAmpel([null, null]).value, null);
});

test('Überschreibung ersetzt den Wert, behält aber den berechneten', () => {
  const computed = { value: 'rot', reasons: ['x'] };
  const auto = status.applyOverride(computed, null);
  assert.equal(auto.manual, false);
  assert.equal(auto.value, 'rot');
  const manual = status.applyOverride(computed, { id: 7, ampel: 'gelb', reason: 'Aufholplan' });
  assert.equal(manual.manual, true);
  assert.equal(manual.value, 'gelb');
  assert.equal(manual.computed, 'rot');
  assert.equal(manual.overrideReason, 'Aufholplan');
});

test('Trend: besser, gleich, schlechter, ohne Vergleich null', () => {
  assert.equal(status.ampelTrend('gruen', 'gelb').key, 'besser');
  assert.equal(status.ampelTrend('gruen', 'gelb').symbol, '↑');
  assert.equal(status.ampelTrend('gelb', 'gelb').key, 'gleich');
  assert.equal(status.ampelTrend('rot', 'gruen').key, 'schlechter');
  assert.equal(status.ampelTrend('rot', 'gruen').symbol, '↓');
  assert.equal(status.ampelTrend('gelb', null), null);
  assert.equal(status.ampelTrend(null, 'gelb'), null);
  assert.equal(status.ampelTrend('gelb', undefined), null);
});

test('Risikoveränderung seit dem letzten Bericht', () => {
  assert.equal(status.riskChange(undefined, 6).key, 'neu');
  assert.equal(status.riskChange(6, 6).key, 'gleich');
  assert.equal(status.riskChange(6, 9).key, 'hoeher');
  assert.equal(status.riskChange(9, 4).key, 'niedriger');
  assert.equal(status.riskChange(null, null).key, 'gleich');
});

test('Wochenreview: nach 7 Tagen ok, ab dem 8. Tag fällig, ohne Review "nie"', () => {
  const today = '2026-06-15';
  assert.equal(status.weeklyReviewState(null, today).state, 'nie');
  assert.equal(status.weeklyReviewState('2026-06-15', today).state, 'ok');
  assert.equal(status.weeklyReviewState('2026-06-08', today).state, 'ok'); // 7 Tage
  const late = status.weeklyReviewState('2026-06-07', today); // 8 Tage
  assert.equal(late.state, 'ueberfaellig');
  assert.equal(late.days, 8);
  assert.match(late.text, /07\.06\.2026/);
});

test('Datensicherung: nie, alt (> 7 Tage), ok', () => {
  const today = '2026-06-15';
  assert.equal(status.backupState(null, today).state, 'keine');
  assert.equal(status.backupState('2026-06-15', today).state, 'ok');
  assert.match(status.backupState('2026-06-15', today).text, /heute/);
  assert.match(status.backupState('2026-06-14', today).text, /gestern/);
  assert.equal(status.backupState('2026-06-08', today).state, 'ok');
  assert.equal(status.backupState('2026-06-07', today).state, 'alt');
});
