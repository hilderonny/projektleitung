// Navigation: nur fertige Module (ready) werden angezeigt. Beim Bau eines Moduls ready auf true setzen.
// href = Pfad im Hash-Router.
const groups = [
  {
    title: 'Überblick',
    items: [
      { label: 'Startseite', href: '/', icon: 'home', ready: false, exact: true },
      { label: 'Zeitleiste', href: '/zeitleiste', icon: 'calendar', ready: false },
      { label: 'Lücken & Hinweise', href: '/luecken', icon: 'alert', ready: false },
      { label: 'Wochenreview', href: '/review', icon: 'clipboard', ready: false },
      { label: 'Einarbeitung', href: '/einarbeitung', icon: 'key', ready: false },
      { label: 'Heads-up', href: '/heads-up', icon: 'bell', ready: false },
      { label: 'Hilfe', href: '/hilfe', icon: 'help', ready: false },
    ],
  },
  {
    title: 'Planung',
    items: [
      { label: 'Projektauftrag', href: '/projekt', icon: 'file', ready: false },
      { label: 'Stakeholder', href: '/stakeholder', icon: 'users', ready: false },
      { label: 'Arbeitspakete', href: '/arbeitspakete', icon: 'tree', ready: false },
      { label: 'RACI-Matrix', href: '/raci', icon: 'grid', ready: false },
      { label: 'Meilensteine', href: '/meilensteine', icon: 'flag', ready: false },
    ],
  },
  {
    title: 'Steuerung',
    items: [
      { label: 'Aufgaben', href: '/aufgaben', icon: 'list-check', ready: false },
      { label: 'RAID-Log', href: '/raid', icon: 'shield', ready: false },
      { label: 'Entscheidungen', href: '/entscheidungen', icon: 'scale', ready: false },
      { label: 'Änderungen', href: '/aenderungen', icon: 'repeat', ready: false },
      {
        label: 'Lieferanten',
        href: '/lieferanten',
        icon: 'truck',
        ready: false,
        also: ['/lieferungen', '/maengel'],
      },
      {
        label: 'Schnittstellen',
        href: '/schnittstellen',
        icon: 'plug',
        ready: false,
        also: ['/fragen'],
      },
    ],
  },
  {
    title: 'Verlauf',
    items: [
      { label: 'Besprechungen', href: '/besprechungen', icon: 'message', ready: false },
      { label: 'Projekttagebuch', href: '/tagebuch', icon: 'book', ready: false },
      { label: 'Statusberichte', href: '/statusberichte', icon: 'file', ready: false },
      { label: 'Abnahmen', href: '/abnahmen', icon: 'stamp', ready: false },
      { label: 'Lessons Learned', href: '/lessons', icon: 'bulb', ready: false },
      {
        label: 'Kommunikationsplan',
        href: '/kommunikation/termine',
        icon: 'megaphone',
        ready: false,
        also: ['/kommunikation'],
      },
      { label: 'Glossar', href: '/glossar', icon: 'glossary', ready: false },
    ],
  },
];

// "+ Neu"-Menü
const quickCreate = [
  { label: 'Aufgabe', href: '/aufgaben/neu' },
  { label: 'Besprechungsprotokoll', href: '/besprechungen/neu' },
  { label: 'Tagebucheintrag', href: '/tagebuch/neu' },
  { label: 'Statusbericht', href: '/statusberichte/neu' },
  { label: 'Heads-up-Notiz', href: '/heads-up' },
  { label: 'Abnahme', href: '/abnahmen/neu' },
  { label: 'Lessons Learned', href: '/lessons/neu' },
  { label: 'Retro', href: '/lessons/neu?art=retro' },
  { label: 'Regeltermin', href: '/kommunikation/termine/neu' },
  { label: 'Bericht (Kommunikationsplan)', href: '/kommunikation/berichte/neu' },
  { label: 'Glossarbegriff', href: '/glossar/neu' },
  { label: 'Risiko', href: '/raid/neu?typ=risk' },
  { label: 'Issue', href: '/raid/neu?typ=issue' },
  { label: 'Entscheidung', href: '/entscheidungen/neu' },
  { label: 'Änderungsantrag', href: '/aenderungen/neu' },
  { label: 'Lieferant', href: '/lieferanten/neu' },
  { label: 'Lieferung', href: '/lieferungen/neu' },
  { label: 'Schnittstelle', href: '/schnittstellen/neu' },
  { label: 'Stakeholder', href: '/stakeholder/neu' },
  { label: 'Arbeitspaket', href: '/arbeitspakete/neu' },
  { label: 'Meilenstein', href: '/meilensteine/neu' },
  { label: 'Projekt', href: '/projekte/neu' },
];

function buildNav(path, readyPaths = new Set()) {
  return groups
    .map((g) => ({
      title: g.title,
      items: g.items
        .filter((i) => i.ready || readyPaths.has(i.href))
        .map((i) => ({
          ...i,
          active: [i.href, ...(i.also || [])].some((h) =>
            i.exact ? path === h : path === h || path.startsWith(h + '/'),
          ),
        })),
    }))
    .filter((g) => g.items.length);
}

export { buildNav, quickCreate };
