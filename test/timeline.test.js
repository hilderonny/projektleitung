const test = require('node:test');
const assert = require('node:assert/strict');
const { createClient } = require('./helpers');
const timeline = require('../src/services/timeline');

const TODAY = '2026-06-15';
const ev = (type, date, over = {}) => ({
  type,
  typeLabel: type,
  icon: 'flag',
  date,
  code: '',
  title: `${type} ${date}`,
  status: '',
  ampel: null,
  detail: '',
  url: '/x',
  ...over,
});

const events = [
  ev('meilenstein', '2026-07-01', { code: 'M-02' }),
  ev('abnahme', '2026-05-20', { code: 'AB-001' }),
  ev('meilenstein', '2026-05-20', { code: 'M-01' }),
  ev('entscheidung', '2026-06-15', { code: 'E-001' }),
  ev('besprechung', '2026-06-10', { code: 'BP-001' }),
  ev('bericht', '2026-06-12', { code: 'SB-001' }),
];

test('compose: chronologisch, bei gleichem Datum nach Art und ID', () => {
  const r = timeline.compose(events, { today: TODAY });
  const items = r.groups.flatMap((g) => g.items).filter((i) => !i.isToday);
  assert.deepEqual(
    items.map((i) => i.code),
    ['M-01', 'AB-001', 'SB-001', 'E-001', 'M-02'],
  );
});

test('compose: Besprechungen sind standardmäßig aus, per Filter an', () => {
  const def = timeline.compose(events, { today: TODAY });
  assert.ok(!def.groups.flatMap((g) => g.items).some((i) => i.type === 'besprechung'));
  assert.equal(def.counts.besprechung, 1);
  const on = timeline.compose(events, { today: TODAY, types: ['besprechung'] });
  assert.deepEqual(
    on.groups
      .flatMap((g) => g.items)
      .filter((i) => !i.isToday)
      .map((i) => i.code),
    ['BP-001'],
  );
});

test('compose: Heute-Marke steht vor dem ersten Ereignis ab heute', () => {
  const r = timeline.compose(events, { today: TODAY });
  const flat = r.groups.flatMap((g) => g.items);
  const idx = flat.findIndex((i) => i.isToday);
  assert.equal(flat[idx - 1].code, 'SB-001');
  assert.equal(flat[idx + 1].code, 'E-001');
  assert.equal(flat[idx].date, TODAY);
  assert.equal(flat.filter((i) => i.isToday).length, 1);
  // andere Gruppe: alles in der Vergangenheit, Marke am Ende
  const past = timeline.compose([ev('bericht', '2026-01-02')], { today: TODAY });
  const last = past.groups[past.groups.length - 1].items.at(-1);
  assert.equal(last.isToday, true);
});

test('compose: Zeitraum filtert, Marke nur im Zeitraum, Gruppen nach Monat', () => {
  const r = timeline.compose(events, { today: TODAY, from: '2026-07-01', to: '2026-07-31' });
  assert.equal(r.total, 1);
  assert.deepEqual(
    r.groups.map((g) => g.key),
    ['2026-07'],
  );
  assert.ok(!r.groups[0].items.some((i) => i.isToday));
  const all = timeline.compose(events, { today: TODAY });
  assert.deepEqual(
    all.groups.map((g) => g.label),
    ['Mai 2026', 'Juni 2026', 'Juli 2026'],
  );
  assert.equal(all.groups[1].current, true);
});

test('compose: ungültige Filterwerte werden ignoriert', () => {
  const r = timeline.compose(events, {
    today: TODAY,
    types: ['nix', '<script>'],
    from: 'x',
    to: '31.12.',
  });
  assert.deepEqual(r.filter.types, timeline.DEFAULT_TYPES);
  assert.equal(r.filter.from, '');
  assert.equal(r.filter.to, '');
});

test('milestoneGrid: Plan, Prognose bei Abweichung, Ist; Monatsspalten', () => {
  const rows = [
    {
      id: 1,
      code: 'M-01',
      title: 'A',
      status: 'abgenommen',
      ampel: 'gruen',
      plan: '2026-05-10',
      forecast: '2026-05-10',
      actual: '2026-06-02',
    },
    {
      id: 2,
      code: 'M-02',
      title: 'B',
      status: 'offen',
      ampel: 'gelb',
      plan: '2026-07-01',
      forecast: '2026-08-05',
      actual: null,
    },
    {
      id: 3,
      code: 'M-03',
      title: 'ohne',
      status: 'offen',
      ampel: null,
      plan: null,
      forecast: null,
      actual: null,
    },
  ];
  const g = timeline.milestoneGrid(rows, { today: TODAY });
  assert.deepEqual(
    g.months.map((m) => m.key),
    ['2026-05', '2026-06', '2026-07', '2026-08'],
  );
  assert.equal(g.months.find((m) => m.isToday).key, '2026-06');
  assert.equal(g.rows.length, 2);
  assert.deepEqual(
    g.rows[0].cells.map((c) => c.map((x) => x.label)),
    [['Plan'], ['Ist'], [], []],
  );
  assert.deepEqual(
    g.rows[1].cells.map((c) => c.map((x) => x.label)),
    [[], [], ['Plan'], ['Prognose']],
  );
});

test('Route /zeitleiste: leerer Zustand, dann Inhalte, Filter in der URL', async () => {
  const c = await createClient();
  await c.post('/projekte', { name: 'Demo' });
  const empty = await c.get('/zeitleiste');
  assert.equal(empty.status, 200);
  assert.match(empty.text, /Noch nichts auf der Zeitleiste/);

  await c.post('/meilensteine/neu', { title: 'Go-live', plan_date: '2099-03-01' });
  await c.post('/entscheidungen/neu', {
    title: 'Hosting wählen',
    status: 'vorgeschlagen',
    due_date: '2099-02-01',
  });
  const res = await c.get('/zeitleiste');
  assert.equal(res.status, 200);
  assert.match(res.text, /Go-live/);
  assert.match(res.text, /Hosting wählen/);
  assert.match(res.text, /Heute/);
  assert.match(res.text, /März 2099/);

  const only = await c.get('/zeitleiste?typ=entscheidung');
  assert.match(only.text, /Hosting wählen/);
  assert.ok(!only.text.split('id="tl-list-h"')[1].includes('Go-live'));

  const range = await c.get('/zeitleiste?von=2099-03-01&bis=2099-03-31');
  assert.match(range.text, /Go-live/);
  assert.ok(!range.text.includes('Hosting wählen'));

  for (const q of ['typ=x', 'von=kaputt', 'typ[]=a', 'bis=%3Cscript%3E']) {
    assert.equal((await c.get(`/zeitleiste?${q}`)).status, 200, q);
  }
});
