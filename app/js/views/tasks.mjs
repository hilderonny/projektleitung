// Aufgaben: Liste mit Sichten, Detail, Formular
import { store, readyPaths } from '../context.mjs';
import { toast } from '../ui/components.mjs';
import { queryFilters } from '../ui/register.mjs';
import { registerForm } from '../ui/registerform.mjs';
import { toOptions, flags } from '../lib/options.mjs';
import * as T from '../logic/tasks.mjs';
import * as SH from '../logic/stakeholders.mjs';

readyPaths.add('/aufgaben');

const hintCount = (n) => `${n} ${n === 1 ? 'Hinweis' : 'Hinweise'}`;

export const TaskList = {
  mixins: [queryFilters(['q', 'status', 'verantwortlich', 'archiv'])],
  data: () => ({ statuses: T.STATUSES }),
  computed: {
    view() {
      const v = this.$route.query.sicht;
      return T.VIEWS.includes(v) ? v : '';
    },
    rows() {
      const q = this.$route.query;
      return T.listItems(store, store.today(), {
        q: this.f.q,
        status: this.f.status,
        responsible: this.f.verantwortlich,
        view: this.view,
        archived: this.f.archiv === '1',
        sort: q.sort,
        dir: q.dir,
      });
    },
    groups() {
      return this.view === 'verantwortlich' ? T.groupByResponsible(this.rows) : null;
    },
    counts() {
      return T.viewCounts(store, store.today());
    },
    people() {
      return SH.options(store, { empty: 'alle' });
    },
    tabs() {
      const c = this.counts;
      const to = (sicht) => ({ path: '/aufgaben', query: sicht ? { sicht } : {} });
      return [
        { to: to(''), label: `Alle (${c.alle})`, key: 'alle' },
        { to: to('heute'), label: `Heute und überfällig (${c.heute})`, key: 'heute' },
        { to: to('14tage'), label: `Nächste 14 Tage (${c['14tage']})`, key: '14tage' },
        { to: to('blockiert'), label: `Blockiert (${c.blockiert})`, key: 'blockiert' },
        { to: to('verantwortlich'), label: 'Nach Verantwortlichem', key: 'verantwortlich' },
      ];
    },
  },
  methods: {
    hintCount,
    setStatus(t, s) {
      T.register.setStatus(store, t.id, s);
    },
  },
  template: /*html*/ `
    <ui-page-head kicker="Steuerung" title="Aufgaben" sub="Alles, was jemand bis wann erledigen soll: ein Verantwortlicher, ein Datum, ein Ergebnis.">
      <router-link class="btn btn-primary" to="/aufgaben/neu"><ui-icon name="plus" />Neue Aufgabe</router-link>
    </ui-page-head>
    <ui-tabs :items="tabs" :active="view || 'alle'" />
    <module-help topic="aufgaben" />
    <div class="card">
      <div class="filters">
        <div class="field"><label for="f-q">Suche</label><input id="f-q" type="search" v-model="f.q" placeholder="ID, Aufgabe, Ergebnis …"></div>
        <div class="field"><label for="f-status">Status</label>
          <select id="f-status" v-model="f.status"><option value="">alle</option><option v-for="s in statuses" :key="s" :value="s">{{ s }}</option></select></div>
        <div class="field"><label for="f-verantwortlich">Verantwortlich</label>
          <select id="f-verantwortlich" v-model="f.verantwortlich"><option v-for="o in people" :key="o.value" :value="o.value">{{ o.label }}</option></select></div>
        <div class="field"><label for="f-archiv">Anzeige</label>
          <select id="f-archiv" v-model="f.archiv"><option value="">aktive</option><option value="1">Archiv</option></select></div>
        <button v-if="filtered" class="btn btn-quiet" type="button" @click="resetFilters">Zurücksetzen</button>
      </div>
      <div v-if="rows.length" class="table-wrap"><table class="table compact">
        <thead><tr><sort-th label="ID" k="code" def="due" /><sort-th label="Aufgabe" k="title" def="due" /><sort-th label="Verantwortlich" k="responsible" def="due" /><sort-th label="Fällig" k="due" def="due" /><sort-th label="Status" k="status" def="due" /></tr></thead>
        <template v-for="g in (groups || [{ name: null, items: rows }])" :key="g.name || 'alle'">
          <tbody>
            <tr v-if="g.name" class="group-row"><th colspan="5" scope="colgroup">{{ g.name }} <span class="small muted">({{ g.items.length }})</span></th></tr>
            <tr v-for="t in g.items" :key="t.id" :class="{ 'row-archived': t.archived_at }">
              <td class="code">{{ t.code }}</td>
              <td><router-link :to="'/aufgaben/' + t.id"><strong>{{ t.title }}</strong></router-link>
                <div v-if="t.outcome" class="small muted">{{ t.outcome.length > 110 ? t.outcome.slice(0, 107) + '…' : t.outcome }}</div>
                <div v-if="t.hints.length" class="small muted" :title="t.hints.join(' ')"><ui-icon name="alert" /> {{ hintCount(t.hints.length) }}</div></td>
              <td>{{ t.responsible || '–' }}</td>
              <td class="nowrap">{{ $date(t.due_date) || '–' }}<div v-if="t.overdue"><ui-overdue flag /></div></td>
              <td><ui-status v-if="t.archived_at" :value="t.status" /><ui-status-select v-else :value="t.status" :options="statuses" :label="'Status von ' + t.code" @change="setStatus(t, $event)" /></td>
            </tr>
          </tbody>
        </template>
      </table></div>
      <p v-else-if="f.archiv" class="muted">Keine archivierten Aufgaben.</p>
      <ui-empty v-else-if="counts.alle === 0" icon="list-check" title="Noch keine Aufgaben">
        <p>Eine Aufgabe ist ein kleines, überprüfbares Arbeitsergebnis mit einem Verantwortlichen und einem Datum, zum Beispiel „Firewall-Freigaben beantragt (bis 20.11., Netzwerkteam)“.</p>
        <p><router-link class="btn btn-primary" to="/aufgaben/neu">Erste Aufgabe anlegen</router-link></p>
      </ui-empty>
      <p v-else class="muted">Keine Aufgaben für diese Auswahl.</p>
    </div>`,
};

export const TaskShow = {
  data: () => ({ statuses: T.STATUSES }),
  computed: {
    t() {
      return T.get(store, Number(this.$route.params.id), store.today());
    },
  },
  methods: {
    setStatus(s) {
      T.register.setStatus(store, this.t.id, s);
    },
    archive() {
      T.register.setArchived(store, this.t.id, true);
      toast('Aufgabe archiviert.');
      this.$router.push('/aufgaben');
    },
    restore() {
      T.register.setArchived(store, this.t.id, false);
      toast('Aufgabe wiederhergestellt.');
    },
  },
  template: /*html*/ `
    <not-found v-if="!t" />
    <template v-else>
    <ui-page-head :title="t.title" :code="t.code">
      <template #crumbs><router-link to="/aufgaben">Aufgaben</router-link> › {{ t.code }}</template>
      <template #title><ui-badge v-if="t.archived_at" tone="muted" icon="archive" label="archiviert" /></template>
      <detail-actions :archived="Boolean(t.archived_at)" :edit-to="'/aufgaben/' + t.id + '/bearbeiten'" :archive-text="'Aufgabe „' + t.code + ' ' + t.title + '“ archivieren? Sie lässt sich jederzeit wiederherstellen.'" @archive="archive" @restore="restore" />
    </ui-page-head>
    <hints-card v-if="!t.archived_at" :hints="t.hints" :edit-to="'/aufgaben/' + t.id + '/bearbeiten'" />
    <div class="grid grid-2">
      <div class="card">
        <h2>Stand</h2>
        <dl class="kv">
          <dt>Status</dt><dd><ui-status v-if="t.archived_at" :value="t.status" /><ui-status-select v-else :value="t.status" :options="statuses" @change="setStatus" /></dd>
          <dt>Verantwortlich</dt><dd>{{ t.responsible || '–' }}</dd>
          <dt>Fällig am</dt><dd>{{ $date(t.due_date) || '–' }} <ui-overdue :flag="t.overdue" /></dd>
        </dl>
      </div>
      <div class="card">
        <h2>Erwartetes Ergebnis</h2>
        <ref-text v-if="t.outcome" :text="t.outcome" />
        <p v-else class="muted">Noch nicht beschrieben. Woran erkennt man, dass die Aufgabe erledigt ist?</p>
        <template v-if="t.notes"><h3 class="card-sub">Notizen</h3><ref-text :text="t.notes" /></template>
      </div>
    </div>
    <refs-panel type="task" :id="t.id" :readonly="Boolean(t.archived_at)" />
    <history-panel type="task" :id="t.id" />
    </template>`,
};

export const TaskForm = registerForm({
  base: '/aufgaben',
  crumb: 'Aufgaben',
  label: 'Aufgabe',
  newTitle: 'Neue Aufgabe',
  sub: 'Ein Verantwortlicher, ein Datum, ein Ergebnis.',
  form: 'aufgaben/form',
  help: 'aufgaben',
  gap: 'aufgaben',
  register: T.register,
  fields: T.FIELDS,
  schema: T.schema,
  rec: flags(T.RECOMMENDED),
  defaults: () => ({ status: 'offen' }),
  options: () => ({ personOptions: SH.options(store), statusOptions: toOptions(T.STATUSES) }),
  sourceLabel: 'Die Aufgabe',
  msg: { created: 'Aufgabe angelegt.', saved: 'Aufgabe gespeichert.' },
});

export const routes = [
  { path: '/aufgaben', component: TaskList, meta: { title: 'Aufgaben' } },
  { path: '/aufgaben/neu', component: TaskForm, meta: { title: 'Neue Aufgabe' } },
  { path: '/aufgaben/:id(\\d+)', component: TaskShow, meta: { title: 'Aufgabe' } },
  {
    path: '/aufgaben/:id(\\d+)/bearbeiten',
    component: TaskForm,
    meta: { title: 'Aufgabe bearbeiten' },
  },
];
