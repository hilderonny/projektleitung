// Entscheidungslog: Liste mit Ansichten, Detail, Formular
import { store, readyPaths } from '../context.mjs';
import { toast } from '../ui/components.mjs';
import { queryFilters } from '../ui/register.mjs';
import { registerForm } from '../ui/registerform.mjs';
import { toOptions, flags } from '../lib/options.mjs';
import * as D from '../logic/decisions.mjs';
import * as SH from '../logic/stakeholders.mjs';

readyPaths.add('/entscheidungen');

const hintCount = (n) => `${n} ${n === 1 ? 'Hinweis' : 'Hinweise'}`;

const DueBadge = {
  props: { due: Object },
  template: /*html*/ `<ui-badge v-if="due.state === 'ueberfaellig'" tone="danger" icon="alert" :label="due.days + ' Tage überfällig'" /><ui-badge v-else-if="due.state === 'bald'" tone="warn" icon="clock" :label="'in ' + due.days + ' Tagen fällig'" />`,
};

export const DecisionList = {
  components: { DueBadge },
  mixins: [queryFilters(['q', 'faellig', 'archiv'])],
  data: () => ({ statuses: D.STATUSES }),
  computed: {
    view() {
      return D.VIEWS[this.$route.query.ansicht] ? this.$route.query.ansicht : 'offen';
    },
    rows() {
      const q = this.$route.query;
      return D.listItems(store, store.today(), {
        view: this.view,
        q: this.f.q,
        faellig: this.f.faellig === '1',
        archived: this.f.archiv === '1',
        sort: q.sort,
        dir: q.dir,
      });
    },
    counts() {
      return D.viewCounts(store);
    },
    tabs() {
      const c = this.counts;
      const to = (ansicht) => ({ path: '/entscheidungen', query: ansicht ? { ansicht } : {} });
      return [
        { to: to(''), label: `Offen (${c.offen})`, key: 'offen' },
        { to: to('getroffen'), label: `Getroffen (${c.getroffen})`, key: 'getroffen' },
        { to: to('ersetzt'), label: `Verworfen / überholt (${c.ersetzt})`, key: 'ersetzt' },
        { to: to('alle'), label: `Alle (${c.alle})`, key: 'alle' },
      ];
    },
  },
  methods: {
    hintCount,
    setStatus(d, s) {
      D.setStatus(store, d.id, s, store.today());
    },
  },
  template: /*html*/ `
    <ui-page-head kicker="Steuerung" title="Entscheidungslog" sub="Warum haben wir das so gemacht? Hier steht die Antwort, auch wenn die Entscheidung nur mündlich fiel.">
      <router-link class="btn btn-primary" to="/entscheidungen/neu"><ui-icon name="plus" />Neue Entscheidung</router-link>
    </ui-page-head>
    <ui-tabs :items="tabs" :active="view" />
    <module-help topic="entscheidungen" />
    <div class="card">
      <div class="filters">
        <div class="field"><label for="f-q">Suche</label><input id="f-q" type="search" v-model="f.q" placeholder="ID, Frage, Entscheidung …"></div>
        <div class="field"><label for="f-faellig">Frist</label>
          <select id="f-faellig" v-model="f.faellig"><option value="">alle</option><option value="1">fällig (7 Tage) oder überfällig</option></select></div>
        <div class="field"><label for="f-archiv">Anzeige</label>
          <select id="f-archiv" v-model="f.archiv"><option value="">aktive</option><option value="1">Archiv</option></select></div>
        <button v-if="filtered" class="btn btn-quiet" type="button" @click="resetFilters">Zurücksetzen</button>
      </div>
      <div v-if="rows.length" class="table-wrap"><table class="table compact">
        <thead><tr><sort-th label="ID" k="code" def="due" /><sort-th label="Frage / Entscheidung" k="title" def="due" /><sort-th label="Entscheider" k="decider" def="due" /><sort-th label="Bis wann" k="due" def="due" /><sort-th label="Entschieden" k="decided" def="due" /><sort-th label="Status" k="status" def="due" /></tr></thead>
        <tbody>
          <tr v-for="d in rows" :key="d.id" :class="{ 'row-archived': d.archived_at }">
            <td class="code">{{ d.code }}</td>
            <td class="col-title"><router-link :to="'/entscheidungen/' + d.id"><strong>{{ d.title }}</strong></router-link>
              <div v-if="d.decision" class="small muted">→ {{ d.decision.length > 110 ? d.decision.slice(0, 107) + '…' : d.decision }}</div>
              <div v-if="d.supersededBy" class="small muted">überholt durch <router-link :to="'/entscheidungen/' + d.supersededBy.id">{{ d.supersededBy.code }}</router-link></div>
              <div v-if="d.hints.length" class="small muted" :title="d.hints.join(' ')"><ui-icon name="alert" /> {{ hintCount(d.hints.length) }}</div></td>
            <td>{{ d.decider || '–' }}</td>
            <td class="nowrap">{{ $date(d.due_date) || '–' }}<div><due-badge :due="d.due" /></div></td>
            <td class="nowrap">{{ $date(d.decided_on) || '–' }}</td>
            <td><ui-status v-if="d.archived_at" :value="d.status" /><ui-status-select v-else :value="d.status" :options="statuses" :label="'Status von ' + d.code" @change="setStatus(d, $event)" /></td>
          </tr>
        </tbody>
      </table></div>
      <p v-else-if="f.archiv" class="muted">Keine archivierten Entscheidungen.</p>
      <ui-empty v-else-if="counts.alle === 0" icon="scale" title="Noch keine Entscheidungen">
        <p>Halten Sie fest, was entschieden wurde oder noch entschieden werden muss, zum Beispiel „Authentifizierung über zentrales SSO statt eigener Benutzerverwaltung“ mit Begründung, verworfenen Alternativen und Entscheider.</p>
        <p><router-link class="btn btn-primary" to="/entscheidungen/neu">Erste Entscheidung anlegen</router-link></p>
      </ui-empty>
      <p v-else class="muted">Keine Entscheidungen für diese Auswahl.</p>
    </div>`,
};

export const DecisionShow = {
  components: { DueBadge },
  data: () => ({ statuses: D.STATUSES }),
  computed: {
    item() {
      return D.getDetail(store, Number(this.$route.params.id), store.today());
    },
    replaced() {
      return store.where('decisions', (d) => d.superseded_by_id === this.item.id);
    },
  },
  methods: {
    setStatus(s) {
      D.setStatus(store, this.item.id, s, store.today());
    },
    archive() {
      D.register.setArchived(store, this.item.id, true);
      toast('Entscheidung archiviert.');
      this.$router.push('/entscheidungen');
    },
    restore() {
      D.register.setArchived(store, this.item.id, false);
      toast('Entscheidung wiederhergestellt.');
    },
  },
  template: /*html*/ `
    <not-found v-if="!item" />
    <template v-else>
    <ui-page-head :title="item.title" :code="item.code">
      <template #crumbs><router-link to="/entscheidungen">Entscheidungen</router-link> › {{ item.code }}</template>
      <template #title><ui-badge v-if="item.archived_at" tone="muted" icon="archive" label="archiviert" /></template>
      <detail-actions :archived="Boolean(item.archived_at)" :edit-to="'/entscheidungen/' + item.id + '/bearbeiten'" :archive-text="'Entscheidung „' + item.code + '“ archivieren? Sie lässt sich jederzeit wiederherstellen.'" @archive="archive" @restore="restore">
        <router-link class="btn" :to="'/aufgaben/neu?von=decision:' + item.id"><ui-icon name="plus" />Aufgabe dazu anlegen</router-link>
      </detail-actions>
    </ui-page-head>
    <hints-card v-if="!item.archived_at" :hints="item.hints" :edit-to="'/entscheidungen/' + item.id + '/bearbeiten'" />
    <div class="grid grid-2">
      <div class="card">
        <h2>Stand</h2>
        <dl class="kv">
          <dt>Status</dt><dd><ui-status v-if="item.archived_at" :value="item.status" /><ui-status-select v-else :value="item.status" :options="statuses" @change="setStatus" /></dd>
          <dt>Entscheider</dt><dd>{{ item.decider || '–' }}</dd>
          <dt>Entscheiden bis</dt><dd>{{ $date(item.due_date) || '–' }} <due-badge :due="item.due" /></dd>
          <template v-if="item.consequence_if_late"><dt>Folge bei Verzug</dt><dd>{{ item.consequence_if_late }}</dd></template>
          <dt>Entschieden am</dt><dd>{{ $date(item.decided_on) || '–' }}</dd>
          <template v-if="item.participants"><dt>Beteiligte</dt><dd>{{ item.participants }}</dd></template>
          <template v-if="item.source"><dt>Quelle</dt><dd><ref-text tag="span" :text="item.source" /></dd></template>
          <template v-if="item.impact"><dt>Auswirkungen</dt><dd><ref-text tag="span" :text="item.impact" /></dd></template>
          <template v-if="item.supersededBy"><dt>Überholt durch</dt><dd><router-link :to="'/entscheidungen/' + item.supersededBy.id">{{ item.supersededBy.code }}</router-link><template v-if="item.supersede_reason">: {{ item.supersede_reason }}</template></dd></template>
          <template v-if="replaced.length"><dt>Ersetzt</dt><dd><template v-for="(r, i) in replaced" :key="r.id"><router-link :to="'/entscheidungen/' + r.id">{{ r.code }}</router-link><template v-if="i < replaced.length - 1">, </template></template></dd></template>
        </dl>
      </div>
      <div class="card">
        <h2>Entscheidung</h2>
        <ref-text v-if="item.decision" :text="item.decision" />
        <p v-else class="muted">Noch nicht entschieden.</p>
        <template v-if="item.rationale"><h3 class="card-sub">Begründung</h3><ref-text :text="item.rationale" /></template>
        <template v-if="item.rejected"><h3 class="card-sub">Verworfene Alternativen</h3><ref-text :text="item.rejected" /></template>
      </div>
    </div>
    <div v-if="item.context || item.options || item.recommendation" class="card">
      <h2>Ausgangslage und Optionen</h2>
      <template v-if="item.context"><h3 class="card-sub">Ausgangslage</h3><ref-text :text="item.context" /></template>
      <template v-if="item.options"><h3 class="card-sub">Optionen</h3><ref-text :text="item.options" /></template>
      <template v-if="item.recommendation"><h3 class="card-sub">Empfehlung</h3><ref-text :text="item.recommendation" /></template>
    </div>
    <refs-panel type="decision" :id="item.id" :readonly="Boolean(item.archived_at)" />
    <history-panel type="decision" :id="item.id" />
    </template>`,
};

export const DecisionForm = registerForm({
  base: '/entscheidungen',
  crumb: 'Entscheidungen',
  label: 'Entscheidung',
  newTitle: 'Neue Entscheidung',
  form: 'entscheidungen/form',
  help: 'entscheidungen',
  gap: 'entscheidungen',
  register: D.register,
  fields: D.FIELDS,
  schema: D.schema,
  // Markiert die empfohlenen Felder des Status, mit dem das Formular arbeitet
  rec: (values) => flags(D.RECOMMENDED[values.status] || {}),
  defaults: () => ({ status: 'vorgeschlagen' }),
  options: (vm) => ({
    personOptions: SH.options(store),
    statusOptions: toOptions(D.STATUSES),
    supersedeOptions: [{ value: '', label: '– keine –' }, ...D.options(store, vm.item?.id ?? null)],
  }),
  validate: (data, item) => {
    const e = D.checkSuperseded(store, item?.id ?? null, data.superseded_by_id);
    return e ? { superseded_by_id: e } : null;
  },
  save: (data, item) => {
    if (item) {
      D.update(store, item.id, data, store.today());
      return item.id;
    }
    return D.create(store, data, store.today());
  },
  sourceLabel: 'Die Entscheidung',
  msg: { created: 'Entscheidung angelegt.', saved: 'Entscheidung gespeichert.' },
});

export const routes = [
  { path: '/entscheidungen', component: DecisionList, meta: { title: 'Entscheidungen' } },
  { path: '/entscheidungen/neu', component: DecisionForm, meta: { title: 'Neue Entscheidung' } },
  { path: '/entscheidungen/:id(\\d+)', component: DecisionShow, meta: { title: 'Entscheidung' } },
  {
    path: '/entscheidungen/:id(\\d+)/bearbeiten',
    component: DecisionForm,
    meta: { title: 'Entscheidung bearbeiten' },
  },
];
