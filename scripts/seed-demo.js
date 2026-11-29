// Demo-Projekt: npm run seed:demo [-- --force]
// Legt ein realistisches Beispielprojekt (Client-Server-Einführung) als normales Projekt im Datenordner an.
// Alle Termine sind relativ zu „heute“; andere Projekte werden nie angefasst.
// Alle Fachdaten entstehen über die Services (IDs, Verlauf, Verknüpfungen und Suchindex stimmen).
const { load } = require('../src/config');
const { createManager } = require('../src/db/manager');
const { currentUser } = require('../src/services/appsettings');
const { setMeta } = require('../src/db/meta');
const { parseForm } = require('../src/lib/validate');
const { addDays, todayIso } = require('../src/lib/format');
const projects = require('../src/services/projects');
const sh = require('../src/services/stakeholders');
const wps = require('../src/services/workpackages');
const raci = require('../src/services/raci');
const ms = require('../src/services/milestones');
const tasks = require('../src/services/tasks');
const raid = require('../src/services/raid');
const decisions = require('../src/services/decisions');
const changes = require('../src/services/changes');
const suppliers = require('../src/services/suppliers');
const deliveries = require('../src/services/deliveries');
const interfaces = require('../src/services/interfaces');
const meetings = require('../src/services/meetings');
const diary = require('../src/services/diary');
const acceptances = require('../src/services/acceptances');
const lessons = require('../src/services/lessons');
const glossary = require('../src/services/glossary');
const comm = require('../src/services/comm');
const reports = require('../src/services/statusreports');
const review = require('../src/services/review');
const headsup = require('../src/services/headsup');
const handover = require('../src/services/handover');
const overrides = require('../src/services/overrides');
const cockpit = require('../src/services/cockpit');
const references = require('../src/services/references');

// Formularwerte sind immer Strings; ungültige Demo-Daten sind ein Programmierfehler
function form(schema, values) {
  const body = Object.fromEntries(
    Object.entries(values).map(([k, v]) => [k, v === null || v === undefined ? '' : String(v)]),
  );
  const res = parseForm(schema, body);
  if (res.errors) {
    throw new Error(
      `Demo-Daten ungültig: ${JSON.stringify(res.errors)} bei ${JSON.stringify(body)}`,
    );
  }
  return res.data;
}

/**
 * Füllt eine migrierte, leere Datenbank mit Demo-Daten. `today` (ISO) ist der Bezugstag.
 * Gibt eine Zusammenfassung der angelegten Mengen zurück.
 */
function seedDemo(db, { today = todayIso() } = {}) {
  const d = (n) => addDays(today, n);

  return db.transaction(() => {
    // --- Projekt und Projektauftrag -------------------------------------------------------
    const pid = projects.createProject(db, {
      name: 'Einführung Auftragsverwaltung (Client-Server)',
      client: 'Muster Maschinenbau GmbH',
      manager: 'Alex Brandt',
    });
    projects.updateProject(
      db,
      pid,
      form(projects.projectSchema, {
        name: 'Einführung Auftragsverwaltung (Client-Server)',
        client: 'Muster Maschinenbau GmbH',
        manager: 'Alex Brandt',
        deputy: 'Mira Sommer',
        start_date: d(-120),
        end_date: d(150),
        budget_total: '480000',
        budget_external: '310000',
        effort_internal_pt: '420',
        approved_on: d(-125),
        approved_by: 'Dr. Marlene Vogt',
        background:
          'Die alte Auftragsverwaltung (Excel und Access) ist nicht mehrbenutzerfähig. Eine zentrale Server-Anwendung mit Windows-Client soll sie bis zum Jahresende ablösen.',
        main_goal:
          'Alle 45 Vertriebsmitarbeitenden bearbeiten Aufträge bis zum Go-live in der neuen Client-Server-Anwendung; die Altsysteme sind abgeschaltet.',
        scope_in:
          'Server und Datenbank\nWindows-Client für Vertrieb und Innendienst\nSchnittstelle zum ERP\nDatenmigration der letzten 5 Jahre\nSchulung und Rollout',
        scope_out: 'Mobile App\nAnbindung der Buchhaltung\nÄnderungen am ERP selbst',
        tolerance_days: '7',
        tolerance_budget_pct: '10',
      }),
    );
    const project = () => projects.getProject(db, pid);
    for (const c of [
      [
        'Alle Vertriebsmitarbeitenden arbeiten im neuen System',
        'Anteil aktiver Nutzer',
        '100 %',
        'Nutzungsstatistik',
      ],
      [
        'Auftragserfassung ist schneller als bisher',
        'Minuten je Auftrag',
        '≤ 4',
        'Stichprobe 50 Aufträge',
      ],
      ['Betrieb stabil', 'Verfügbarkeit', '≥ 99,5 %', 'Monitoring'],
    ]) {
      projects.addCriterion(
        db,
        pid,
        form(projects.criterionSchema, {
          criterion: c[0],
          metric: c[1],
          target: c[2],
          method: c[3],
        }),
      );
    }
    projects.addConstraint(
      db,
      pid,
      form(projects.constraintSchema, {
        area: 'Datenschutz',
        requirement:
          'Personenbezogene Daten dürfen die EU nicht verlassen; Freigabe durch den Datenschutz.',
      }),
    );
    projects.addConstraint(
      db,
      pid,
      form(projects.constraintSchema, {
        area: 'Betrieb',
        requirement: 'Wartungsfenster nur sonntags 06–10 Uhr.',
      }),
    );
    projects.addVersion(
      db,
      pid,
      form(projects.versionSchema, {
        version: '1.1',
        version_date: d(-60),
        description: 'Budget um Rollout-Schulung ergänzt (Änderungsantrag CR-001)',
        approved_by: 'Dr. Marlene Vogt',
      }),
    );

    // --- Stakeholder ----------------------------------------------------------------------
    const S = {};
    const person = (key, v) => {
      S[key] = sh.createStakeholder(db, pid, form(sh.stakeholderSchema, v));
      return S[key];
    };
    person('vogt', {
      name: 'Dr. Marlene Vogt',
      function_area: 'Geschäftsführung',
      role: 'Auftraggeberin',
      email: 'm.vogt@beispiel.example',
      influence: 'H',
      interest: 'H',
      attitude: '+',
      expectation: 'Go-live vor dem Jahresabschluss, Budget wird eingehalten.',
      fear: 'Ausfall der Auftragsbearbeitung in der Hochsaison.',
      strategy: 'Eng steuern: monatlicher Lenkungskreis, kurze Statusberichte.',
      contact_owner: 'Alex Brandt',
      contact_interval_days: '14',
    });
    person('krueger', {
      name: 'Tobias Krüger',
      function_area: 'IT-Leitung',
      role: 'Lenkungskreis',
      email: 't.krueger@beispiel.example',
      influence: 'H',
      interest: 'H',
      attitude: '0',
      expectation: 'Betreibbare Lösung, saubere Dokumentation.',
      fear: 'Zusätzlicher Betriebsaufwand ohne Personal.',
      strategy: 'Eng steuern, früh in Architekturfragen einbeziehen.',
      contact_owner: 'Alex Brandt',
      contact_interval_days: '14',
    });
    person('lorenz', {
      name: 'Sabine Lorenz',
      function_area: 'Vertrieb',
      role: 'Key User',
      email: 's.lorenz@beispiel.example',
      influence: 'M',
      interest: 'H',
      attitude: '+',
      expectation: 'Schnelle Auftragserfassung ohne Doppelerfassung.',
      strategy: 'Einbeziehen: Tests und Schulungsinhalte gemeinsam.',
      contact_owner: 'Alex Brandt',
      contact_interval_days: '14',
    });
    person('hartmann', {
      name: 'Jens Hartmann',
      function_area: 'Betriebsrat',
      role: 'Mitbestimmung',
      email: 'j.hartmann@beispiel.example',
      influence: 'H',
      interest: 'M',
      attitude: '-',
      expectation: 'Keine Leistungskontrolle über die neuen Auswertungen.',
      fear: 'Protokollierung der Mitarbeitenden.',
      strategy: 'Eng steuern: Auswertungskonzept vorab abstimmen.',
      contact_owner: 'Alex Brandt',
      contact_interval_days: '30',
    });
    person('ehlers', {
      name: 'Nadine Ehlers',
      function_area: 'Datenschutz',
      role: 'Datenschutzbeauftragte',
      email: 'n.ehlers@beispiel.example',
      influence: 'M',
      interest: 'M',
      attitude: '0',
      expectation: 'Verzeichnis der Verarbeitungstätigkeiten wird rechtzeitig ergänzt.',
      strategy: 'Einbeziehen bei Datenmigration und Berechtigungskonzept.',
      contact_owner: 'Alex Brandt',
      contact_interval_days: '30',
    });
    person('ostermann', {
      name: 'Kai Ostermann',
      function_area: 'Nordlicht Software GmbH',
      role: 'Projektleiter Lieferant',
      email: 'k.ostermann@nordlicht.example',
      influence: 'M',
      interest: 'H',
      attitude: '+',
      expectation: 'Klare Abnahmekriterien, pünktliche Freigaben.',
      strategy: 'Einbeziehen: wöchentlicher Jour fixe.',
      contact_owner: 'Alex Brandt',
      contact_interval_days: '7',
    });
    person('wendt', {
      name: 'Petra Wendt',
      function_area: 'IT-Betrieb',
      role: 'Infrastruktur',
      email: 'p.wendt@beispiel.example',
      influence: 'M',
      interest: 'M',
      attitude: '0',
      expectation: 'Rechtzeitige Betriebsübergabe, Monitoring vorhanden.',
      strategy: 'Einbeziehen bei Netzwerk und Betrieb.',
      contact_owner: 'Mira Sommer',
      contact_interval_days: '30',
    });
    person('brandes', {
      name: 'Ralf Brandes',
      function_area: 'Controlling',
      role: 'Budgetfreigabe',
      email: 'r.brandes@beispiel.example',
      influence: 'N',
      interest: 'M',
      attitude: '0',
      expectation: 'Monatliche Budgetübersicht.',
      strategy: 'Informieren.',
      contact_owner: 'Alex Brandt',
      contact_interval_days: '60',
    });
    person('sommer', {
      name: 'Mira Sommer',
      function_area: 'IT-Entwicklung',
      role: 'Technische Leitung (intern)',
      email: 'm.sommer@beispiel.example',
      influence: 'M',
      interest: 'H',
      attitude: '+',
      expectation: 'Realistische Termine, wenig Störungen im Alltag.',
      strategy: 'Einbeziehen, Vertretung der Projektleitung.',
      contact_owner: 'Alex Brandt',
      contact_interval_days: '7',
    });
    const contact = (key, daysAgo, note, nextIn) =>
      sh.addContact(
        db,
        pid,
        S[key],
        form(sh.contactSchema, {
          contact_date: d(-daysAgo),
          note,
          next_contact: nextIn === undefined ? '' : d(nextIn),
        }),
      );
    contact('vogt', 6, 'Lenkungskreis, Go-live-Termin bestätigt', 8);
    contact('krueger', 9, 'Architekturabstimmung Netzwerk', 5);
    contact('lorenz', 4, 'Testfälle für den Client besprochen', 10);
    contact('hartmann', 52, 'Erstes Gespräch zu Auswertungen'); // überfällig
    contact('ehlers', 20, 'Verzeichnis der Verarbeitungstätigkeiten angestoßen');
    contact('ostermann', 2, 'Jour fixe');
    contact('wendt', 15, 'Netzwerkfreigaben angefragt');
    contact('sommer', 3, 'Wochenplanung');
    sh.addExpectation(
      db,
      pid,
      S.hartmann,
      form(sh.expectationSchema, {
        description: 'Auswertungen nur auf Teamebene, keine Einzelkontrolle',
        response: 'Auswertungskonzept wird bis zum Meilenstein M-05 abgestimmt.',
        status: 'in Klärung',
      }),
    );
    sh.addExpectation(
      db,
      pid,
      S.vogt,
      form(sh.expectationSchema, {
        description: 'Monatlich ein kurzer Statusbericht',
        response: 'Statusbericht im Lenkungskreis, Kurzfassung per Mail.',
        status: 'erfüllt',
      }),
    );

    // --- Arbeitspakete und RACI -----------------------------------------------------------
    const W = {};
    const wp = (key, v) => {
      W[key] = wps.createWorkPackage(
        db,
        pid,
        form(wps.workPackageSchema, { ...v, parent_id: v.parent ? W[v.parent] : '' }),
      );
      return W[key];
    };
    wp('ap1', {
      title: 'Anforderungen und Fachkonzept',
      start_date: d(-115),
      end_date: d(-70),
      effort_plan: '40',
      effort_actual: '44',
      effort_rest: '0',
      status: 'erledigt',
      goal: 'Fachlich abgestimmtes Konzept für Auftragserfassung, Rollen und Auswertungen.',
    });
    wp('ap2', { title: 'Server und Infrastruktur', start_date: d(-80), end_date: d(-5) });
    wp('ap21', {
      parent: 'ap2',
      title: 'Serverbereitstellung',
      start_date: d(-80),
      end_date: d(-30),
      effort_plan: '20',
      effort_actual: '18',
      effort_rest: '0',
      status: 'erledigt',
      goal: 'Virtuelle Server für Anwendung und Datenbank stehen bereit.',
    });
    wp('ap22', {
      parent: 'ap2',
      title: 'Netzwerk und Sicherheit',
      start_date: d(-50),
      end_date: d(-5),
      effort_plan: '15',
      effort_actual: '14',
      effort_rest: '6',
      status: 'in Arbeit',
      progress: '70',
      goal: 'Netzwerkzonen, Firewall-Freigaben und Zertifikate sind eingerichtet und dokumentiert.',
      open_points: 'Firewall-Freigabe zum ERP noch offen.',
    });
    wp('ap3', { title: 'Client-Anwendung', start_date: d(-60), end_date: d(50) });
    wp('ap31', {
      parent: 'ap3',
      title: 'Entwicklung Windows-Client',
      start_date: d(-60),
      end_date: d(30),
      effort_plan: '80',
      effort_actual: '55',
      effort_rest: '40',
      status: 'in Arbeit',
      progress: '55',
      goal: 'Client mit Auftragserfassung, Suche und Druck.',
      open_points: 'Aufwand über Plan, Änderungsantrag CR-002 in Bewertung.',
    });
    wp('ap32', {
      parent: 'ap3',
      title: 'Installationspaket und Rollout-Skripte',
      start_date: d(10),
      end_date: d(50),
      effort_plan: '25',
      effort_actual: '0',
      effort_rest: '25',
      status: 'offen',
      goal: 'Der Client lässt sich per Softwareverteilung auf allen Arbeitsplätzen installieren.',
    });
    wp('ap4', {
      title: 'Server-Anwendung und Schnittstellen',
      start_date: d(-70),
      end_date: d(40),
    });
    wp('ap41', {
      parent: 'ap4',
      title: 'API und Datenbank',
      start_date: d(-70),
      end_date: d(20),
      effort_plan: '60',
      effort_actual: '40',
      effort_rest: '18',
      status: 'blockiert',
      progress: '65',
      goal: 'Datenbank und API für Aufträge, Kunden und Artikel sind produktionsreif.',
      open_points: 'Warten auf Zugang zur ERP-Testumgebung.',
      risks_note: 'R-001',
    });
    wp('ap42', {
      parent: 'ap4',
      title: 'ERP-Schnittstelle',
      start_date: d(-20),
      end_date: d(40),
      effort_plan: '35',
      effort_actual: '12',
      effort_rest: '23',
      status: 'in Arbeit',
      progress: '35',
      goal: 'Aufträge werden automatisch ans ERP übergeben, Fehler werden gemeldet.',
    });
    wp('ap5', {
      title: 'Datenmigration',
      start_date: d(0),
      end_date: d(70),
      effort_plan: '45',
      effort_actual: '0',
      effort_rest: '45',
      status: 'offen',
      goal: 'Die Aufträge der letzten 5 Jahre sind bereinigt im neuen System.',
    });
    wp('ap6', {
      title: 'Test und Abnahme',
      start_date: d(40),
      end_date: d(105),
      effort_plan: '50',
      effort_actual: '0',
      effort_rest: '50',
      status: 'offen',
      goal: 'Der Abnahmetest mit der Fachabteilung ist bestanden.',
    });
    wp('ap7', {
      title: 'Schulung und Rollout',
      start_date: d(90),
      end_date: d(140),
      effort_plan: '40',
      effort_actual: '0',
      effort_rest: '40',
      status: 'offen',
      goal: 'Alle 45 Vertriebsmitarbeitenden sind geschult und arbeiten im neuen System.',
    });
    for (const [wk, kind, text] of [
      ['ap1', 'deliverable', 'Fachkonzept (freigegeben)'],
      ['ap1', 'criterion', 'Konzept vom Lenkungskreis freigegeben'],
      ['ap31', 'deliverable', 'Client-Installer (Beta)'],
      ['ap31', 'criterion', 'Alle Muss-Anforderungen des Fachkonzepts umgesetzt'],
      ['ap41', 'deliverable', 'REST-API mit Dokumentation'],
    ]) {
      wps.addChecklistItem(db, pid, W[wk], { kind, text });
    }
    wps.addDependency(db, pid, W.ap31, W.ap41);
    wps.addDependency(db, pid, W.ap5, W.ap42);

    const C = {};
    for (const [key, label, stakeholder] of [
      ['pl', 'Projektleitung', null],
      ['vogt', 'Auftraggeberin', S.vogt],
      ['krueger', 'IT-Leitung', S.krueger],
      ['lorenz', 'Key User', S.lorenz],
      ['ostermann', 'Lieferant', S.ostermann],
      ['sommer', 'Technische Leitung', S.sommer],
    ]) {
      C[key] = raci.addColumn(db, pid, { stakeholder_id: stakeholder, label });
    }
    const matrix = {
      ap1: { pl: 'A', vogt: 'C', krueger: 'C', lorenz: 'R', sommer: 'C' },
      ap21: { pl: 'I', krueger: 'A', sommer: 'R' },
      ap22: { pl: 'I', krueger: 'A', sommer: 'R' },
      ap31: { pl: 'A', lorenz: 'C', ostermann: 'R', sommer: 'C' },
      ap32: { pl: 'A', ostermann: 'R', sommer: 'C' },
      ap41: { pl: 'A', ostermann: 'R', sommer: 'C' },
      ap42: { pl: 'A', krueger: 'C', ostermann: 'R', sommer: 'R' },
      ap5: { pl: 'A', lorenz: 'C', sommer: 'R' },
      ap6: { pl: 'A', vogt: 'I', lorenz: 'R', ostermann: 'C' },
      ap7: { pl: 'A', vogt: 'I', lorenz: 'R', sommer: 'C' },
    };
    for (const [wk, cells] of Object.entries(matrix)) {
      for (const [col, value] of Object.entries(cells)) raci.setCell(db, pid, W[wk], C[col], value);
    }

    // --- Meilensteine ---------------------------------------------------------------------
    const M = {};
    const milestone = (key, v) => {
      M[key] = ms.createMilestone(db, pid, form(ms.milestoneSchema, v));
      return M[key];
    };
    milestone('m1', {
      title: 'Anforderungen freigegeben',
      plan_date: d(-70),
      status: 'in Abnahme',
      responsible_id: S.sommer,
      acceptance_by_id: S.vogt,
      acceptance_criteria:
        '- Fachkonzept liegt vor\n- Lenkungskreis hat zugestimmt\n- Datenschutz hat das Konzept gesehen',
    });
    milestone('m2', {
      title: 'Infrastruktur bereit',
      plan_date: d(-35),
      status: 'in Abnahme',
      responsible_id: S.wendt,
      acceptance_by_id: S.krueger,
      acceptance_criteria: '- Server erreichbar\n- Monitoring eingerichtet\n- Backup getestet',
    });
    ms.updateMilestone(
      db,
      pid,
      M.m2,
      form(ms.milestoneSchema, {
        title: 'Infrastruktur bereit',
        plan_date: d(-25),
        status: 'in Abnahme',
        responsible_id: S.wendt,
        acceptance_by_id: S.krueger,
        acceptance_criteria: '- Server erreichbar\n- Monitoring eingerichtet\n- Backup getestet',
        shift_reason: 'Lieferung der Server-Hardware verspätet.',
        shift_approved_by: 'Tobias Krüger',
      }),
      d(-38),
    );
    milestone('m3', {
      title: 'Schnittstelle ERP spezifiziert',
      plan_date: d(-8),
      status: 'in Arbeit',
      responsible_id: S.sommer,
      acceptance_by_id: S.krueger,
      acceptance_criteria:
        '- Datenfelder abgestimmt\n- Fehlerverhalten beschrieben\n- ERP-Hersteller hat bestätigt',
    });
    milestone('m4', {
      title: 'Client-Beta verfügbar',
      plan_date: d(14),
      status: 'in Arbeit',
      responsible_id: S.ostermann,
      acceptance_by_id: S.lorenz,
      acceptance_criteria: '- Beta installierbar\n- Auftrag anlegen, suchen, drucken funktioniert',
    });
    ms.updateMilestone(
      db,
      pid,
      M.m4,
      form(ms.milestoneSchema, {
        title: 'Client-Beta verfügbar',
        plan_date: d(14),
        forecast_date: d(28),
        status: 'in Arbeit',
        responsible_id: S.ostermann,
        acceptance_by_id: S.lorenz,
        acceptance_criteria:
          '- Beta installierbar\n- Auftrag anlegen, suchen, drucken funktioniert',
        shift_reason: 'Zugang zur ERP-Testumgebung fehlt, Entwicklung wartet.',
        shift_approved_by: '',
      }),
      d(-4),
    );
    milestone('m5', {
      title: 'Testlauf Datenmigration',
      plan_date: d(60),
      forecast_date: d(66),
      status: 'offen',
      responsible_id: S.sommer,
      acceptance_by_id: S.lorenz,
      acceptance_criteria:
        '- 5 Jahre Auftragsdaten migriert\n- Stichprobe von 100 Aufträgen fehlerfrei',
    });
    milestone('m6', {
      title: 'Abnahmetest bestanden',
      plan_date: d(105),
      status: 'offen',
      responsible_id: S.lorenz,
      acceptance_by_id: S.vogt,
      acceptance_criteria: '- Alle Testfälle bestanden\n- Keine kritischen Mängel',
    });
    milestone('m7', {
      title: 'Go-live',
      plan_date: d(130),
      status: 'offen',
      responsible_id: S.vogt,
      acceptance_by_id: S.vogt,
      acceptance_criteria: '- Alle Standorte umgestellt\n- Altsysteme abgeschaltet',
    });
    for (const [m, list] of Object.entries({
      m1: ['ap1'],
      m2: ['ap21', 'ap22'],
      m3: ['ap42'],
      m4: ['ap31', 'ap41'],
      m5: ['ap5'],
      m6: ['ap6'],
      m7: ['ap7'],
    })) {
      for (const k of list) ms.linkWorkPackage(db, pid, M[m], W[k]);
    }

    // --- Abnahmen (setzen den Meilensteinstatus) ------------------------------------------
    const A1 = acceptances.create(
      db,
      pid,
      form(acceptances.acceptanceSchema, {
        milestone_id: M.m1,
        acceptance_date: d(-68),
        contractor: 'Alex Brandt',
        acceptor: 'Dr. Marlene Vogt',
        basis: 'Fachkonzept Version 1.0',
        result: 'abgenommen',
        notes: 'Freigabe im Lenkungskreis.',
      }),
    ).id;
    for (const item of acceptances.getDetail(db, pid, A1, today).criteria) {
      acceptances.saveCriteria(db, pid, A1, [
        { id: item.id, result: 'erfüllt', evidence: 'Protokoll Lenkungskreis', remark: '' },
      ]);
    }
    const A2 = acceptances.create(
      db,
      pid,
      form(acceptances.acceptanceSchema, {
        milestone_id: M.m2,
        acceptance_date: d(-24),
        contractor: 'Petra Wendt',
        acceptor: 'Tobias Krüger',
        basis: 'Checkliste Infrastruktur',
        result: 'mit Mängeln',
        reservation_until: d(6),
        notes: 'Monitoring läuft, Alarmierung per E-Mail fehlt noch.',
      }),
    ).id;
    acceptances.addDefect(
      db,
      pid,
      A2,
      form(acceptances.defectSchema, {
        text: 'Alarmierung bei Serverausfall per E-Mail einrichten',
        severity: 'wesentlich',
        due_date: d(6),
        responsible_id: S.wendt,
      }),
    );
    // Eine offene Abnahme für M-04 (Vorbereitung, noch ohne Ergebnis)
    acceptances.create(
      db,
      pid,
      form(acceptances.acceptanceSchema, {
        milestone_id: M.m4,
        acceptance_date: d(28),
        contractor: 'Kai Ostermann',
        acceptor: 'Sabine Lorenz',
        result: 'offen',
      }),
    );

    // --- Aufgaben -------------------------------------------------------------------------
    const T = {};
    const task = (key, v) => {
      T[key] = tasks.create(db, pid, form(tasks.taskSchema, v));
      return T[key];
    };
    task('t1', {
      title: 'Firewall-Freigabe zum ERP beantragen',
      outcome: 'Freigabe liegt vor',
      responsible_id: S.wendt,
      due_date: d(-6),
      status: 'in Arbeit',
    });
    task('t2', {
      title: 'Auswertungskonzept mit Betriebsrat abstimmen',
      outcome: 'Abgestimmtes Konzept',
      responsible_id: S.hartmann,
      due_date: d(-3),
      status: 'offen',
    });
    task('t3', {
      title: 'Testfälle für den Client schreiben',
      outcome: '30 Testfälle in der Testliste',
      responsible_id: S.lorenz,
      due_date: d(7),
      status: 'in Arbeit',
    });
    task('t4', {
      title: 'ERP-Testzugang beim Hersteller anfordern',
      outcome: 'Zugangsdaten für Testumgebung',
      responsible_id: S.sommer,
      due_date: d(-1),
      status: 'blockiert',
      notes: 'Hersteller antwortet nicht. Eskalation über Q-001.',
    });
    task('t5', {
      title: 'Schulungskonzept entwerfen',
      outcome: 'Entwurf für Lenkungskreis',
      responsible_id: S.lorenz,
      due_date: d(21),
      status: 'offen',
    });
    task('t6', {
      title: 'Backup-Konzept Datenbank dokumentieren',
      outcome: 'Dokument im Projektordner',
      responsible_id: S.wendt,
      due_date: d(2),
      status: 'offen',
    });
    task('t7', {
      title: 'Verzeichnis der Verarbeitungstätigkeiten ergänzen',
      outcome: 'Eintrag abgestimmt',
      responsible_id: S.ehlers,
      due_date: d(12),
      status: 'offen',
    });
    task('t8', {
      title: 'Server-Hardware abnehmen',
      outcome: 'Abnahmeprotokoll',
      responsible_id: S.wendt,
      due_date: d(-30),
      status: 'erledigt',
    });
    task('t9', {
      title: 'Lenkungskreis-Unterlagen erstellen',
      outcome: 'Folien verschickt',
      responsible_id: S.sommer,
      due_date: d(5),
      status: 'offen',
    });
    task('t10', {
      title: 'Rollout-Termine mit den Standorten klären',
      outcome: 'Terminübersicht',
      responsible_id: S.vogt,
      due_date: d(40),
      status: 'offen',
    });
    task('t11', {
      title: 'Datenbereinigung Altbestand planen',
      outcome: 'Aufwandsschätzung',
      responsible_id: S.sommer,
      due_date: d(10),
      status: 'in Arbeit',
    });
    task('t12', {
      title: 'Kick-off-Folien archivieren',
      outcome: 'Ablage erledigt',
      responsible_id: S.brandes,
      due_date: d(-100),
      status: 'erledigt',
    });

    // --- RAID -----------------------------------------------------------------------------
    const R = {};
    const raidItem = (key, v) => {
      R[key] = raid.create(db, pid, form(raid.raidSchema, v), today);
      return R[key];
    };
    raidItem('r1', {
      type: 'risk',
      title: 'ERP-Schnittstelle lässt sich nicht rechtzeitig testen',
      notes: 'Hersteller liefert Testzugang nicht pünktlich.',
      category: 'Technik',
      probability: '3',
      impact: '4',
      measure: 'Eskalation über Lieferanten, Mock-Server als Rückfallebene',
      responsible_id: S.sommer,
      due_date: d(7),
      status: 'offen',
      last_reviewed: d(-2),
    });
    raidItem('r2', {
      type: 'risk',
      title: 'Key-User fällt in der Testphase aus',
      category: 'Personal',
      probability: '2',
      impact: '3',
      measure: 'Vertretung benennen, Tests dokumentieren',
      responsible_id: S.lorenz,
      due_date: d(30),
      status: 'beobachtet',
      last_reviewed: d(-4),
    });
    raidItem('r3', {
      type: 'risk',
      title: 'Migrationsdaten enthalten viele Dubletten',
      category: 'Daten',
      probability: '3',
      impact: '2',
      measure: 'Bereinigungsregeln früh festlegen',
      responsible_id: S.sommer,
      due_date: d(15),
      status: 'offen',
      last_reviewed: d(-30),
    });
    raidItem('r4', {
      type: 'risk',
      title: 'Betriebsrat blockiert Einführung',
      category: 'Organisation',
      probability: '2',
      impact: '4',
      measure: 'Auswertungskonzept vorab abstimmen',
      responsible_id: S.hartmann,
      due_date: d(20),
      status: 'offen',
      last_reviewed: d(-9),
    });
    raidItem('r5', {
      type: 'risk',
      title: 'Hohe Auslastung der Technischen Leitung',
      category: 'Personal',
      probability: '3',
      impact: '3',
      measure: 'Aufgaben an Lieferanten abgeben',
      responsible_id: S.sommer,
      due_date: d(25),
      status: 'offen',
      last_reviewed: d(-3),
    });
    raidItem('a1', {
      type: 'assumption',
      title: 'Der ERP-Hersteller stellt bis Monatsende eine Test-API bereit',
      basis: 'Zusage im Kickoff',
      consequence: 'Meilenstein M-03 verschiebt sich',
      responsible_id: S.sommer,
      due_date: d(6),
      status: 'ungeprüft',
      last_reviewed: d(-5),
    });
    raidItem('a2', {
      type: 'assumption',
      title: 'Alle Clients laufen auf Windows 11',
      basis: 'Aussage IT-Betrieb',
      consequence: 'Zusätzlicher Aufwand für Kompatibilität',
      responsible_id: S.wendt,
      due_date: d(-10),
      status: 'bestätigt',
      result: 'Inventarliste bestätigt es.',
    });
    raidItem('i1', {
      type: 'issue',
      title: 'ERP-Testumgebung ist nicht erreichbar',
      notes: 'Blockiert API-Entwicklung seit zwei Wochen.',
      priority: 'hoch',
      escalate: 'on',
      measure: 'Eskalation an Hersteller-Geschäftsführung',
      responsible_id: S.krueger,
      due_date: d(3),
      status: 'in Arbeit',
      last_reviewed: d(-1),
    });
    raidItem('i2', {
      type: 'issue',
      title: 'Druckvorlagen weichen vom Fachkonzept ab',
      priority: 'mittel',
      responsible_id: S.ostermann,
      due_date: d(10),
      status: 'offen',
      last_reviewed: d(-6),
    });
    raidItem('d1', {
      type: 'dependency',
      title: 'Netzwerkfreischaltung zum ERP-Segment',
      direction: 'von IT-Betrieb',
      contact: 'Petra Wendt',
      responsible_id: S.wendt,
      due_date: d(4),
      promised_date: d(3),
      status: 'zugesagt',
      last_reviewed: d(-4),
    });
    raidItem('d2', {
      type: 'dependency',
      title: 'Testdaten aus dem Vertrieb',
      direction: 'vom Fachbereich',
      contact: 'Sabine Lorenz',
      responsible_id: S.lorenz,
      due_date: d(25),
      promised_date: d(20),
      status: 'zugesagt',
      last_reviewed: d(-8),
    });
    raidItem('d3', {
      type: 'dependency',
      title: 'ERP-Hersteller liefert Schnittstellenbeschreibung',
      direction: 'vom ERP-Hersteller',
      contact: 'Support ERP',
      responsible_id: S.sommer,
      due_date: d(10),
      promised_date: d(9),
      status: 'zugesagt',
      last_reviewed: d(-3),
    });
    raid.convertToIssue(db, pid, R.r1, today); // Risiko eingetreten → Issue

    // --- Entscheidungen -------------------------------------------------------------------
    const E = {};
    const decision = (key, v) => {
      E[key] = decisions.create(db, pid, form(decisions.decisionSchema, v), today);
      return E[key];
    };
    decision('e1', {
      title: 'Windows-Client statt Web-Oberfläche',
      context: 'Vertrieb arbeitet mit Barcode-Scannern und lokalem Druck.',
      options: '1. Windows-Client\n2. Browseranwendung',
      recommendation: 'Windows-Client',
      decider_id: S.vogt,
      status: 'beschlossen',
      decided_on: d(-100),
      decision: 'Windows-Client',
      rationale: 'Scanner- und Druckeranbindung ist ohne Browser-Workarounds möglich.',
      participants: 'Lenkungskreis',
    });
    decision('e2', {
      title: 'Hosting im eigenen Rechenzentrum',
      context: 'Datenschutz verlangt Standort in der EU.',
      options: '1. Eigenes Rechenzentrum\n2. Externer Hoster',
      decider_id: S.krueger,
      status: 'beschlossen',
      decided_on: d(-90),
      decision: 'Eigenes Rechenzentrum',
      rationale: 'Keine zusätzlichen Betriebskosten, Datenschutz geklärt.',
    });
    decision('e3', {
      title: 'Datenmigration: 5 Jahre statt 10 Jahre',
      decider_id: S.vogt,
      status: 'beschlossen',
      decided_on: d(-45),
      decision: '5 Jahre',
      rationale: 'Ältere Aufträge bleiben im Archivsystem lesbar.',
    });
    decision('e4', {
      title: 'Rollout in zwei Wellen oder an einem Wochenende?',
      context: 'Drei Standorte, Hochsaison ab November.',
      options: '1. Zwei Wellen\n2. Ein Wochenende',
      recommendation: 'Zwei Wellen',
      decider_id: S.vogt,
      due_date: d(4),
      consequence_if_late: 'Schulungstermine können nicht geplant werden.',
      status: 'vorgeschlagen',
    });
    decision('e5', {
      title: 'Zusätzliche Berichtsfunktion im Client',
      context: 'CR-002 zur Bewertung.',
      decider_id: S.vogt,
      due_date: d(-3),
      consequence_if_late: 'Entwicklung wartet auf Klärung.',
      status: 'vorgeschlagen',
    });
    decision('e6', {
      title: 'Mobile App im ersten Release',
      decider_id: S.vogt,
      status: 'verworfen',
      decided_on: d(-110),
      decision: 'Nein',
      rationale: 'Nicht im Umfang, spätere Stufe.',
    });

    // --- Änderungsanträge -----------------------------------------------------------------
    const CR = {};
    const change = (key, v) => {
      CR[key] = changes.create(db, pid, form(changes.changeSchema, v), today);
      return CR[key];
    };
    change('c1', {
      title: 'Schulung für Standorte erweitern',
      description: 'Zusätzliche Präsenzschulung an den Standorten.',
      reason: 'Wunsch des Auftraggebers nach Präsenztrainings.',
      requester: 'Dr. Marlene Vogt',
      request_date: d(-70),
      priority: 'mittel',
      effort_pt: '6',
      effort_external_pt: '4',
      cost_eur: '28000',
      shift_days: '7',
      decider_id: S.vogt,
      status: 'genehmigt',
      decided_on: d(-62),
      decision_reason: 'Nutzerakzeptanz hat Vorrang.',
    });
    change('c2', {
      title: 'Berichtsfunktion im Client ergänzen',
      description: 'Auswertung offener Aufträge direkt im Client.',
      reason: 'Vertrieb will keine Excel-Exporte.',
      requester: 'Sabine Lorenz',
      request_date: d(-12),
      priority: 'hoch',
      effort_pt: '25',
      effort_external_pt: '20',
      cost_eur: '60000',
      shift_days: '14',
      options_text:
        'A: im Client umsetzen (+25 PT, +14 Tage) · B: Standardbericht im Server, Aufruf aus dem Client (+8 PT) · C: nach Go-live als Folgeprojekt · Empfehlung: B',
      decider_id: S.vogt,
      status: 'bewertet',
    });
    change('c3', {
      title: 'Zweite Druckvorlage für Lieferscheine',
      description: 'Lieferscheine in Landessprache.',
      reason: 'Kunden in Polen und Tschechien reklamieren deutschsprachige Lieferscheine.',
      requester: 'Innendienst',
      request_date: d(-10),
      priority: 'niedrig',
      effort_pt: '2',
      cost_eur: '2400',
      shift_days: '0',
      status: 'beantragt',
    });
    change('c4', {
      title: 'Anbindung der Buchhaltung',
      description: 'Rechnungsexport direkt in die Buchhaltung.',
      reason: 'Spart der Buchhaltung die manuelle Erfassung der Rechnungen.',
      requester: 'Ralf Brandes',
      request_date: d(-40),
      priority: 'niedrig',
      effort_pt: '30',
      cost_eur: '45000',
      shift_days: '20',
      decider_id: S.vogt,
      status: 'abgelehnt',
      decided_on: d(-30),
      decision_reason: 'Ausdrücklich nicht im Umfang.',
    });
    for (const [type, id, code] of [
      ['change_request', CR.c2, 'AP-3.1'],
      ['change_request', CR.c1, 'AP-7'],
      ['raid_item', R.r1, 'AP-4.1'],
      ['raid_item', R.d3, 'AP-4.2'],
      ['decision', E.e5, 'CR-002'],
    ]) {
      const r = references.linkByCode(db, pid, type, id, code);
      if (!r.ok) throw new Error(`Verknüpfung ${code}: ${r.error}`);
    }

    // --- Lieferanten, Lieferungen, Mängel -------------------------------------------------
    const L = {};
    L.nordlicht = suppliers.create(
      db,
      pid,
      form(suppliers.supplierSchema, {
        name: 'Nordlicht Software GmbH',
        service: 'Entwicklung Client und Server-Anwendung',
        contract_ref: 'Werkvertrag WV-2026-014',
        contract_value: '240000',
        contract_start: d(-110),
        contract_end: d(140),
        contact_name: 'Kai Ostermann',
        contact_info: 'k.ostermann@nordlicht.example, 040 000000',
        // Intern verantwortlich: jemand aus dem eigenen Haus (Technische Leitung), nicht der Lieferant
        responsible_id: S.sommer,
        escalation_contact: 'Geschäftsführung Nordlicht, Frau Petersen',
        meeting_rhythm: 'wöchentlich',
        channel: 'E-Mail und Jour fixe',
      }),
    );
    L.rzsued = suppliers.create(
      db,
      pid,
      form(suppliers.supplierSchema, {
        name: 'Rechenzentrum Süd GmbH',
        service: 'Server-Hardware und Backup-Anbindung',
        contract_ref: 'Rahmenvertrag RZ-77',
        contract_value: '70000',
        contract_start: d(-100),
        contract_end: d(60),
        contact_name: 'Lena Reuter',
        contact_info: 'l.reuter@rz-sued.example',
        responsible_id: S.wendt,
        escalation_contact: 'Vertriebsleitung RZ Süd',
        meeting_rhythm: 'alle 2 Wochen',
        channel: 'Telefon',
      }),
    );
    for (const item of suppliers.listChecklist(db, L.nordlicht).items.slice(0, 5)) {
      suppliers.toggleChecklistItem(db, pid, item.id);
    }
    const D = {};
    const delivery = (key, v) => {
      D[key] = deliveries.createDelivery(db, pid, form(deliveries.deliverySchema, v));
      return D[key];
    };
    delivery('d11', {
      supplier_id: L.nordlicht,
      title: 'Fachkonzept-Review und Prototyp',
      due_date: d(-62),
      status: 'abgenommen',
      acceptance_criteria: 'Review-Protokoll liegt vor',
    });
    delivery('d12', {
      supplier_id: L.nordlicht,
      title: 'Client-Beta',
      due_date: d(14),
      promised_date: d(13),
      status: 'bestellt',
      acceptance_criteria: 'Installierbar, Kernfunktionen laufen',
    });
    delivery('d13', {
      supplier_id: L.nordlicht,
      title: 'API-Dokumentation',
      due_date: d(6),
      promised_date: d(5),
      status: 'bestellt',
      acceptance_criteria: 'OpenAPI-Datei, Beispiele',
    });
    delivery('d21', {
      supplier_id: L.rzsued,
      title: 'Server-Hardware',
      due_date: d(-40),
      status: 'geliefert',
    });
    delivery('d22', {
      supplier_id: L.rzsued,
      title: 'Backup-Anbindung',
      due_date: d(18),
      promised_date: d(18),
      status: 'bestellt',
    });
    deliveries.createDefect(
      db,
      pid,
      form(deliveries.defectSchema, {
        delivery_id: D.d21,
        title: 'Zweites Netzteil des Datenbankservers defekt',
        reported_on: d(-12),
        fix_due: d(-3),
        status: 'behoben',
        notes: 'Ersatz wurde eingebaut, Abnahme der Reparatur steht aus.',
      }),
      today,
    );

    // --- Schnittstellen und Fragen --------------------------------------------------------
    const IF = {};
    IF.erp = interfaces.create(
      db,
      pid,
      form(interfaces.interfaceSchema, {
        name: 'ERP: Auftragsexport',
        kind: 'REST/JSON',
        provider: 'Auftragsverwaltung',
        consumer: 'ERP',
        spec_link: 'https://wiki.beispiel.example/erp-auftragsexport',
        spec_version: '0.4',
        spec_status: 'Entwurf',
        impl_status: 'in Arbeit',
        testable_from: d(10),
        responsible_id: S.sommer,
        purpose: 'Aufträge nach Freigabe an das ERP übergeben.',
        protocol: 'HTTPS, JSON',
        auth: 'Technischer Benutzer über Client-Zertifikat',
        error_behavior: 'Wiederholung nach 5 Minuten, danach Alarm',
        security: 'TLS 1.2',
        privacy: 'Enthält Kundenstammdaten',
      }),
    );
    IF.ad = interfaces.create(
      db,
      pid,
      form(interfaces.interfaceSchema, {
        name: 'Active Directory: Anmeldung',
        kind: 'LDAPS',
        provider: 'Active Directory',
        consumer: 'Auftragsverwaltung',
        spec_version: '1.0',
        spec_status: 'eingefroren',
        impl_status: 'getestet',
        responsible_id: S.wendt,
        agreed_on: d(-80),
        agreed_by: 'Tobias Krüger',
        purpose: 'Single Sign-on der Mitarbeitenden.',
      }),
    );
    interfaces.create(
      db,
      pid,
      form(interfaces.interfaceSchema, {
        name: 'Reporting-Export',
        kind: 'Dateiexport (CSV)',
        provider: 'Auftragsverwaltung',
        consumer: 'Controlling',
        purpose: 'Monatlicher Export der Auftragsdaten für die Budget- und Vertriebsauswertung.',
        spec_status: 'abgestimmt',
        impl_status: 'offen',
        testable_from: d(70),
        responsible_id: S.sommer,
      }),
    );
    interfaces.questions.create(
      db,
      pid,
      form(interfaces.questionSchema, {
        interface_id: IF.erp,
        question: 'Welche Felder sind im ERP Pflicht, wenn ein Kunde mehrere Lieferadressen hat?',
        addressee: 'ERP-Hersteller, Support',
        due_date: d(-2),
        status: 'offen',
      }),
    );
    interfaces.questions.create(
      db,
      pid,
      form(interfaces.questionSchema, {
        interface_id: IF.erp,
        question: 'Gibt es ein Limit für Aufträge pro Minute?',
        addressee: 'ERP-Hersteller, Support',
        due_date: d(-20),
        status: 'beantwortet',
        answer: 'Maximal 60 Aufträge pro Minute; darüber Wiederholung nötig.',
      }),
    );

    // --- Kommunikationsplan ---------------------------------------------------------------
    const EV = {};
    EV.team = comm.events.create(
      db,
      pid,
      form(comm.eventSchema, {
        title: 'Projektteam-Jour-fixe',
        rhythm: 'wöchentlich',
        duration_min: '45',
        participants: 'Projektleitung, Technische Leitung, Lieferant, Key User',
        purpose: 'Stand, Blocker, nächste Schritte',
        leader: 'Alex Brandt',
        recorder: 'Mira Sommer',
        storage: 'Projektordner/Protokolle',
      }),
    );
    EV.lk = comm.events.create(
      db,
      pid,
      form(comm.eventSchema, {
        title: 'Lenkungskreis',
        rhythm: 'monatlich',
        duration_min: '60',
        participants: 'Auftraggeberin, IT-Leitung, Projektleitung',
        purpose: 'Entscheidungen, Budget, Risiken',
        leader: 'Dr. Marlene Vogt',
        recorder: 'Alex Brandt',
      }),
    );
    const BR = {};
    BR.status = comm.reports.create(
      db,
      pid,
      form(comm.reportSchema, {
        title: 'Statusbericht an den Lenkungskreis',
        recipients: 'Dr. Marlene Vogt, Tobias Krüger',
        rhythm: 'alle 2 Wochen',
        format: 'PDF',
        sender_id: S.sommer,
        last_sent: d(-17),
      }),
    );
    comm.reports.create(
      db,
      pid,
      form(comm.reportSchema, {
        title: 'Budgetübersicht an das Controlling',
        recipients: 'Ralf Brandes',
        rhythm: 'monatlich',
        format: 'E-Mail',
        last_sent: d(-12),
      }),
    );
    for (const [key, info, channel, rhythm, responsible] of [
      [
        'vogt',
        'Fortschritt, Budget, Entscheidungsbedarf',
        'Lenkungskreis, Kurzbericht per Mail',
        'monatlich',
        S.sommer,
      ],
      ['krueger', 'Architektur, Betrieb, Risiken', 'Jour fixe', 'alle 2 Wochen', S.sommer],
      ['lorenz', 'Testtermine, Schulung', 'Teams-Chat und Jour fixe', 'wöchentlich', S.sommer],
      ['hartmann', 'Auswertungskonzept, Zeitplan', 'persönliches Gespräch', 'monatlich', S.sommer],
    ]) {
      comm.saveStakeholderComm(
        db,
        pid,
        S[key],
        form(comm.stakeholderCommSchema, {
          info_need: info,
          channel,
          rhythm,
          responsible_id: responsible,
        }),
      );
    }

    // --- Besprechungen --------------------------------------------------------------------
    const BP = {};
    BP.kick = meetings.create(
      db,
      pid,
      form(meetings.meetingSchema, {
        title: 'Kick-off',
        meeting_date: d(-118),
        start_time: '10:00',
        end_time: '12:00',
        location: 'Besprechungsraum 2',
        leader: 'Alex Brandt',
        recorder: 'Mira Sommer',
        participants_text: 'Vogt, Krüger, Lorenz, Ostermann, Wendt',
        distribution: 'Alle Teilnehmenden, Betriebsrat, Datenschutz',
        agenda: 'Ziele, Umfang, Rollen, Zeitplan',
        results: 'Ziele und Umfang bestätigt, Lenkungskreis monatlich.',
        status: 'genehmigt',
        attendee: [S.vogt, S.krueger, S.lorenz, S.ostermann, S.wendt],
      }),
      d(-118),
    );
    BP.lk = meetings.create(
      db,
      pid,
      form(meetings.meetingSchema, {
        title: 'Lenkungskreis',
        event_id: EV.lk,
        meeting_date: d(-30),
        start_time: '14:00',
        end_time: '15:00',
        location: 'Vorstandsetage',
        leader: 'Dr. Marlene Vogt',
        recorder: 'Alex Brandt',
        participants_text: 'Vogt, Krüger, Brandt',
        distribution: 'Lenkungskreis, Controlling',
        agenda: 'Status, Budget, Änderungsantrag CR-001',
        results: 'CR-001 genehmigt. Budget im Plan. Netzwerkfreigabe bis Monatsende.',
        open_points: 'Rollout-Strategie (Wellen) entscheiden.',
        status: 'versendet',
        sent_on: d(-29),
        attendee: [S.vogt, S.krueger],
      }),
      d(-29),
    );
    BP.team = meetings.create(
      db,
      pid,
      form(meetings.meetingSchema, {
        title: 'Projektteam-Jour-fixe',
        event_id: EV.team,
        meeting_date: d(-3),
        start_time: '09:00',
        end_time: '09:45',
        location: 'Teams',
        leader: 'Alex Brandt',
        recorder: 'Mira Sommer',
        participants_text: 'Brandt, Sommer, Ostermann, Lorenz',
        distribution: 'Kernteam',
        agenda: 'Stand Client-Beta, ERP-Testzugang, Testfälle',
        results:
          'ERP-Testzugang weiterhin offen. Client-Beta verschiebt sich um zwei Wochen. Testfälle werden bis nächste Woche geschrieben.',
        open_points: 'Eskalation an den ERP-Hersteller.',
        status: 'Entwurf',
        attendee: [S.sommer, S.ostermann, S.lorenz],
      }),
      d(-3),
    );
    const protocol = meetings.createFromProtocol(
      db,
      pid,
      meetings.getDetail(db, pid, BP.team, today),
      meetings.formRows({
        t_title: [
          'ERP-Hersteller telefonisch eskalieren',
          'Bestätigung zum Verschiebungstermin von Nordlicht einholen',
        ],
        t_outcome: [
          'Hersteller nennt einen verbindlichen Termin für den Testzugang',
          'Nordlicht bestätigt den neuen Beta-Termin schriftlich',
        ],
        t_resp: [String(S.krueger), String(S.ostermann)],
        t_due: [d(2), d(5)],
        d_title: ['Client-Beta um zwei Wochen verschieben'],
        d_decider: [String(S.vogt)],
        d_text: ['Verschiebung akzeptiert, wenn Testzugang bis nächste Woche steht'],
        r_type: ['risk'],
        r_title: ['Weitere Verschiebung durch fehlenden ERP-Testzugang'],
        r_resp: [String(S.sommer)],
        r_due: [d(7)],
      }),
      today,
    );
    if (!protocol.ok) throw new Error(`Protokollübernahme: ${JSON.stringify(protocol)}`);

    // --- Tagebuch -------------------------------------------------------------------------
    const entry = (v) => diary.create(db, pid, form(diary.diarySchema, v));
    entry({
      kind: 'tag',
      entry_date: d(-1),
      body: 'Gespräch mit Hersteller-Support: Testzugang soll Anfang nächster Woche kommen.',
      ampel: 'gelb',
    });
    const lastDay = entry({
      kind: 'tag',
      entry_date: d(-2),
      body: 'Testfälle gesichtet, 12 von 30 geschrieben.',
      ampel: 'gruen',
    });
    entry({
      kind: 'tag',
      entry_date: d(-3),
      body: 'Jour fixe: Client-Beta verschiebt sich, Eskalation vereinbart.',
      ampel: 'rot',
    });
    entry({
      kind: 'tag',
      entry_date: d(-16),
      body: 'Betriebsrat-Termin abgesagt, neuer Termin offen.',
      ampel: 'gelb',
    });
    for (const [offset, from] of [
      [-9, 'Konzept für Auswertungen abgestimmt'],
      [-16, 'Server vollständig installiert'],
      [-23, 'Lenkungskreis vorbereitet'],
    ]) {
      entry({
        kind: 'woche',
        entry_date: d(offset),
        ampel: offset === -9 ? 'gelb' : 'gruen',
        achieved: from,
        missed: offset === -9 ? 'ERP-Testzugang nicht erhalten' : '',
        new_risks: offset === -9 ? 'R-001 ERP-Test' : '',
        decisions_note: '',
        next_week: 'Weiter nach Plan',
        mood: offset === -9 ? 'angespannt' : 'gut',
      });
    }
    diary.addAddition(
      db,
      pid,
      lastDay,
      form(diary.additionSchema, {
        kind: 'Ergänzung',
        body: 'Es sind inzwischen 15 Testfälle geschrieben.',
      }),
    );

    // --- Lessons und Glossar --------------------------------------------------------------
    lessons.create(
      db,
      pid,
      form(lessons.lessonSchema, {
        kind: 'retro',
        lesson_date: d(-66),
        milestone_id: M.m1,
        category: 'Anforderungen',
        title: 'Retro Meilenstein „Anforderungen freigegeben“',
        went_well: 'Key User waren früh dabei, Konzept war schnell abgestimmt.',
        went_bad: 'Datenschutz kam spät hinzu.',
        learned: 'Datenschutz von Anfang an einladen.',
        next_steps: 'Datenschutz bei jedem Meilenstein vorab fragen.',
      }),
    );
    lessons.create(
      db,
      pid,
      form(lessons.lessonSchema, {
        kind: 'lesson',
        lesson_date: d(-20),
        category: 'Zulieferer',
        title: 'Hersteller-Zusagen schriftlich festhalten',
        what_happened: 'Mündliche Zusage für den Testzugang wurde nicht eingehalten.',
        cause: 'Keine Frist, keine Ansprechperson.',
        learned: 'Zusagen immer mit Datum und Namen per Mail bestätigen lassen.',
        recommendation: 'Vorlage für Zusagen im Projektordner.',
      }),
    );
    for (const [term, definition, remark] of [
      [
        'Abnahme',
        'Förmliche Bestätigung, dass ein Ergebnis die vereinbarten Kriterien erfüllt.',
        '',
      ],
      [
        'ERP',
        'Enterprise Resource Planning: das zentrale System für Waren, Finanzen und Aufträge.',
        'Hier: Hersteller „Nordwind ERP“.',
      ],
      ['Client', 'Programm auf dem Arbeitsplatzrechner, das mit dem Server spricht.', ''],
      ['Server', 'Zentraler Rechner, auf dem Anwendung und Datenbank laufen.', ''],
      ['Go-live', 'Tag, an dem die neue Anwendung im Echtbetrieb genutzt wird.', ''],
      [
        'Lenkungskreis',
        'Entscheidungsgremium des Projekts (Auftraggeberin, IT-Leitung, Projektleitung).',
        '',
      ],
      ['Staging', 'Testumgebung, die der Produktion möglichst gleicht.', ''],
      [
        'Toleranz',
        'Erlaubte Abweichung bei Termin und Budget, bevor der Auftraggeber entscheiden muss.',
        'Termin ±7 Tage, Budget ±10 %.',
      ],
    ]) {
      glossary.create(db, pid, form(glossary.glossarySchema, { term, definition, remark }));
    }

    // --- Review, Statusbericht, Ampel-Überschreibung, Heads-up, Übergabe --------------------
    const run = review.start(db, pid, d(-5));
    const runId = typeof run === 'object' ? run.id : run;
    for (const key of review.ITEM_KEYS.slice(0, 7)) review.toggle(db, pid, runId, key);
    review.complete(db, project(), runId, d(-5));

    const sbData = form(reports.reportSchema, {
      title: `Statusbericht KW ${isoWeekNumber(d(-8))}`,
      report_date: d(-8),
      period_from: d(-15),
      period_to: d(-8),
      author: 'Alex Brandt',
      recipients: 'Dr. Marlene Vogt, Tobias Krüger',
      summary: 'Projekt insgesamt im Rahmen, aber ERP-Testzugang gefährdet M-03 und M-04.',
      achieved:
        'Server vollständig bereitgestellt\nNetzwerkkonzept abgestimmt\nFachkonzept-Review abgeschlossen',
      planned: 'Testzugang eskalieren\nTestfälle schreiben\nRollout-Strategie entscheiden',
      other: '',
      comment_gesamt: 'Gelb wegen ERP-Testzugang.',
      comment_termine: 'M-03 überfällig, M-04 verschiebt sich.',
      comm_report_id: BR.status,
    });
    reports.create(db, project(), sbData, d(-8));

    headsup.create(
      db,
      pid,
      form(headsup.headsUpSchema, {
        text: 'Wartungsfenster Rechenzentrum am Sonntag: Server nicht für Tests nutzen.',
        valid_until: d(10),
      }),
    );
    headsup.create(
      db,
      pid,
      form(headsup.headsUpSchema, {
        text: 'Betriebsrat vor Veröffentlichung von Auswertungen immer vorab informieren.',
        valid_until: '',
      }),
    );
    handover.createHandover(
      db,
      pid,
      form(handover.handoverSchema, {
        period_from: d(20),
        period_to: d(34),
        handed_over_on: d(18),
        deputy: 'Mira Sommer',
        emergency_contact: 'Tobias Krüger (IT-Leitung), Durchwahl 123',
        status_date: d(-1),
        special_notes:
          'Betriebsrat nicht ohne Vorabinformation ansprechen. Hersteller-Eskalation läuft über Krüger.',
        commitments: 'Hersteller sagte mündlich Testzugang bis Monatsende zu.',
        confirmation: '',
      }),
    );
    for (const [system, location, contactName, notes] of [
      [
        'Projektordner',
        'Netzlaufwerk P:\\Projekte\\Auftragsverwaltung',
        'IT-Betrieb',
        'Zugriff über Fachbereichsgruppe',
      ],
      [
        'Testumgebung Server',
        'Passwortmanager, Tresor „Projekt Auftragsverwaltung“',
        'Petra Wendt',
        'Zugang vergibt der Betrieb',
      ],
      [
        'ERP-Testsystem',
        'Noch nicht vorhanden; Ansprechperson beim Hersteller: Support',
        'Mira Sommer',
        'Zugang wird erwartet',
      ],
    ]) {
      handover.createAccess(
        db,
        pid,
        form(handover.accessSchema, { system, location, contact: contactName, notes }),
      );
    }

    // Ampel überschreiben (Beispiel für die Funktion „Override“)
    const { ampeln } = cockpit.ampeln(db, project(), today);
    overrides.setOverride(
      db,
      pid,
      'ressourcen',
      form(overrides.overrideSchema, {
        ampel: 'gelb',
        reason:
          'Die Überlastung der Technischen Leitung ist bekannt; Aufgaben gehen an den Lieferanten, die Vertretung ist eingearbeitet.',
      }),
      ampeln.ressourcen.computed,
    );

    return summary(db, pid, today);
  })();
}

function isoWeekNumber(iso) {
  return require('../src/lib/format').isoWeek(iso).week;
}

// Mengen je Modul (für die Konsolenausgabe und die Tests)
function summary(db, pid, today) {
  const count = (table, where = '') =>
    db.prepare(`SELECT COUNT(*) AS n FROM ${table} WHERE project_id = ? ${where}`).get(pid).n;
  return {
    projectId: pid,
    today,
    stakeholder: count('stakeholders'),
    workPackages: count('work_packages'),
    milestones: count('milestones'),
    tasks: count('tasks'),
    raid: count('raid_items'),
    decisions: count('decisions'),
    changes: count('change_requests'),
    suppliers: count('suppliers'),
    deliveries: count('deliveries'),
    defects: count('defects'),
    interfaces: count('interfaces'),
    questions: count('interface_questions'),
    meetings: count('meetings'),
    diary: count('diary_entries'),
    acceptances: count('acceptances'),
    lessons: count('lessons'),
    glossary: count('glossary'),
    commEvents: count('comm_events'),
    commReports: count('comm_reports'),
    statusReports: count('status_reports'),
    reviews: count('review_runs', 'AND completed_on IS NOT NULL'),
    headsUp: count('heads_up'),
    handover: count('handover'),
    access: count('access_notes'),
    searchIndex: db.prepare('SELECT COUNT(*) AS n FROM search_index WHERE project_id = ?').get(pid)
      .n,
  };
}

// Legt das Demo-Projekt als normales Projekt im Datenordner an (erkennbar an meta.demo = 1).
// Ein vorhandenes Demo-Projekt wird nur mit force ersetzt; andere Projekte bleiben unberührt.
function createDemoProject(manager, { force = false, today = todayIso() } = {}) {
  const existing = manager.findByMeta('demo', '1');
  if (existing) {
    if (!force) {
      throw new Error(
        'Es gibt bereits ein Demo-Projekt. Mit „npm run seed:demo -- --force“ wird es ersetzt.',
      );
    }
    manager.discard(existing);
  }
  const { uid, db } = manager.provision();
  // Im Prüfprotokoll als eigene Herkunft erkennbar, nicht als Änderung des Bearbeiters
  manager.setAuditContext({
    actor: 'Demo-Daten',
    instance: currentUser(manager.registry).instanceId,
    origin: 'npm run seed:demo',
  });
  try {
    const result = seedDemo(db, { today });
    setMeta(db, 'demo', '1');
    manager.register(uid);
    return { ...result, uid };
  } catch (err) {
    // Halbfertiges Projekt nicht liegen lassen
    manager.discard(uid);
    throw err;
  }
}

function main() {
  const force = process.argv.includes('--force');
  const config = load();
  const manager = createManager({ ...config, logger: console });
  try {
    manager.scan();
    const r = createDemoProject(manager, { force });
    const { uid, today, ...counts } = r;
    delete counts.projectId;
    console.log(`Demo-Projekt angelegt (Bezugstag ${today}, Ordner ${manager.projectDir(uid)}).`);
    console.log(
      Object.entries(counts)
        .map(([k, v]) => `${k}: ${v}`)
        .join(', '),
    );
    console.log('Das Projekt erscheint beim nächsten Start unter „Projekte“ (Projektumschalter).');
  } catch (err) {
    console.error(err.message);
    process.exitCode = 1;
  } finally {
    manager.close();
  }
}

if (require.main === module) main();

module.exports = { seedDemo, createDemoProject, summary };
