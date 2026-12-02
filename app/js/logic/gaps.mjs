// Lücken & Hinweise: sammelt die Hinweise aller Module (keine eigene Fachlogik)
import { matchesText } from '../lib/list.mjs';
import * as status from './status.mjs';
import * as tasks from './tasks.mjs';
import * as raid from './raid.mjs';
import * as decisions from './decisions.mjs';
import * as changes from './changes.mjs';
import * as suppliers from './suppliers.mjs';
import * as deliveries from './deliveries.mjs';
import * as interfaces from './interfaces.mjs';
import * as meetings from './meetings.mjs';
import * as diary from './diary.mjs';
import * as acceptances from './acceptances.mjs';
import * as lessons from './lessons.mjs';
import * as comm from './comm.mjs';
import * as stakeholders from './stakeholders.mjs';
import * as glossary from './glossary.mjs';
import * as workpackages from './workpackages.mjs';
import * as milestones from './milestones.mjs';
import * as projects from './projects.mjs';
import { lastCompletedOn } from './reviewlog.mjs';

const DONE_WP = ['erledigt', 'abgebrochen'];

export const MODULES = [
  { key: 'projekt', label: 'Projektauftrag', url: '/projekt' },
  { key: 'aufgaben', label: 'Aufgaben', url: '/aufgaben' },
  { key: 'arbeitspakete', label: 'Arbeitspakete', url: '/arbeitspakete' },
  { key: 'meilensteine', label: 'Meilensteine', url: '/meilensteine' },
  { key: 'raid', label: 'RAID-Log', url: '/raid' },
  { key: 'entscheidungen', label: 'Entscheidungen', url: '/entscheidungen' },
  { key: 'aenderungen', label: 'Änderungen', url: '/aenderungen' },
  { key: 'lieferanten', label: 'Lieferanten und Lieferungen', url: '/lieferanten' },
  { key: 'schnittstellen', label: 'Schnittstellen', url: '/schnittstellen' },
  { key: 'stakeholder', label: 'Stakeholder', url: '/stakeholder' },
  { key: 'besprechungen', label: 'Besprechungen', url: '/besprechungen' },
  { key: 'tagebuch', label: 'Projekttagebuch', url: '/tagebuch' },
  { key: 'abnahmen', label: 'Abnahmen', url: '/abnahmen' },
  { key: 'lessons', label: 'Lessons Learned', url: '/lessons' },
  { key: 'kommunikation', label: 'Kommunikationsplan', url: '/kommunikation/termine' },
  { key: 'glossar', label: 'Glossar', url: '/glossar' },
  { key: 'pflege', label: 'Pflege und Sicherung', url: '/review' },
];

const item = (module, code, title, url, hints) => ({ module, code, title, url, hints });
const withHints = (rows, module, url, title = (r) => r.title) =>
  rows.filter((r) => r.hints.length).map((r) => item(module, r.code, title(r), url(r), r.hints));

// Datum des letzten Exports (Datensicherung), ISO-Datum oder null
export function lastExportDate(store) {
  const at = store.project?.meta?.last_export_at;
  return at ? at.slice(0, 10) : null;
}

export function collect(store, today, { modul = '', q = '' } = {}) {
  const found = {};
  const put = (key, list) => {
    if (list.length) found[key] = [...(found[key] || []), ...list];
  };
  const p = projects.get(store);
  const projectHints = p ? projects.projectHints(store) : [];
  if (projectHints.length)
    put('projekt', [item('projekt', 'Auftrag', p.name, '/projekt', projectHints)]);
  put(
    'aufgaben',
    withHints(tasks.listItems(store, today), 'aufgaben', (r) => `/aufgaben/${r.id}`),
  );
  put(
    'arbeitspakete',
    withHints(
      workpackages
        .listWithMeta(store, today, { tolerancePct: p?.tolerance_budget_pct ?? undefined })
        .filter((w) => !DONE_WP.includes(w.status)),
      'arbeitspakete',
      (r) => `/arbeitspakete/${r.id}`,
    ),
  );
  put(
    'meilensteine',
    withHints(
      milestones.listWithMeta(store, today),
      'meilensteine',
      (m) => `/meilensteine/${m.id}`,
    ),
  );
  put(
    'raid',
    raid
      .listItems(store, today, { type: '' })
      .map((r) => {
        const hints = [...r.hints];
        if (r.review.stale) hints.push(r.review.text);
        return item('raid', r.code, r.title, `/raid/${r.id}`, hints);
      })
      .filter((i) => i.hints.length),
  );
  put(
    'entscheidungen',
    withHints(
      decisions.listItems(store, today, { view: 'alle' }),
      'entscheidungen',
      (r) => `/entscheidungen/${r.id}`,
    ),
  );
  put(
    'aenderungen',
    withHints(changes.listItems(store, today, {}), 'aenderungen', (r) => `/aenderungen/${r.id}`),
  );
  const stats = deliveries.deliveryStats(store, today);
  put(
    'lieferanten',
    withHints(
      suppliers.listItems(store, today, stats),
      'lieferanten',
      (r) => `/lieferanten/${r.id}`,
      (r) => r.name,
    ),
  );
  put(
    'lieferanten',
    deliveries
      .listDeliveries(store, today)
      .map((d) => {
        const hints = [...d.hints];
        if (d.ask.state === 'jetzt')
          hints.push(`Jetzt nachfragen (fällig in ${d.ask.days} Tagen).`);
        return item('lieferanten', d.code, d.title, `/lieferungen/${d.id}`, hints);
      })
      .filter((i) => i.hints.length),
  );
  put(
    'lieferanten',
    withHints(
      deliveries.listDefects(store, today).filter((m) => m.status !== 'behoben'),
      'lieferanten',
      (r) => `/maengel/${r.id}`,
    ),
  );
  put(
    'schnittstellen',
    withHints(
      interfaces.listItems(store, today),
      'schnittstellen',
      (r) => `/schnittstellen/${r.id}`,
      (r) => r.name,
    ),
  );
  put(
    'schnittstellen',
    withHints(
      interfaces.listQuestions(store, today),
      'schnittstellen',
      (r) => `/fragen/${r.id}`,
      (r) => r.question,
    ),
  );
  put(
    'stakeholder',
    stakeholders
      .list(store, today)
      .map((s) =>
        item('stakeholder', s.code, s.label, `/stakeholder/${s.id}`, [
          ...(s.contact.state === 'ueberfaellig' ? [s.contact.text] : []),
          ...s.hints,
        ]),
      )
      .filter((i) => i.hints.length),
  );
  put(
    'besprechungen',
    withHints(meetings.listItems(store, today), 'besprechungen', (r) => `/besprechungen/${r.id}`),
  );
  put(
    'tagebuch',
    diary
      .reviewGaps(store, today)
      .map((w) =>
        item('tagebuch', w.label, 'Wochenrückblick fehlt', '/tagebuch/neu?art=woche', [
          w.days
            ? `Für ${w.label} gibt es ${w.days} Tageseinträge, aber keinen Wochenrückblick.`
            : `Für ${w.label} gibt es noch keinen Wochenrückblick.`,
        ]),
      ),
  );
  put(
    'abnahmen',
    acceptances
      .listItems(store, today)
      .map((a) => {
        const hints = [...a.hints];
        if (a.needsRetro) hints.push('Zum Meilenstein fehlt noch eine Retro.');
        return item(
          'abnahmen',
          a.code,
          a.milestone ? `${a.milestone.code} ${a.milestone.title}` : a.code,
          `/abnahmen/${a.id}`,
          hints,
        );
      })
      .filter((i) => i.hints.length),
  );
  put(
    'lessons',
    withHints(lessons.listItems(store), 'lessons', (r) => `/lessons/${r.id}`),
  );
  put(
    'lessons',
    lessons
      .milestonesWithoutRetro(store)
      .map((m) =>
        item('lessons', m.code, m.title, `/lessons/neu?art=retro&meilenstein=${m.id}`, [
          'Abgenommener Meilenstein ohne Retro.',
        ]),
      ),
  );
  put(
    'kommunikation',
    withHints(comm.listEvents(store), 'kommunikation', (r) => `/kommunikation/termine/${r.id}`),
  );
  put(
    'kommunikation',
    comm
      .listReports(store, today)
      .map((r) => {
        const hints = [...r.hints];
        if (['ueberfaellig', 'bald'].includes(r.due.state))
          hints.unshift(`Bericht ${r.due.text.charAt(0).toLowerCase()}${r.due.text.slice(1)}.`);
        return item('kommunikation', r.code, r.title, `/kommunikation/berichte/${r.id}`, hints);
      })
      .filter((i) => i.hints.length),
  );
  put(
    'kommunikation',
    comm
      .listStakeholders(store, { onlyGaps: true })
      .map((r) =>
        item(
          'kommunikation',
          r.stakeholder.code,
          `Kommunikation mit ${r.label}`,
          `/kommunikation/stakeholder/${r.stakeholder.id}`,
          r.hints,
        ),
      ),
  );
  put(
    'glossar',
    withHints(
      glossary.listItems(store),
      'glossar',
      (r) => `/glossar/${r.id}`,
      (r) => r.term,
    ),
  );
  const pflege = [];
  const rv = status.weeklyReviewState(lastCompletedOn(store), today);
  if (rv.state !== 'ok')
    pflege.push(item('pflege', 'Review', 'Wöchentliche Review', '/review', [rv.text]));
  const bk = status.backupState(lastExportDate(store), today);
  if (bk.state !== 'ok')
    pflege.push(
      item('pflege', 'Export', 'Datensicherung', '/projekte', [
        `${bk.text}. Unter „Projekte“ mit „Exportieren“ sichern.`,
      ]),
    );
  put('pflege', pflege);

  const modules = MODULES.map((m) => {
    const items = (found[m.key] || []).filter(
      (i) => !q || matchesText({ ...i, text: i.hints.join(' ') }, q, ['code', 'title', 'text']),
    );
    return { ...m, count: items.length, items };
  });
  return {
    total: modules.reduce((n, m) => n + m.count, 0),
    hintTotal: modules.reduce((n, m) => n + m.items.reduce((k, i) => k + i.hints.length, 0), 0),
    modules: modules.filter((m) => m.count && (!modul || m.key === modul)),
    counts: modules
      .filter((m) => m.count)
      .map((m) => ({ key: m.key, label: m.label, count: m.count })),
  };
}
