// Navigation: nur fertige Module (ready) werden angezeigt. Beim Bau eines Moduls ready auf true setzen.
const groups = [
  {
    title: 'Überblick',
    items: [
      { label: 'Startseite', href: '/', icon: 'home', ready: true, exact: true },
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
    ],
  },
  { title: 'Verlauf', items: [] },
];

// "+ Neu"-Menü
const quickCreate = [
  { label: 'Aufgabe', href: '/aufgaben/neu' },
  { label: 'Risiko', href: '/raid/neu?typ=risk' },
  { label: 'Issue', href: '/raid/neu?typ=issue' },
  { label: 'Entscheidung', href: '/entscheidungen/neu' },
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
          active: i.exact ? path === i.href : path === i.href || path.startsWith(i.href + '/'),
        })),
    }))
    .filter((g) => g.items.length);
}

module.exports = { buildNav, quickCreate };
