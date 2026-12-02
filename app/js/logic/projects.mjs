// Projektauftrag (Tabelle projects, eine Zeile id 1) mit Erfolgskriterien, Rahmenbedingungen
// und Versionshistorie.
import { text, required, isoDate, requiredDate, number } from '../lib/validate.mjs';

export const LABELS = {
  name: 'Projektname',
  client: 'Auftraggeber',
  manager: 'Projektleitung',
  deputy: 'Vertretung',
  start_date: 'Projektstart',
  end_date: 'Projektende',
  budget_total: 'Budgetrahmen',
  budget_external: 'davon extern',
  effort_internal_pt: 'intern (PT)',
  approved_on: 'Freigabe am',
  approved_by: 'Freigabe durch',
  background: 'Ausgangslage',
  main_goal: 'Hauptziel',
  scope_in: 'Im Umfang enthalten',
  scope_out: 'Nicht im Umfang',
  tolerance_days: 'Toleranz Termin (Tage)',
  tolerance_budget_pct: 'Toleranz Budget (%)',
};
export const FIELDS = Object.keys(LABELS);

export const projectSchema = {
  name: required('Projektname'),
  client: text(200),
  manager: text(200),
  deputy: text(200),
  start_date: isoDate,
  end_date: isoDate,
  budget_total: number(),
  budget_external: number(),
  effort_internal_pt: number(),
  approved_on: isoDate,
  approved_by: text(200),
  background: text(5000),
  main_goal: text(1000),
  scope_in: text(5000),
  scope_out: text(5000),
  tolerance_days: number(),
  tolerance_budget_pct: number(),
};

export function validateProject(d) {
  if (d.start_date && d.end_date && d.end_date < d.start_date)
    return { end_date: 'Das Projektende darf nicht vor dem Start liegen.' };
  return null;
}

// Empfohlene Angaben: Speichern geht ohne sie, fehlende erscheinen unter „Lücken & Hinweise“.
// Dieselbe Liste markiert die Felder im Formular als „empfohlen“ (eine Quelle für beides).
export const RECOMMENDED = {
  client: 'Kein Auftraggeber eingetragen.',
  manager: 'Keine Projektleitung eingetragen.',
  start_date: 'Kein Projektstart eingetragen.',
  end_date: 'Kein Projektende eingetragen.',
  budget_total: 'Kein Budgetrahmen eingetragen (Grundlage der Budget-Ampel).',
  approved_on: 'Der Projektauftrag ist noch nicht freigegeben.',
  background: 'Die Ausgangslage fehlt: Warum gibt es dieses Projekt?',
  main_goal: 'Das Hauptziel fehlt.',
  scope_in: 'Es ist nicht beschrieben, was im Umfang enthalten ist.',
  scope_out: 'Es ist nicht beschrieben, was ausdrücklich nicht zum Umfang gehört.',
  tolerance_days: 'Keine Termintoleranz festgelegt.',
  tolerance_budget_pct: 'Keine Budgettoleranz festgelegt.',
};
export const CRITERION_RECOMMENDED = {
  metric: 'Messgröße',
  target: 'Zielwert',
  method: 'Messmethode',
};
export const CONSTRAINT_RECOMMENDED = { requirement: 'Vorgabe' };

const isEmpty = (v) => v == null || String(v).trim() === '';

// Hinweise zum Projektauftrag (für „Lücken & Hinweise“ und die Projektauftragsseite)
export function hints(project, criteria = [], constraints = []) {
  const out = Object.entries(RECOMMENDED)
    .filter(([k]) => isEmpty(project[k]))
    .map(([, msg]) => msg);
  if (!criteria.length) out.push('Noch kein messbares Erfolgskriterium.');
  for (const c of criteria) {
    const missing = Object.entries(CRITERION_RECOMMENDED)
      .filter(([k]) => isEmpty(c[k]))
      .map(([, label]) => label);
    if (missing.length) out.push(`Erfolgskriterium „${c.criterion}“: ${missing.join(', ')} fehlt.`);
  }
  for (const c of constraints) {
    if (isEmpty(c.requirement)) out.push(`Rahmenbedingung „${c.area}“: Die Vorgabe fehlt.`);
  }
  return out;
}

export const criterionSchema = {
  criterion: required('Kriterium'),
  metric: text(200),
  target: text(200),
  method: text(200),
};
export const constraintSchema = { area: required('Bereich', 100), requirement: text(1000) };
export const versionSchema = {
  version: required('Version', 20),
  version_date: requiredDate('Das Datum'),
  description: required('Änderung', 1000),
  approved_by: text(200),
};

export const get = (store) => store.get('projects', 1);

export function projectHints(store) {
  return hints(get(store) || {}, listCriteria(store), listConstraints(store));
}

// Anfangsdaten eines neuen Projekts (innerhalb von store.createProject)
export function initProject(store) {
  store.insert('project_versions', {
    version: '1.0',
    version_date: store.today(),
    description: 'Erstfassung',
  });
  store.update('projects', 1, { doc_version: '1.0' });
}

export function update(store, data) {
  store.action('Projektauftrag bearbeiten', () =>
    store.update('projects', 1, Object.fromEntries(FIELDS.map((k) => [k, data[k] ?? null]))),
  );
}

export const listCriteria = (store) =>
  store
    .active('project_criteria')
    .sort((a, b) => (a.position ?? 0) - (b.position ?? 0) || a.id - b.id);

export function addCriterion(store, d) {
  const pos = Math.max(0, ...store.all('project_criteria').map((c) => c.position || 0)) + 1;
  store.action('Erfolgskriterium hinzufügen', () =>
    store.insert('project_criteria', { position: pos, ...d }),
  );
}

export function archiveCriterion(store, id) {
  store.action('Erfolgskriterium entfernen', () => store.archive('project_criteria', id));
}

export const listConstraints = (store) => store.active('project_constraints');

export function addConstraint(store, d) {
  store.action('Rahmenbedingung hinzufügen', () => store.insert('project_constraints', d));
}

export function archiveConstraint(store, id) {
  store.action('Rahmenbedingung entfernen', () => store.archive('project_constraints', id));
}

export const listVersions = (store) =>
  [...store.all('project_versions')].sort((a, b) => b.id - a.id);

export function addVersion(store, d) {
  store.action('Version des Projektauftrags festhalten', () => {
    store.insert('project_versions', d);
    store.update('projects', 1, { doc_version: d.version });
  });
}
