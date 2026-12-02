// Wochenreview: Checkliste je Durchlauf mit Kennzahlen; Abschluss friert den Ampelstand ein
// (Trend-Basis) und erzeugt einen Entwurf für den Wochenrückblick im Tagebuch.
import { addDays } from '../lib/format.mjs';
import * as status from './status.mjs';
import * as cockpit from './cockpit.mjs';
import * as activity from './activity.mjs';
import * as tasks from './tasks.mjs';
import * as raid from './raid.mjs';
import * as diary from './diary.mjs';
import { lastExportDate } from './gaps.mjs';
export { lastCompletedOn } from './reviewlog.mjs';

export const ITEMS = [
  {
    key: 'tasks14',
    label:
      'Alle Aufgaben mit Fälligkeit in den nächsten 14 Tagen geprüft, Verantwortliche kontaktiert',
    url: '/aufgaben?sicht=14tage',
    linkLabel: 'Aufgaben der nächsten 14 Tage',
  },
  {
    key: 'suppliers',
    label: 'Zulieferer-Status abgefragt',
    url: '/lieferungen',
    linkLabel: 'Lieferungen',
  },
  {
    key: 'raid',
    label: 'RAID-Log: neue Risiken erfasst, Bewertungen angepasst, Maßnahmen nachverfolgt',
    url: '/raid?typ=risk',
    linkLabel: 'RAID-Log',
  },
  {
    key: 'overdue',
    label: 'Überfällige Punkte eskaliert oder neu terminiert (mit Begründung im Tagebuch)',
    url: '/aufgaben?sicht=heute',
    linkLabel: 'Überfällige Aufgaben',
  },
  {
    key: 'decisions',
    label: 'Offene Entscheidungen: Wer entscheidet bis wann?',
    url: '/entscheidungen',
    linkLabel: 'Entscheidungen',
  },
  {
    key: 'changes',
    label: 'Änderungsliste: Gibt es unbewertete Änderungswünsche?',
    url: '/aenderungen?status=beantragt',
    linkLabel: 'Beantragte Änderungen',
  },
  {
    key: 'milestones',
    label: 'Meilensteine: Termine noch haltbar? Ampel aktualisiert?',
    url: '/meilensteine',
    linkLabel: 'Meilensteine',
  },
  {
    key: 'status',
    label: 'Projektstatus aktualisiert (Dashboard): Ampeln geprüft, Überschreibungen noch gültig?',
    url: '/',
    linkLabel: 'Startseite',
  },
  {
    key: 'diary',
    label: 'Wöchentliche Zusammenfassung im Projekttagebuch eingetragen',
    url: '/tagebuch/neu?art=woche',
    linkLabel: 'Wochenrückblick',
  },
  {
    key: 'backup',
    label: 'Projekt exportiert (Datensicherung, statt „Änderungen committed und gepusht“)',
    url: '/projekte',
    linkLabel: 'Projekte',
  },
];
export const ITEM_KEYS = ITEMS.map((i) => i.key);

const plural = (n, one, many) => `${n} ${n === 1 ? one : many}`;
const fig = (level, text) => ({ level, text });

export function figures(store, today) {
  const g = cockpit.gather(store, today);
  const { ampeln } = cockpit.ampeln(store, today, g);
  const openTasks = g.taskRows.filter((t) => t.open);
  const counts = tasks.viewCounts(store, today);
  const overdueTasks = openTasks.filter((t) => t.overdue).length;
  const risks = raid.typeCounts(store, today);
  const msOverdue = g.ms.filter((m) => m.overdue).length;
  const deliveriesOverdue = g.deliveryRows.filter((d) => d.overdue && !d.delivered).length;
  const decOverdue = g.decRows.filter((d) => d.due.state === 'ueberfaellig').length;
  const askNow = g.deliveryRows.filter((d) => d.ask.state === 'jetzt').length;
  const openDeliveries = g.deliveryRows.filter((d) => !d.delivered).length;
  const crNew = g.crRows.filter((c) => c.status === 'beantragt');
  const crStale = g.crRows.filter((c) => c.pending.pending).length;
  const overdueTotal = overdueTasks + msOverdue + deliveriesOverdue + decOverdue;
  const missing = diary.reviewGaps(store, today);
  const bk = status.backupState(lastExportDate(store), today);
  const redMs = g.ms.filter((m) => m.ampel.value === 'rot').length;
  const yellowMs = g.ms.filter((m) => m.ampel.value === 'gelb').length;
  const manual = Object.values(ampeln).filter((a) => a.manual);
  return {
    tasks14: fig(
      counts['14tage'] + counts.heute ? 'warn' : 'ok',
      `${plural(counts['14tage'], 'Aufgabe', 'Aufgaben')} in den nächsten 14 Tagen fällig, ${plural(overdueTasks, 'Aufgabe', 'Aufgaben')} überfällig`,
    ),
    suppliers: fig(
      askNow || deliveriesOverdue ? 'warn' : 'ok',
      `${plural(openDeliveries, 'offene Lieferung', 'offene Lieferungen')}, ${askNow} jetzt nachfragen, ${deliveriesOverdue} überfällig`,
    ),
    raid: fig(
      risks.risk.high || risks.risk.stale ? 'warn' : 'ok',
      `${plural(risks.risk.open, 'offenes Risiko', 'offene Risiken')}, ${risks.risk.stale} länger als 14 Tage nicht geprüft, ${risks.risk.high} mit Risikowert ab 9; ${plural(risks.issue.open, 'offenes Issue', 'offene Issues')}`,
    ),
    overdue: fig(
      overdueTotal ? 'danger' : 'ok',
      overdueTotal
        ? `${overdueTotal} überfällig: ${plural(overdueTasks, 'Aufgabe', 'Aufgaben')}, ${plural(msOverdue, 'Meilenstein', 'Meilensteine')}, ${plural(deliveriesOverdue, 'Lieferung', 'Lieferungen')}, ${plural(decOverdue, 'Entscheidung', 'Entscheidungen')}`
        : 'Nichts überfällig',
    ),
    decisions: fig(
      g.decRows.length && (decOverdue || g.decRows.some((d) => !d.due_date)) ? 'warn' : 'ok',
      `${plural(g.decRows.length, 'offene Entscheidung', 'offene Entscheidungen')}, ${decOverdue} überfällig, ${g.decRows.filter((d) => !d.due_date).length} ohne Frist, ${g.decRows.filter((d) => !d.decider_id).length} ohne Entscheider`,
    ),
    changes: fig(
      crNew.length ? 'warn' : 'ok',
      `${plural(crNew.length, 'beantragte Änderung', 'beantragte Änderungen')} unbewertet${crStale ? `, ${crStale} davon länger als 7 Tage` : ''}`,
    ),
    milestones: fig(
      redMs ? 'danger' : yellowMs ? 'warn' : 'ok',
      `${plural(redMs, 'Meilenstein', 'Meilensteine')} rot, ${yellowMs} gelb, ${msOverdue} überfällig`,
    ),
    status: fig(
      ampeln.gesamt.value === 'rot' ? 'danger' : ampeln.gesamt.value === 'gelb' ? 'warn' : 'ok',
      `Gesamtampel: ${{ gruen: 'im Plan', gelb: 'Gefahr', rot: 'Plan verfehlt' }[ampeln.gesamt.value] || 'nicht bewertet'}${manual.length ? `; ${plural(manual.length, 'manuelle Überschreibung', 'manuelle Überschreibungen')} aktiv` : ''}`,
    ),
    diary: fig(
      missing.length ? 'warn' : 'ok',
      missing.length
        ? `Wochenrückblick fehlt für ${missing.map((m) => m.label).join(', ')}`
        : 'Kein Wochenrückblick offen',
    ),
    backup: fig(bk.state === 'ok' ? 'ok' : 'warn', bk.text),
  };
}

const enrich = (r) =>
  r
    ? {
        ...r,
        checked: (r.checked || []).filter((k) => ITEM_KEYS.includes(k)),
        open: !r.completed_on,
      }
    : null;

export const getRun = (store, id) => enrich(store.get('review_runs', id));
export const currentRun = (store) => enrich(store.all('review_runs').find((r) => !r.completed_on));
export const listRuns = (store, limit = 12) =>
  [...store.all('review_runs')]
    .sort((a, b) => b.id - a.id)
    .slice(0, limit)
    .map(enrich);

export function start(store, today) {
  const cur = currentRun(store);
  if (cur) return cur.id;
  return store.action(
    'Wochenreview starten',
    () => store.insert('review_runs', { started_on: today, checked: [] }).id,
  );
}

export function toggle(store, runId, key) {
  const run = getRun(store, runId);
  if (!run || !run.open || !ITEM_KEYS.includes(key)) return false;
  const checked = run.checked.includes(key)
    ? run.checked.filter((k) => k !== key)
    : [...run.checked, key];
  store.action('Wochenreview: Punkt abhaken', () =>
    store.update('review_runs', runId, { checked }),
  );
  return true;
}

export function diaryDraft(store, today, ampelValue) {
  const from = addDays(today, -7);
  return {
    kind: 'woche',
    entry_date: today,
    ampel: ampelValue || '',
    achieved: activity.asText(activity.achievedSince(store, from)),
    missed: activity.asText(activity.missedUntil(store, today)),
    new_risks: activity.asText(activity.newRisksSince(store, from)),
    decisions_note: activity.asText(activity.decisionsSince(store, from)),
    next_week: activity.asText(activity.plannedUntil(store, today, 7)),
    mood: '',
  };
}

export function complete(store, runId, today) {
  const run = getRun(store, runId);
  if (!run || !run.open) return null;
  const values = cockpit.ampelValues(cockpit.ampeln(store, today).ampeln);
  const draft = diaryDraft(store, today, values.gesamt);
  store.action('Wochenreview abschließen', () =>
    store.update('review_runs', runId, { completed_on: today, snapshot: values, draft }),
  );
  return getRun(store, runId);
}
