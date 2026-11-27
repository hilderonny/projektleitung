// "Lücken & Hinweise": sammelt die Hinweise aller Module (Hinweise statt Hürden) an einer Stelle.
// Keine eigene Fachlogik: jedes Modul liefert seine Hinweise (hints) bereits mit.
const { matchesText } = require('../lib/list');
const status = require('./status');
const tasks = require('./tasks');
const raid = require('./raid');
const decisions = require('./decisions');
const changes = require('./changes');
const suppliers = require('./suppliers');
const deliveries = require('./deliveries');
const interfaces = require('./interfaces');
const meetings = require('./meetings');
const diary = require('./diary');
const acceptances = require('./acceptances');
const lessons = require('./lessons');
const comm = require('./comm');
const stakeholders = require('./stakeholders');
const glossary = require('./glossary');
const workpackages = require('./workpackages');
const milestones = require('./milestones');
const projects = require('./projects');
const { lastCompletedOn } = require('./reviewlog');
const backup = require('./backup');

const DONE_WP = ['erledigt', 'abgebrochen'];

// Modulreihenfolge der Seite
const MODULES = [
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

// Liefert { total, modules: [{key,label,url,count,items}] } (nur Module mit Hinweisen),
// optional gefiltert nach Modul (modul) und Text (q).
function collect(db, project, today, { modul = '', q = '', backupDir = null } = {}) {
  const pid = project.id;
  const found = {};
  const put = (key, list) => {
    if (list.length) found[key] = [...(found[key] || []), ...list];
  };

  const p = projects.getProject(db, pid);
  const projectHints = p
    ? projects.hints(p, projects.listCriteria(db, pid), projects.listConstraints(db, pid))
    : [];
  if (projectHints.length)
    put('projekt', [item('projekt', 'Auftrag', p.name, '/projekt', projectHints)]);

  put(
    'aufgaben',
    withHints(tasks.listItems(db, pid, today), 'aufgaben', (r) => `/aufgaben/${r.id}`),
  );

  put(
    'arbeitspakete',
    withHints(
      workpackages
        .listWithMeta(db, pid, today, { tolerancePct: project.tolerance_budget_pct ?? undefined })
        .filter((w) => !DONE_WP.includes(w.status)),
      'arbeitspakete',
      (r) => `/arbeitspakete/${r.id}`,
    ),
  );

  const open = milestones
    .listWithMeta(db, pid, today)
    .filter((m) => !['abgenommen', 'abgebrochen'].includes(m.status));
  put(
    'meilensteine',
    open
      .map((m) => {
        const hints = [];
        if (!m.plan_date) hints.push('Kein Plantermin.');
        if (!m.responsible_id) hints.push('Kein Verantwortlicher festgelegt.');
        if (!m.acceptance_criteria) hints.push('Keine Abnahmekriterien beschrieben.');
        return item('meilensteine', m.code, m.title, `/meilensteine/${m.id}`, hints);
      })
      .filter((i) => i.hints.length),
  );

  put(
    'raid',
    raid
      .listItems(db, pid, today, { type: '' })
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
      decisions.listItems(db, pid, today, { view: 'alle' }),
      'entscheidungen',
      (r) => `/entscheidungen/${r.id}`,
    ),
  );

  put(
    'aenderungen',
    withHints(
      changes.listItems(db, pid, today, project, {}),
      'aenderungen',
      (r) => `/aenderungen/${r.id}`,
    ),
  );

  const stats = deliveries.deliveryStats(db, pid, today);
  put(
    'lieferanten',
    withHints(
      suppliers.listItems(db, pid, today, stats),
      'lieferanten',
      (r) => `/lieferanten/${r.id}`,
      (r) => r.name,
    ),
  );
  put(
    'lieferanten',
    deliveries
      .listDeliveries(db, pid, today)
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
      deliveries.listDefects(db, pid, today).filter((m) => m.status !== 'behoben'),
      'lieferanten',
      (r) => `/maengel/${r.id}`,
    ),
  );

  put(
    'schnittstellen',
    withHints(
      interfaces.listItems(db, pid, today),
      'schnittstellen',
      (r) => `/schnittstellen/${r.id}`,
      (r) => r.name,
    ),
  );
  put(
    'schnittstellen',
    withHints(
      interfaces.listQuestions(db, pid, today),
      'schnittstellen',
      (r) => `/fragen/${r.id}`,
      (r) => r.question,
    ),
  );

  put(
    'stakeholder',
    stakeholders
      .listStakeholders(db, pid, today)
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
    withHints(meetings.listItems(db, pid, today), 'besprechungen', (r) => `/besprechungen/${r.id}`),
  );

  put(
    'tagebuch',
    diary
      .reviewGaps(db, pid, today)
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
      .listItems(db, pid, today)
      .map((a) => {
        const hints = [...a.hints];
        if (a.needsRetro) hints.push('Zum Meilenstein fehlt noch eine Retro.');
        return item(
          'abnahmen',
          a.code,
          a.milestone ? `${a.milestone.code} ${a.milestone.title}` : a.title || a.code,
          `/abnahmen/${a.id}`,
          hints,
        );
      })
      .filter((i) => i.hints.length),
  );

  put(
    'lessons',
    withHints(lessons.listItems(db, pid), 'lessons', (r) => `/lessons/${r.id}`),
  );
  put(
    'lessons',
    lessons
      .milestonesWithoutRetro(db, pid)
      .map((m) =>
        item('lessons', m.code, m.title, '/lessons/neu?art=retro', [
          'Abgenommener Meilenstein ohne Retro.',
        ]),
      ),
  );

  put(
    'kommunikation',
    withHints(comm.listEvents(db, pid), 'kommunikation', (r) => `/kommunikation/termine/${r.id}`),
  );
  put(
    'kommunikation',
    comm
      .listReports(db, pid, today)
      .map((r) => {
        const hints = [...r.hints];
        if (['ueberfaellig', 'bald'].includes(r.due.state))
          hints.unshift(`Bericht ${r.due.text.toLowerCase()}.`);
        return item('kommunikation', r.code, r.title, `/kommunikation/berichte/${r.id}`, hints);
      })
      .filter((i) => i.hints.length),
  );
  put(
    'kommunikation',
    comm
      .listStakeholders(db, pid, { onlyGaps: true })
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
      glossary.listItems(db, pid),
      'glossar',
      (r) => `/glossar/${r.id}`,
      (r) => r.term,
    ),
  );

  // Pflege des Cockpits selbst: Wochenreview und Datensicherung
  const rv = status.weeklyReviewState(lastCompletedOn(db, pid), today);
  const pflege = [];
  if (rv.state !== 'ok')
    pflege.push(item('pflege', 'Review', 'Wöchentliche Review', '/review', [rv.text]));
  if (backupDir) {
    const bk = status.backupState(backup.lastBackupDate(backupDir), today);
    if (bk.state !== 'ok')
      pflege.push(
        item('pflege', 'Backup', 'Datensicherung', '/', [
          `${bk.text}. Mit „npm run backup“ sichern.`,
        ]),
      );
  }
  put('pflege', pflege);

  const modules = MODULES.map((m) => {
    const items = (found[m.key] || []).filter(
      (i) => !q || matchesText({ ...i, text: i.hints.join(' ') }, q, ['code', 'title', 'text']),
    );
    return { ...m, count: items.length, items };
  });
  const total = modules.reduce((n, m) => n + m.count, 0);
  const hintTotal = modules.reduce(
    (n, m) => n + m.items.reduce((k, i) => k + i.hints.length, 0),
    0,
  );
  return {
    total, // Objekte mit Hinweisen
    hintTotal, // einzelne Hinweise
    modules: modules.filter((m) => m.count && (!modul || m.key === modul)),
    counts: modules
      .filter((m) => m.count)
      .map((m) => ({ key: m.key, label: m.label, count: m.count })),
  };
}

module.exports = { MODULES, collect };
