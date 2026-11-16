// Zentrale Textquelle der Hilfe-Seite: Zweck der Module in einem Satz (Einsteiger-Deutsch).
// Die ausführlichen Erklärungen stehen im Benutzerhandbuch (docs/benutzerhandbuch.md); die
// einklappbaren Hilfetexte der einzelnen Seiten liegen bei den Seiten selbst.
const MODULE_PURPOSE = {
  '/': 'Der Blick auf einen Tag: Ampeln, Fristen, Heads-up und Hinweise.',
  '/zeitleiste':
    'Alle Meilensteine, Abnahmen, Entscheidungen und Berichte in zeitlicher Reihenfolge.',
  '/luecken': 'Sammelt alles, was fehlt oder veraltet ist, mit Link zur Stelle.',
  '/review': 'Die Checkliste für den Wochenrhythmus (ca. 30 Minuten).',
  '/einarbeitung': 'Alles, was eine Vertretung wissen muss, auf einer Seite.',
  '/heads-up': 'Kurze Notizen („Vorsicht bei …“) mit Ablaufdatum.',
  '/projekt': 'Ziel, Umfang, Budget, Termine und Toleranzen des Projekts.',
  '/stakeholder': 'Wer hat Einfluss und Interesse, und wie halten wir Kontakt?',
  '/arbeitspakete': 'Der Projektstrukturplan: Wer macht was bis wann?',
  '/raci':
    'Wer ist verantwortlich (A), wer führt aus (R), wer wird gefragt (C) oder informiert (I)?',
  '/meilensteine': 'Wichtige Termine mit Plan, Prognose und Abnahmekriterien.',
  '/aufgaben': 'Einzelne To-dos mit Verantwortlichem und Datum.',
  '/raid': 'Risiken, Annahmen, Issues (eingetretene Probleme) und Abhängigkeiten.',
  '/entscheidungen': 'Wer hat was warum entschieden?',
  '/aenderungen': 'Änderungsanträge mit Auswirkung auf Zeit, Aufwand und Kosten.',
  '/lieferanten': 'Externe Firmen, ihre Lieferungen und Mängel.',
  '/schnittstellen': 'Übergabepunkte zwischen Systemen und offene Fragen dazu.',
  '/besprechungen': 'Protokolle; Aufgaben und Entscheidungen daraus entstehen in einem Schritt.',
  '/tagebuch': 'Das Projektgedächtnis: Einträge werden nur ergänzt, nie umgeschrieben.',
  '/statusberichte': 'Eingefrorene Berichte für Auftraggeber, Korrektur als neue Version.',
  '/abnahmen': 'Förmliche Abnahme eines Meilensteins mit Kriterien und Mängeln.',
  '/lessons': 'Was wir gelernt haben, damit sich Fehler nicht wiederholen.',
  '/kommunikation/termine':
    'Wer bekommt wann welche Information, und welche Termine gibt es regelmäßig?',
  '/glossar': 'Abkürzungen und Fachbegriffe, damit alle dasselbe meinen.',
};

// Begriffe, die in der Anwendung vorkommen und Einsteiger stolpern lassen
const CONCEPTS = [
  [
    'Ampel',
    'Im Plan, Gefahr oder Plan verfehlt. Wird aus deinen Daten berechnet und lässt sich mit Begründung überschreiben.',
  ],
  [
    'Toleranz',
    'Erlaubte Abweichung bei Termin (Tage) und Budget (%), bevor der Auftraggeber entscheiden muss.',
  ],
  ['Meilenstein', 'Ein wichtiger Termin, an dem ein Ergebnis fertig und abgenommen sein soll.'],
  ['Arbeitspaket', 'Ein abgegrenzter Teil der Arbeit mit Verantwortlichem, Aufwand und Ende.'],
  [
    'RACI',
    'Verteilung der Rollen: Responsible (macht es), Accountable (verantwortet es, genau eine Person), Consulted (wird gefragt), Informed (wird informiert).',
  ],
  [
    'RAID',
    'Risks, Assumptions, Issues, Dependencies: Risiken, Annahmen, eingetretene Probleme und Abhängigkeiten.',
  ],
  ['Issue', 'Ein Risiko, das eingetreten ist, oder ein Problem, das schon da ist.'],
  [
    'Änderungsantrag (CR)',
    'Wunsch nach einer Änderung des vereinbarten Umfangs. Wird bewertet und vom Zuständigen entschieden.',
  ],
  ['Abnahme', 'Förmliche Bestätigung, dass ein Ergebnis die vereinbarten Kriterien erfüllt.'],
  [
    'Archiv',
    'Einträge werden nicht gelöscht, sondern ins Archiv gelegt und lassen sich zurückholen.',
  ],
];

module.exports = { MODULE_PURPOSE, CONCEPTS };
