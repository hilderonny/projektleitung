// Navigation: nur fertige Module (ready) werden angezeigt. Beim Bau eines Moduls ready auf true setzen.
const groups = [
  {
    title: 'Überblick',
    items: [
      { label: 'Startseite', href: '/', icon: 'home', ready: true, exact: true },
      { label: 'Zeitleiste', href: '/zeitleiste', icon: 'calendar', ready: true },
      { label: 'Lücken & Hinweise', href: '/luecken', icon: 'alert', ready: true },
      { label: 'Wochenreview', href: '/review', icon: 'clipboard', ready: true },
      { label: 'Einarbeitung', href: '/einarbeitung', icon: 'key', ready: true },
      { label: 'Heads-up', href: '/heads-up', icon: 'bell', ready: true },
      { label: 'Hilfe', href: '/hilfe', icon: 'help', ready: true },
    ],
  },
  {
    title: 'Planung',
    items: [
      { label: 'Projektauftrag', href: '/projekt', icon: 'file', ready: true },
      { label: 'Stakeholder', href: '/stakeholder', icon: 'users', ready: true },
      { label: 'Arbeitspakete', href: '/arbeitspakete', icon: 'tree', ready: true },
      { label: 'RACI-Matrix', href: '/raci', icon: 'grid', ready: true },
      { label: 'Meilensteine', href: '/meilensteine', icon: 'flag', ready: true },
    ],
  },
  {
    title: 'Steuerung',
    items: [
      { label: 'Aufgaben', href: '/aufgaben', icon: 'list-check', ready: true },
      { label: 'RAID-Log', href: '/raid', icon: 'shield', ready: true },
      { label: 'Entscheidungen', href: '/entscheidungen', icon: 'scale', ready: true },
      { label: 'Änderungen', href: '/aenderungen', icon: 'repeat', ready: true },
      {
        label: 'Lieferanten',
        href: '/lieferanten',
        icon: 'truck',
        ready: true,
        also: ['/lieferungen', '/maengel'],
      },
      {
        label: 'Schnittstellen',
        href: '/schnittstellen',
        icon: 'plug',
        ready: true,
        also: ['/fragen'],
      },
    ],
  },
  {
    title: 'Verlauf',
    items: [
      { label: 'Besprechungen', href: '/besprechungen', icon: 'message', ready: true },
      { label: 'Projekttagebuch', href: '/tagebuch', icon: 'book', ready: true },
      { label: 'Statusberichte', href: '/statusberichte', icon: 'file', ready: true },
      { label: 'Abnahmen', href: '/abnahmen', icon: 'stamp', ready: true },
      { label: 'Lessons Learned', href: '/lessons', icon: 'bulb', ready: true },
      {
        label: 'Kommunikationsplan',
        href: '/kommunikation/termine',
        icon: 'megaphone',
        ready: true,
        also: ['/kommunikation'],
      },
      { label: 'Glossar', href: '/glossar', icon: 'glossary', ready: true },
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

function buildNav(path) {
  return groups
    .map((g) => ({
      title: g.title,
      items: g.items
        .filter((i) => i.ready)
        .map((i) => ({
          ...i,
          active: [i.href, ...(i.also || [])].some((h) =>
            i.exact ? path === h : path === h || path.startsWith(h + '/'),
          ),
        })),
    }))
    .filter((g) => g.items.length);
}

module.exports = { buildNav, quickCreate };
