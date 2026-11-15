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
    items: [{ label: 'Projektauftrag', href: '/projekt', icon: 'file', ready: true }],
  },
  { title: 'Steuerung', items: [] },
  { title: 'Verlauf', items: [] },
];

// "+ Neu"-Menü
const quickCreate = [{ label: 'Projekt', href: '/projekte/neu' }];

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
