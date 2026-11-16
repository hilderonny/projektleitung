// Ampel-, Überfälligkeits- und Kontaktlogik. Rein und deterministisch: "heute" wird immer übergeben.
const {
  diffDays,
  addDays,
  formatDate,
  isoWeek,
  weekFriday,
  addWorkdays,
} = require('../lib/format');

// Abgeschlossene Status über alle Module: danach gilt nichts mehr als überfällig.
const DONE_STATES = [
  'erledigt',
  'abgebrochen',
  'abgenommen',
  'geschlossen',
  'bestätigt',
  'widerlegt',
  'erfüllt',
  'beschlossen',
  'verworfen',
  'überholt',
  'umgesetzt',
  'getestet',
  'beantwortet',
  'behoben',
  'versendet',
  'genehmigt',
  // Lieferung ist angekommen (auch mit Mangel oder in Prüfung)
  'geliefert',
  'in Prüfung',
  'Mangel',
];
const DEFAULT_TOLERANCE_DAYS = 5; // Annahme, wenn im Projektauftrag keine Toleranz steht
const DEFAULT_TOLERANCE_PCT = 10;

// Überfällig: Fälligkeit liegt vor heute und der Status ist nicht abgeschlossen.
function isOverdue(due, status, today) {
  return Boolean(due) && due < today && !DONE_STATES.includes(status);
}

function manualAmpel(row) {
  if (!row.ampel_override) return null;
  return { value: row.ampel_override, manual: true, reason: row.override_reason || '' };
}

const auto = (value, reason) => ({ value, manual: false, reason });

// Abweichung in Tagen (Prognose minus Plan); ohne Prognose gilt der Plan.
function milestoneDeviation(plan, forecast) {
  if (!plan) return null;
  return forecast ? diffDays(plan, forecast) : 0;
}

function milestoneAmpel(m, { today, toleranceDays } = {}) {
  const manual = manualAmpel(m);
  if (manual) return manual;
  if (m.status === 'abgenommen') return auto('gruen', 'abgenommen');
  if (m.status === 'abgebrochen') return auto(null, 'abgebrochen');
  if (!m.plan_date) return auto(null, 'kein Termin');
  const target = m.forecast_date || m.plan_date;
  if (target < today) return auto('rot', 'Termin überschritten');
  const dev = milestoneDeviation(m.plan_date, m.forecast_date);
  if (dev <= 0) return auto('gruen', 'im Plan');
  const tol = toleranceDays ?? DEFAULT_TOLERANCE_DAYS;
  if (dev <= tol) return auto('gelb', `${dev} Tage Verzug, innerhalb der Toleranz`);
  return auto('rot', `${dev} Tage Verzug, Toleranz (${tol} Tage) überschritten`);
}

// wp: Arbeitspaket mit (ggf. aufsummiertem) Aufwand: effort_plan, effort_actual, effort_rest
function workPackageAmpel(wp, { today, tolerancePct } = {}) {
  const manual = manualAmpel(wp);
  if (manual) return manual;
  if (wp.status === 'erledigt') return auto('gruen', 'erledigt');
  if (wp.status === 'abgebrochen') return auto(null, 'abgebrochen');
  if (isOverdue(wp.end_date, wp.status, today)) return auto('rot', 'Endtermin überschritten');
  if (wp.status === 'blockiert') return auto('gelb', 'blockiert');
  const pct = tolerancePct ?? DEFAULT_TOLERANCE_PCT;
  const plan = Number(wp.effort_plan) || 0;
  if (plan > 0) {
    const forecast = (Number(wp.effort_actual) || 0) + (Number(wp.effort_rest) || 0);
    if (forecast > plan * (1 + pct / 100))
      return auto('rot', `Aufwand ${forecast} PT über Plan (${plan} PT), Toleranz überschritten`);
    if (forecast > plan) return auto('gelb', `Aufwand ${forecast} PT über Plan (${plan} PT)`);
  }
  if (wp.status === 'offen' && wp.start_date && wp.start_date < today)
    return auto('gelb', 'Startdatum erreicht, Paket noch offen');
  return auto('gruen', 'im Plan');
}

// --- RAID ---
const REVIEW_MAX_DAYS = 14; // länger nicht geprüft = veraltet

// Risikowert = Wahrscheinlichkeit × Auswirkung (je 1–4); ohne vollständige Bewertung null.
function riskValue(probability, impact) {
  if (!probability || !impact) return null;
  return Number(probability) * Number(impact);
}

// 1–4 niedrig · 5–8 mittel · 9–16 hoch (Eskalation an Auftraggeber prüfen)
function riskClass(value) {
  if (value === null || value === undefined)
    return { key: null, label: 'nicht bewertet', escalate: false };
  if (value >= 9) return { key: 'hoch', label: 'hoch', escalate: true };
  if (value >= 5) return { key: 'mittel', label: 'mittel', escalate: false };
  return { key: 'niedrig', label: 'niedrig', escalate: false };
}

// Veraltete Pflege: offene Einträge, die seit über 14 Tagen nicht geprüft wurden.
// Ohne Prüfdatum zählt das Anlagedatum.
function reviewState(item, closed, today, maxDays = REVIEW_MAX_DAYS) {
  if (closed) return { stale: false, days: 0, text: '' };
  const ref = item.last_reviewed || String(item.created_at || '').slice(0, 10);
  if (!ref) return { stale: false, days: 0, text: '' };
  const days = diffDays(ref, today);
  const text = item.last_reviewed
    ? `Zuletzt geprüft am ${formatDate(item.last_reviewed)} (vor ${days} Tagen)`
    : `Noch nie geprüft (angelegt vor ${days} Tagen)`;
  return { stale: days > maxDays, days, text };
}

// Abhängigkeit: Ampel aus Bedarfstermin (due_date) und Zusage (promised_date)
function dependencyAmpel(d, { today, closed }) {
  const manual = manualAmpel(d);
  if (manual) return manual;
  if (d.status === 'abgebrochen') return auto(null, 'abgebrochen');
  if (closed) return auto('gruen', 'erfüllt');
  if (!d.due_date) return auto(null, 'kein Bedarfstermin');
  if (d.due_date < today) return auto('rot', 'Bedarfstermin überschritten');
  if (d.promised_date && d.promised_date > d.due_date)
    return auto('gelb', 'Zusage liegt nach dem Bedarfstermin');
  if (!d.promised_date && diffDays(today, d.due_date) <= 14)
    return auto('gelb', 'Bedarfstermin in höchstens 14 Tagen, noch keine Zusage');
  return auto('gruen', 'im Plan');
}

// --- Entscheidungen ---
const DECISION_SOON_DAYS = 7;

// Offene Entscheidung mit Frist: überfällig, bald (≤ 7 Tage) oder ok. Getroffene haben keinen Zustand.
function decisionDue(d, today) {
  if (d.status !== 'vorgeschlagen' || !d.due_date) return { state: null, days: 0 };
  if (d.due_date < today) return { state: 'ueberfaellig', days: diffDays(d.due_date, today) };
  const until = diffDays(today, d.due_date);
  return { state: until <= DECISION_SOON_DAYS ? 'bald' : 'ok', days: until };
}

// --- Änderungsanträge ---
const CR_PENDING_DAYS = 7; // unbewertete Anträge nach einer Woche anmahnen

// Beantragte Änderung, die zu lange unbewertet liegt
function pendingState(cr, today, maxDays = CR_PENDING_DAYS) {
  if (cr.status !== 'beantragt' || !cr.request_date) return { pending: false, days: 0 };
  const days = diffDays(cr.request_date, today);
  return { pending: days > maxDays, days };
}

// Toleranzprüfung: innerhalb der Toleranz entscheidet die Projektleitung, darüber der Auftraggeber.
// project: tolerance_days, tolerance_budget_pct, budget_total (alle optional).
function changeTolerance(cr, project = {}) {
  const reasons = [];
  const days = Number(cr.shift_days) || 0;
  const cost = Number(cr.cost_eur) || 0;
  if (project.tolerance_days != null && days > project.tolerance_days)
    reasons.push(
      `Terminverschiebung (${days} Tage) über der Toleranz von ${project.tolerance_days} Tagen`,
    );
  if (project.tolerance_budget_pct != null && project.budget_total) {
    const limit = (project.budget_total * project.tolerance_budget_pct) / 100;
    if (cost > limit)
      reasons.push(
        `Zusatzkosten über der Budgettoleranz (${project.tolerance_budget_pct} % = ${Math.round(limit)} €)`,
      );
  }
  return { exceeds: reasons.length > 0, reasons };
}

// --- Lieferungen ---
const ASK_WINDOW = { from: 14, to: 21 }; // Tage vor Fälligkeit: jetzt nachfragen
const ASK_QUIET_DAYS = 7; // kürzlich nachgefragt: Hinweis ruht
const DELIVERED = ['geliefert', 'in Prüfung', 'abgenommen', 'Mangel'];

// Nachfrage-Hinweis: 14–21 Tage vor Fälligkeit, solange nicht geliefert oder abgenommen
function deliveryAsk(d, today) {
  if (!d.due_date || DELIVERED.includes(d.status)) return { state: null, days: 0 };
  const until = diffDays(today, d.due_date);
  if (until < ASK_WINDOW.from || until > ASK_WINDOW.to) return { state: null, days: until };
  const recently = d.last_asked && diffDays(d.last_asked, today) < ASK_QUIET_DAYS;
  return { state: recently ? 'gefragt' : 'jetzt', days: until };
}

// defectOverdue: ein offener Mangel hat seine Nachbesserungsfrist überschritten
function deliveryAmpel(d, { today, defectOverdue = false } = {}) {
  const manual = manualAmpel(d);
  if (manual) return manual;
  if (d.status === 'Mangel')
    return defectOverdue
      ? auto('rot', 'Nachbesserungsfrist eines Mangels überschritten')
      : auto('gelb', 'Mangel offen');
  if (DELIVERED.includes(d.status)) return auto('gruen', 'geliefert');
  if (d.status === 'verspätet') return auto('rot', 'verspätet');
  if (!d.due_date) return auto(null, 'kein Fälligkeitstermin');
  if (d.due_date < today) return auto('rot', 'Fälligkeit überschritten');
  if (d.promised_date && d.promised_date > d.due_date)
    return auto('gelb', 'Zusage liegt nach der Fälligkeit');
  return auto('gruen', 'im Plan');
}

// --- Schnittstellen ---
const INTERFACE_SOON_DAYS = 30;
function interfaceAmpel(i, { today } = {}) {
  const manual = manualAmpel(i);
  if (manual) return manual;
  if (i.impl_status === 'getestet') return auto('gruen', 'getestet');
  if (!i.testable_from) return auto(null, 'kein Termin „testbar ab“');
  const draft = i.spec_status === 'Entwurf';
  if (i.testable_from < today && ['offen', 'in Arbeit'].includes(i.impl_status))
    return auto('rot', 'Testbarkeit überschritten, Umsetzung nicht abgeschlossen');
  if (i.testable_from < today && draft)
    return auto('rot', 'Testbarkeit überschritten, Spezifikation noch Entwurf');
  if (draft && diffDays(today, i.testable_from) <= INTERFACE_SOON_DAYS)
    return auto('gelb', 'Spezifikation noch Entwurf, Testbarkeit rückt näher');
  return auto('gruen', 'im Plan');
}

// --- Stakeholder ---
// Einfluss "hoch" = H; Interesse "hoch" = H oder M (so ordnet das Handbuch seine Beispiele ein).
const QUADRANTS = {
  steuern: { key: 'steuern', label: 'Eng steuern', intervalDays: 14 },
  zufriedenstellen: { key: 'zufriedenstellen', label: 'Zufriedenstellen', intervalDays: 30 },
  einbeziehen: { key: 'einbeziehen', label: 'Einbeziehen / informieren', intervalDays: 30 },
  beobachten: { key: 'beobachten', label: 'Beobachten / informieren', intervalDays: 60 },
};

function stakeholderQuadrant({ influence, interest }) {
  const highInfluence = influence === 'H';
  const highInterest = interest === 'H' || interest === 'M';
  if (highInfluence) return highInterest ? QUADRANTS.steuern : QUADRANTS.zufriedenstellen;
  return highInterest ? QUADRANTS.einbeziehen : QUADRANTS.beobachten;
}

// Zustand der Kontaktpflege: ok | bald | ueberfaellig | unbekannt
function contactState(s, quadrant, today) {
  const interval = s.contact_interval_days || quadrant.intervalDays;
  if (s.next_contact && s.next_contact < today) {
    const days = diffDays(s.next_contact, today);
    return {
      state: 'ueberfaellig',
      days,
      text: `Nächster Kontakt war am ${formatDate(s.next_contact)} fällig (${days} Tage überfällig)`,
    };
  }
  if (s.next_contact) {
    const until = diffDays(today, s.next_contact);
    if (until <= 7)
      return { state: 'bald', days: until, text: `Kontakt in ${until} Tagen geplant` };
    return { state: 'ok', days: until, text: `Nächster Kontakt am ${formatDate(s.next_contact)}` };
  }
  if (s.last_contact) {
    const dueOn = addDays(s.last_contact, interval);
    if (dueOn < today) {
      const days = diffDays(s.last_contact, today);
      return {
        state: 'ueberfaellig',
        days,
        text: `Seit ${days} Tagen kein Kontakt (vorgesehen: alle ${interval} Tage)`,
      };
    }
    return { state: 'ok', days: 0, text: `Letzter Kontakt am ${formatDate(s.last_contact)}` };
  }
  return { state: 'unbekannt', days: 0, text: 'Noch kein Kontakt erfasst' };
}

// --- M4: Verlauf und Berichte ---

// Protokoll: Versand innerhalb von 24 Stunden (Kommunikationsplan), Einwände binnen 3 Arbeitstagen.
const OBJECTION_WORKDAYS = 3;
function protocolState(m, today) {
  if (m.status === 'versendet') {
    const until = m.sent_on ? addWorkdays(m.sent_on, OBJECTION_WORKDAYS) : null;
    if (until && until < today)
      return {
        state: 'einspruchsfrist',
        text: `Einwandfrist seit ${formatDate(until)} abgelaufen – das Protokoll gilt als genehmigt`,
      };
    return { state: 'ok', text: until ? `Einwände bis ${formatDate(until)}` : '' };
  }
  if (m.status !== 'Entwurf') return { state: 'ok', text: '' };
  const days = m.meeting_date ? diffDays(m.meeting_date, today) : 0;
  if (days >= 2)
    return {
      state: 'ueberfaellig',
      text: `Protokoll seit ${days} Tagen nicht versendet (Frist: 24 Stunden)`,
    };
  if (days === 1)
    return { state: 'faellig', text: 'Protokoll heute versenden (Frist: 24 Stunden)' };
  return { state: 'offen', text: '' };
}

// Wochenrückblick fehlt: Wochen mit Tageseinträgen (oder die laufende Woche), deren Freitag erreicht ist
// und für die es keinen Rückblick gibt. entries: [{kind, entry_date}] (nur aktive).
function missingWeekReviews(entries, today, limitWeeks = 8) {
  const key = (w) => `${w.year}-${String(w.week).padStart(2, '0')}`;
  const weeks = new Map();
  for (const e of entries) {
    const w = isoWeek(e.entry_date);
    const rec = weeks.get(key(w)) || { ...w, days: 0, review: false };
    if (e.kind === 'woche') rec.review = true;
    else rec.days++;
    weeks.set(key(w), rec);
  }
  const cur = isoWeek(today);
  if (!weeks.has(key(cur))) weeks.set(key(cur), { ...cur, days: 0, review: false });
  return [...weeks.values()]
    .filter((w) => !w.review && weekFriday(w.year, w.week) <= today)
    .filter((w) => w.days > 0 || (w.year === cur.year && w.week === cur.week))
    .sort((a, b) => b.year - a.year || b.week - a.week)
    .slice(0, limitWeeks)
    .map((w) => ({ year: w.year, week: w.week, label: `KW ${w.week} / ${w.year}`, days: w.days }));
}

// Berichtswesen: fällig = letzter Versand (sonst Anlagedatum) + Abstand. Ohne Abstand keine Regel.
const REPORT_SOON_DAYS = 3;
function reportDue(r, today) {
  if (!r.intervalDays)
    return { state: 'keine', dueDate: null, days: 0, text: 'Kein fester Rhythmus' };
  const base = r.last_sent || (r.created_at || '').slice(0, 10) || today;
  const dueDate = addDays(base, r.intervalDays);
  const left = diffDays(today, dueDate);
  const since = r.last_sent ? '' : ' (noch nie versendet)';
  if (left < 0)
    return {
      state: 'ueberfaellig',
      dueDate,
      days: -left,
      text: `Seit ${-left} ${-left === 1 ? 'Tag' : 'Tagen'} fällig${since}`,
    };
  if (left <= REPORT_SOON_DAYS)
    return {
      state: 'bald',
      dueDate,
      days: left,
      text:
        left === 0
          ? `Heute fällig${since}`
          : `Fällig in ${left} ${left === 1 ? 'Tag' : 'Tagen'}${since}`,
    };
  return { state: 'ok', dueDate, days: left, text: `Nächster Versand bis ${formatDate(dueDate)}` };
}

// Abnahmeergebnis -> Meilensteinstatus (Annahme 36). "abgebrochen" bleibt unangetastet.
const ACCEPTANCE_MILESTONE = {
  offen: 'in Abnahme',
  abgenommen: 'abgenommen',
  'mit Mängeln': 'abgenommen',
  'nicht abgenommen': 'in Arbeit',
};
function milestoneStatusFor(result, current) {
  const target = ACCEPTANCE_MILESTONE[result];
  if (!target || current === 'abgebrochen' || current === target) return null;
  return target;
}

module.exports = {
  OBJECTION_WORKDAYS,
  protocolState,
  missingWeekReviews,
  REPORT_SOON_DAYS,
  reportDue,
  ACCEPTANCE_MILESTONE,
  milestoneStatusFor,
  DONE_STATES,
  DEFAULT_TOLERANCE_DAYS,
  DEFAULT_TOLERANCE_PCT,
  QUADRANTS,
  isOverdue,
  milestoneDeviation,
  milestoneAmpel,
  workPackageAmpel,
  REVIEW_MAX_DAYS,
  DECISION_SOON_DAYS,
  riskValue,
  riskClass,
  reviewState,
  dependencyAmpel,
  decisionDue,
  CR_PENDING_DAYS,
  ASK_WINDOW,
  ASK_QUIET_DAYS,
  DELIVERED,
  pendingState,
  changeTolerance,
  deliveryAsk,
  deliveryAmpel,
  interfaceAmpel,
  stakeholderQuadrant,
  contactState,
};
