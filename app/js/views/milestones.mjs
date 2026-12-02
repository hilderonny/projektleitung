// Meilensteine: Liste, Terminhistorie, Detail, Formular
import { store, readyPaths } from '../context.mjs';
import { toast } from '../ui/components.mjs';
import { parseForm, toFormValues } from '../lib/validate.mjs';
import { queryFilters } from '../ui/register.mjs';
import { AMPEL_OPTIONS, toOptions, flags } from '../lib/options.mjs';
import * as M from '../logic/milestones.mjs';
import * as W from '../logic/workpackages.mjs';
import * as SH from '../logic/stakeholders.mjs';
import { FORMS } from '../forms.mjs';

readyPaths.add('/meilensteine');

const toleranceDays = () => store.get('projects', 1)?.tolerance_days ?? undefined;
const devText = (d) =>
  d === null || d === undefined ? '–' : d > 0 ? `+${d} Tage` : d < 0 ? `${d} Tage` : '0';

const Tabs = {
  props: { active: String },
  template: /*html*/ `<ui-tabs :active="active" :items="[
    { to: '/meilensteine', label: 'Liste', key: 'liste' },
    { to: '/meilensteine/historie', label: 'Terminhistorie', key: 'historie' },
  ]" />`,
};

export const MsList = {
  components: { Tabs },
  mixins: [queryFilters(['status', 'archiv'])],
  data: () => ({ statuses: M.STATUSES, count: M.RECOMMENDED_COUNT }),
  computed: {
    rows() {
      const q = this.$route.query;
      return M.listWithMeta(store, store.today(), {
        toleranceDays: toleranceDays(),
        status: this.f.status,
        archived: this.f.archiv === '1',
        sort: q.sort,
        dir: q.dir,
      });
    },
    activeCount() {
      return store.active('milestones').length;
    },
  },
  methods: {
    devText,
    setStatus(m, s) {
      M.setStatus(store, m.id, s);
    },
  },
  template: /*html*/ `
    <ui-page-head kicker="Planung" title="Meilensteine" sub="Überprüfbare Zwischenergebnisse mit Plan- und Prognosetermin.">
      <router-link class="btn btn-primary" to="/meilensteine/neu"><ui-icon name="plus" />Neuer Meilenstein</router-link>
    </ui-page-head>
    <tabs active="liste" />
    <module-help topic="meilensteine" />
    <div v-if="activeCount && !f.archiv && (activeCount < count.min || activeCount > count.max)" class="callout" role="note"><ui-icon name="info" /> Sie haben {{ activeCount }} Meilensteine. Als Zielgröße empfiehlt das Handbuch {{ count.min }} bis {{ count.max }}: {{ activeCount < count.min ? 'zu wenige geben kaum Orientierung.' : 'zu viele verwässern den Überblick.' }}</div>
    <div class="card">
      <div class="filters">
        <div class="field"><label for="f-status">Status</label>
          <select id="f-status" v-model="f.status"><option value="">alle</option><option v-for="s in statuses" :key="s" :value="s">{{ s }}</option></select></div>
        <div class="field"><label for="f-archiv">Anzeige</label>
          <select id="f-archiv" v-model="f.archiv"><option value="">aktive</option><option value="1">Archiv</option></select></div>
        <button v-if="filtered" class="btn btn-quiet" type="button" @click="resetFilters">Zurücksetzen</button>
      </div>
      <div v-if="rows.length" class="table-wrap"><table class="table compact">
        <thead><tr>
          <sort-th label="ID" k="code" def="plan" /><sort-th label="Meilenstein" k="title" def="plan" /><sort-th label="Plan" k="plan" def="plan" /><th>Prognose</th>
          <sort-th label="Abweichung" k="deviation" def="plan" /><sort-th label="Ampel" k="ampel" def="plan" /><th>Verantwortlich</th><th>Abnahme durch</th><th>Status</th>
        </tr></thead>
        <tbody>
          <tr v-for="m in rows" :key="m.id" :class="{ 'row-archived': m.archived_at }">
            <td class="code">{{ m.code }}</td>
            <td><router-link :to="'/meilensteine/' + m.id"><strong>{{ m.title }}</strong></router-link><div v-if="m.wp_count" class="small muted">{{ m.wp_count }} {{ m.wp_count === 1 ? 'Arbeitspaket' : 'Arbeitspakete' }} verknüpft</div></td>
            <td class="nowrap">{{ $date(m.plan_date) || '–' }}<div v-if="m.overdue"><ui-overdue flag /></div></td>
            <td class="nowrap">{{ $date(m.forecast_date) || '–' }}</td>
            <td class="num nowrap">{{ devText(m.deviation) }}</td>
            <td :title="m.ampel.reason"><ui-ampel :value="m.ampel.value" :manual="m.ampel.manual" /></td>
            <td>{{ m.responsible || '–' }}</td>
            <td>{{ m.acceptance_by || '–' }}</td>
            <td><ui-status v-if="m.archived_at" :value="m.status" /><ui-status-select v-else :value="m.status" :options="statuses" :label="'Status von ' + m.code" @change="setStatus(m, $event)" /></td>
          </tr>
        </tbody>
      </table></div>
      <p v-else-if="f.archiv" class="muted">Keine archivierten Meilensteine.</p>
      <ui-empty v-else-if="activeCount === 0 && !f.status" icon="flag" title="Noch keine Meilensteine">
        <p>Meilensteine sind überprüfbare Zwischenergebnisse, keine Tätigkeiten. Formulieren Sie sie als „X ist abgenommen / freigegeben / bereitgestellt“, zum Beispiel „Architektur und Sicherheitskonzept abgenommen“. Ziel: 5 bis 10 Stück.</p>
        <p><router-link class="btn btn-primary" to="/meilensteine/neu">Ersten Meilenstein anlegen</router-link></p>
      </ui-empty>
      <p v-else class="muted">Keine Meilensteine für diese Auswahl.</p>
    </div>`,
};

export const MsHistory = {
  components: { Tabs },
  computed: {
    history() {
      return M.listHistory(store);
    },
  },
  template: /*html*/ `
    <ui-page-head title="Terminhistorie" sub="Jede Verschiebung eines Meilensteins mit Begründung, neueste zuerst.">
      <template #crumbs><router-link to="/meilensteine">Meilensteine</router-link> › Terminhistorie</template>
    </ui-page-head>
    <tabs active="historie" />
    <ui-help title="Wozu die Terminhistorie?">
      <p>Wenn sich ein Termin verschiebt, vergisst man später schnell, wann und warum. Die App hält deshalb jede Verschiebung von Plan- oder Prognosetermin fest, immer mit Begründung. So können Sie dem Auftraggeber jederzeit erklären, wie sich der Zeitplan entwickelt hat. Eine Übersicht über alle Meilensteine in der Zeit finden Sie in der <router-link to="/zeitleiste">Zeitleiste</router-link>.</p>
    </ui-help>
    <div class="card">
      <div v-if="history.length" class="table-wrap"><table class="table">
        <thead><tr><th>Geändert am</th><th>Meilenstein</th><th>Termin</th><th>Alt</th><th>Neu</th><th>Grund</th><th>Genehmigt durch / CR-ID</th></tr></thead>
        <tbody>
          <tr v-for="h in history" :key="h.id">
            <td class="nowrap">{{ $date(h.changed_on) }}</td>
            <td><router-link :to="'/meilensteine/' + h.milestone_id"><span class="code">{{ h.code }}</span> {{ h.title }}</router-link></td>
            <td>{{ h.date_kind === 'plan' ? 'Plan' : 'Prognose' }}</td>
            <td class="nowrap">{{ $date(h.old_date) }}</td>
            <td class="nowrap">{{ $date(h.new_date) }}</td>
            <td class="prewrap">{{ h.reason }}</td>
            <td>{{ h.approved_by || '–' }}</td>
          </tr>
        </tbody>
      </table></div>
      <ui-empty v-else icon="clock" title="Noch keine Terminverschiebungen"><p>Sobald Sie den Plan- oder Prognosetermin eines Meilensteins ändern, erscheint die Verschiebung hier mit Begründung.</p></ui-empty>
    </div>`,
};

export const MsShow = {
  data: () => ({ statuses: M.STATUSES, wpId: '' }),
  computed: {
    id() {
      return Number(this.$route.params.id);
    },
    row() {
      return M.get(store, this.id);
    },
    m() {
      const opts = { toleranceDays: toleranceDays() };
      const t = store.today();
      return (
        M.listWithMeta(store, t, opts).find((x) => x.id === this.id) ||
        M.listWithMeta(store, t, { ...opts, archived: true }).find((x) => x.id === this.id)
      );
    },
    linked() {
      const meta = new Map(W.listWithMeta(store, store.today()).map((w) => [w.id, w]));
      return M.listLinkedWorkPackages(store, this.id).map(
        (w) => meta.get(w.id) || { ...w, ampel: { value: null } },
      );
    },
    wpOptions() {
      const taken = new Set(this.linked.map((w) => w.id));
      return [{ value: '', label: '– Arbeitspaket wählen –' }, ...W.options(store, taken)];
    },
    acceptances() {
      return store
        .where('acceptances', (a) => a.milestone_id === this.id && !a.archived_at)
        .map((a) => {
          const crit = store.where(
            'acceptance_items',
            (i) => i.acceptance_id === a.id && i.kind === 'criterion' && !i.archived_at,
          );
          return {
            ...a,
            stats: {
              criteria: crit.length,
              met: crit.filter((i) => i.result === 'erfüllt').length,
            },
          };
        });
    },
    retroCount() {
      return store.where(
        'lessons',
        (l) => l.kind === 'retro' && l.milestone_id === this.id && !l.archived_at,
      ).length;
    },
    shifts() {
      return M.listHistory(store, this.id);
    },
  },
  methods: {
    devText,
    setStatus(s) {
      M.setStatus(store, this.id, s);
    },
    link() {
      if (this.wpId && M.linkWorkPackage(store, this.id, Number(this.wpId))) this.wpId = '';
    },
    unlink(w) {
      M.unlinkWorkPackage(store, this.id, w.id);
    },
    archive() {
      M.setArchived(store, this.id, true);
      toast('Meilenstein archiviert.');
      this.$router.push('/meilensteine');
    },
    restore() {
      M.setArchived(store, this.id, false);
      toast('Meilenstein wiederhergestellt.');
    },
  },
  template: /*html*/ `
    <not-found v-if="!row" />
    <template v-else>
    <ui-page-head :title="m.title" :code="m.code">
      <template #crumbs><router-link to="/meilensteine">Meilensteine</router-link> › {{ m.code }}</template>
      <template #title><ui-badge v-if="m.archived_at" tone="muted" icon="archive" label="archiviert" /></template>
      <detail-actions :archived="Boolean(m.archived_at)" :edit-to="'/meilensteine/' + m.id + '/bearbeiten'" :archive-text="'Meilenstein „' + m.code + ' ' + m.title + '“ archivieren? Er lässt sich jederzeit wiederherstellen.'" @archive="archive" @restore="restore" />
    </ui-page-head>
    <hints-card v-if="!m.archived_at" :hints="m.hints" :edit-to="'/meilensteine/' + m.id + '/bearbeiten'" />
    <div class="grid grid-2">
      <div class="card">
        <h2>Termine und Status</h2>
        <dl class="kv">
          <dt>Plantermin</dt><dd>{{ $date(m.plan_date) || '–' }}</dd>
          <dt>Prognose</dt><dd>{{ $date(m.forecast_date) || '–' }} <ui-overdue :flag="m.overdue" /></dd>
          <dt>Abweichung</dt><dd>{{ devText(m.deviation) }}</dd>
          <dt>Ampel</dt><dd><ui-ampel :value="m.ampel.value" :manual="m.ampel.manual" /><div v-if="m.ampel.reason" class="small muted">{{ m.ampel.manual ? 'Begründung: ' : 'Grund: ' }}{{ m.ampel.reason }}</div></dd>
          <dt>Status</dt><dd><ui-status v-if="m.archived_at" :value="m.status" /><ui-status-select v-else :value="m.status" :options="statuses" @change="setStatus" /></dd>
          <dt>Verantwortlich</dt><dd>{{ m.responsible || '–' }}</dd>
          <dt>Abnahme durch</dt><dd>{{ m.acceptance_by || '–' }}</dd>
        </dl>
      </div>
      <div class="card">
        <h2>Abnahmekriterien</h2>
        <ul v-if="$lines(m.acceptance_criteria).length" class="list-plain"><li v-for="(l, i) in $lines(m.acceptance_criteria)" :key="i">{{ l }}</li></ul>
        <p v-else class="muted">Noch keine Kriterien. Woran erkennen Sie, dass dieser Meilenstein erreicht ist?</p>
        <template v-if="m.notes"><h3 class="card-sub">Notizen</h3><ref-text :text="m.notes" /></template>
      </div>
    </div>
    <div class="card" id="voraussetzungen">
      <h2>Voraussetzungen (Arbeitspakete)</h2>
      <div v-if="linked.length" class="table-wrap"><table class="table">
        <thead><tr><th>ID</th><th>Arbeitspaket</th><th>Ende</th><th>Status</th><th>Fortschritt</th><th>Ampel</th><th><span class="visually-hidden">Aktion</span></th></tr></thead>
        <tbody>
          <tr v-for="w in linked" :key="w.id">
            <td class="code">{{ w.code }}</td><td><router-link :to="'/arbeitspakete/' + w.id">{{ w.title }}</router-link></td>
            <td class="nowrap">{{ $date(w.end_date) || '–' }} <ui-badge v-if="m.plan_date && w.end_date && w.end_date > m.plan_date" tone="warn" icon="alert" label="endet nach Plantermin" /></td>
            <td><ui-status :value="w.status" /></td><td class="nowrap"><ui-progress :value="w.progress" /></td><td><ui-ampel :value="w.ampel.value" :manual="w.ampel.manual" /></td>
            <td class="nowrap"><button v-if="!m.archived_at" class="btn btn-quiet btn-sm" type="button" @click="unlink(w)"><ui-icon name="x" /><span class="visually-hidden">Verknüpfung entfernen</span></button></td>
          </tr>
        </tbody>
      </table></div>
      <p v-else class="muted">Noch keine Arbeitspakete verknüpft. Welche Pakete müssen fertig sein, damit dieser Meilenstein erreicht ist?</p>
      <form v-if="!m.archived_at && wpOptions.length > 1" class="inline-add simple" @submit.prevent="link">
        <ui-field name="wp_id" label="Arbeitspaket verknüpfen" type="select" :options="wpOptions" v-model="wpId" cls="" />
        <button class="btn" type="submit"><ui-icon name="link" />Verknüpfen</button>
      </form>
    </div>
    <div class="card" id="abnahme">
      <h2>Abnahme und Retro</h2>
      <ul v-if="acceptances.length" class="list-plain ref-list">
        <li v-for="a in acceptances" :key="a.id"><router-link :to="'/abnahmen/' + a.id"><span class="code">{{ a.code }}</span> Abnahme {{ $date(a.acceptance_date) || 'ohne Datum' }}</router-link> <ui-status :value="a.result" /><span v-if="a.stats.criteria" class="small muted"> {{ a.stats.met }} von {{ a.stats.criteria }} Kriterien erfüllt</span></li>
      </ul>
      <p v-else class="muted">Noch keine Abnahme. Sie prüft die Abnahmekriterien oben und setzt den Meilensteinstatus.</p>
      <template v-if="!m.archived_at">
        <p>
          <router-link class="btn" :class="{ 'btn-primary': !acceptances.length }" :to="'/abnahmen/neu?meilenstein=' + m.id"><ui-icon name="stamp" />Abnahme durchführen</router-link>
          <router-link class="btn" :to="'/lessons/neu?art=retro&meilenstein=' + m.id"><ui-icon name="bulb" />Retro anlegen</router-link>
        </p>
        <p v-if="m.status === 'abgenommen' && !retroCount" class="small muted"><ui-icon name="info" /> Nach einer Abnahme gehören 30 Minuten Retro und Lessons Learned dazu.</p>
      </template>
    </div>
    <div class="card">
      <h2>Terminhistorie</h2>
      <div v-if="shifts.length" class="table-wrap"><table class="table">
        <thead><tr><th>Geändert am</th><th>Termin</th><th>Alt</th><th>Neu</th><th>Grund</th><th>Genehmigt durch / CR-ID</th></tr></thead>
        <tbody><tr v-for="h in shifts" :key="h.id"><td class="nowrap">{{ $date(h.changed_on) }}</td><td>{{ h.date_kind === 'plan' ? 'Plan' : 'Prognose' }}</td><td class="nowrap">{{ $date(h.old_date) }}</td><td class="nowrap">{{ $date(h.new_date) }}</td><td class="prewrap">{{ h.reason }}</td><td>{{ h.approved_by || '–' }}</td></tr></tbody>
      </table></div>
      <p v-else class="muted">Dieser Meilenstein wurde bisher nicht verschoben.</p>
    </div>
    <refs-panel type="milestone" :id="m.id" :readonly="Boolean(m.archived_at)" />
    <history-panel type="milestone" :id="m.id" />
    </template>`,
};

export const MsForm = {
  data() {
    const id = this.$route.params.id ? Number(this.$route.params.id) : null;
    const item = id ? M.get(store, id) : null;
    const values = item
      ? { ...toFormValues(item, M.FIELDS), shift_reason: '', shift_approved_by: '' }
      : { ...toFormValues({}, M.FIELDS), status: 'offen', shift_reason: '', shift_approved_by: '' };
    return {
      id,
      item,
      values,
      errors: {},
      groups: FORMS['meilensteine/form'],
      rec: flags(M.RECOMMENDED),
      options: {
        statusOptions: toOptions(M.STATUSES),
        personOptions: SH.options(store),
        ampelOptions: AMPEL_OPTIONS,
      },
    };
  },
  methods: {
    save() {
      const { data, errors } = parseForm(M.milestoneSchema, this.values);
      const extra = data ? M.validate(data) : null;
      this.errors = { ...errors, ...extra };
      if (errors || extra) return;
      if (this.item) {
        const res = M.update(store, this.id, data, store.today());
        if (!res.ok) {
          this.errors = res.errors || {};
          return;
        }
        toast(
          res.shifts
            ? 'Meilenstein gespeichert, Verschiebung in der Terminhistorie festgehalten.'
            : 'Meilenstein gespeichert.',
        );
        this.$router.push(`/meilensteine/${this.id}`);
      } else {
        const id = M.create(store, data);
        toast('Meilenstein angelegt.');
        this.$router.push(`/meilensteine/${id}`);
      }
    },
  },
  template: /*html*/ `
    <not-found v-if="id && !item" />
    <template v-else>
    <ui-page-head :title="item ? item.code + ' bearbeiten' : 'Neuer Meilenstein'">
      <template #crumbs><router-link to="/meilensteine">Meilensteine</router-link> › <template v-if="item"><router-link :to="'/meilensteine/' + item.id">{{ item.code }}</router-link> › Bearbeiten</template><template v-else>Neu</template></template>
    </ui-page-head>
    <module-help topic="meilensteine" />
    <form-shell :errors="errors" :cancel-to="item ? '/meilensteine/' + item.id : '/meilensteine'" gap-module="meilensteine" @submit="save">
      <form-cards :groups="groups" :values="values" :errors="errors" :rec="rec" :options="options" :only="item ? null : [0, 2]" />
    </form-shell>
    </template>`,
};

export const routes = [
  { path: '/meilensteine', component: MsList, meta: { title: 'Meilensteine' } },
  { path: '/meilensteine/historie', component: MsHistory, meta: { title: 'Terminhistorie' } },
  { path: '/historie', redirect: '/meilensteine/historie' },
  { path: '/meilensteine/neu', component: MsForm, meta: { title: 'Neuer Meilenstein' } },
  { path: '/meilensteine/:id(\\d+)', component: MsShow, meta: { title: 'Meilenstein' } },
  {
    path: '/meilensteine/:id(\\d+)/bearbeiten',
    component: MsForm,
    meta: { title: 'Meilenstein bearbeiten' },
  },
];
