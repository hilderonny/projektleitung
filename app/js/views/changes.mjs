// Änderungsliste: Summen, Liste, Detail, Formular
import { store, readyPaths } from '../context.mjs';
import { toast } from '../ui/components.mjs';
import { queryFilters } from '../ui/register.mjs';
import { registerForm } from '../ui/registerform.mjs';
import { toOptions, flags } from '../lib/options.mjs';
import { formatNumber } from '../lib/format.mjs';
import * as C from '../logic/changes.mjs';
import * as SH from '../logic/stakeholders.mjs';

readyPaths.add('/aenderungen');

const delta = (n, unit) => `${n > 0 ? '+' : ''}${formatNumber(n)}${unit}`;
const days = (n) => (n === null || n === undefined ? '–' : n > 0 ? `+${n} Tage` : `${n} Tage`);
const hintCount = (n) => `${n} ${n === 1 ? 'Hinweis' : 'Hinweise'}`;
const TOL_STATES = ['beantragt', 'bewertet', 'genehmigt'];

const Affected = {
  props: { list: Array },
  template: /*html*/ `<template v-if="list.length"><template v-for="(a, i) in list" :key="a.id"><router-link :to="'/arbeitspakete/' + a.id">{{ a.code }}</router-link><template v-if="i < list.length - 1">, </template></template></template><template v-else>–</template>`,
};

export const ChangeList = {
  components: { Affected },
  mixins: [queryFilters(['q', 'status', 'prio', 'offen', 'archiv'])],
  data: () => ({ statuses: C.STATUSES, priorities: C.PRIORITIES, TOL_STATES }),
  computed: {
    rows() {
      const q = this.$route.query;
      return C.listItems(store, store.today(), {
        q: this.f.q,
        status: this.f.status,
        priority: this.f.prio,
        open: this.f.offen === '1',
        archived: this.f.archiv === '1',
        sort: q.sort,
        dir: q.dir,
      });
    },
    total() {
      return store.active('change_requests').length;
    },
    s() {
      return C.summary(store, store.today());
    },
  },
  methods: {
    delta,
    days,
    hintCount,
    setStatus(c, s) {
      C.setStatus(store, c.id, s, store.today());
    },
  },
  template: /*html*/ `
    <ui-page-head kicker="Steuerung" title="Änderungsliste" sub="Jede Änderung an Umfang, Termin, Budget oder Abnahmekriterien läuft durch diesen Prozess. So bleibt Scope Creep sichtbar und entscheidbar.">
      <router-link class="btn btn-primary" to="/aenderungen/neu"><ui-icon name="plus" />Neuer Änderungsantrag</router-link>
    </ui-page-head>
    <module-help topic="aenderungen" />
    <div class="card">
      <h2>Auswirkung genehmigter Änderungen (Summe)</h2>
      <div class="table-wrap"><table class="table compact">
        <thead><tr><th></th><th class="num">Plan ursprünglich</th><th class="num">Änderungen gesamt</th><th class="num">Plan aktuell</th></tr></thead>
        <tbody>
          <tr><th scope="row">Budget</th><td class="num">{{ $euro(s.budget.original) || '–' }}</td><td class="num">{{ delta(s.budget.delta, ' €') }}</td><td class="num">{{ $euro(s.budget.current) || '–' }}</td></tr>
          <tr><th scope="row">Personentage (intern)</th><td class="num">{{ s.effort.original != null ? $num(s.effort.original) + ' PT' : '–' }}</td><td class="num">{{ delta(s.effort.delta, ' PT') }}</td><td class="num">{{ s.effort.current != null ? $num(s.effort.current) + ' PT' : '–' }}</td></tr>
          <tr><th scope="row">Endtermin</th><td class="num">{{ $date(s.endDate.original) || '–' }}</td><td class="num">{{ delta(s.endDate.deltaDays, ' Tage') }}</td><td class="num">{{ $date(s.endDate.current) || '–' }}</td></tr>
        </tbody>
      </table></div>
      <p class="small muted">Berücksichtigt {{ s.count }} {{ s.count === 1 ? 'genehmigten oder umgesetzten Antrag' : 'genehmigte oder umgesetzte Anträge' }}.
        <template v-if="s.externalPt"> Davon extern: {{ $num(s.externalPt) }} PT (nicht in den internen PT enthalten).</template>
        <template v-if="s.budget.original == null || s.effort.original == null || !s.endDate.original"> Ursprüngliche Werte fehlen noch im <router-link to="/projekt">Projektauftrag</router-link>.</template>
        <template v-if="s.pending.count"><br>Bewertet, aber noch nicht entschieden: {{ s.pending.count }} {{ s.pending.count === 1 ? 'Antrag' : 'Anträge' }} ({{ delta(s.pending.cost, ' €') }}, {{ delta(s.pending.effort, ' PT') }}, {{ delta(s.pending.days, ' Tage') }}).</template></p>
    </div>
    <div class="card">
      <div class="filters">
        <div class="field"><label for="f-q">Suche</label><input id="f-q" type="search" v-model="f.q" placeholder="ID, Titel, Antragsteller …"></div>
        <div class="field"><label for="f-status">Status</label>
          <select id="f-status" v-model="f.status"><option value="">alle</option><option v-for="s in statuses" :key="s" :value="s">{{ s }}</option></select></div>
        <div class="field"><label for="f-prio">Priorität</label>
          <select id="f-prio" v-model="f.prio"><option value="">alle</option><option v-for="p in priorities" :key="p" :value="p">{{ p }}</option></select></div>
        <div class="field"><label for="f-offen">Entscheidung</label>
          <select id="f-offen" v-model="f.offen"><option value="">alle</option><option value="1">noch offen (beantragt, bewertet)</option></select></div>
        <div class="field"><label for="f-archiv">Anzeige</label>
          <select id="f-archiv" v-model="f.archiv"><option value="">aktive</option><option value="1">Archiv</option></select></div>
        <button v-if="filtered" class="btn btn-quiet" type="button" @click="resetFilters">Zurücksetzen</button>
      </div>
      <div v-if="rows.length" class="table-wrap"><table class="table compact">
        <thead><tr><sort-th label="ID" k="code" def="status" /><sort-th label="Änderung" k="title" def="status" /><sort-th label="Datum" k="date" def="status" /><th>Betroffene AP</th><th class="num">Aufwand (PT)</th><sort-th label="Kosten (€)" k="cost" def="status" /><th class="num">Terminfolge</th><sort-th label="Priorität" k="priority" def="status" /><sort-th label="Status" k="status" def="status" /><sort-th label="Entschieden" k="decided" def="status" /></tr></thead>
        <tbody>
          <tr v-for="c in rows" :key="c.id" :class="{ 'row-archived': c.archived_at }">
            <td class="code">{{ c.code }}</td>
            <td class="col-title"><router-link :to="'/aenderungen/' + c.id"><strong>{{ c.title }}</strong></router-link>
              <div v-if="c.requester" class="small muted">von {{ c.requester }}</div>
              <div v-if="c.pending.pending"><ui-badge tone="warn" icon="clock" :label="'seit ' + c.pending.days + ' Tagen unbewertet'" /></div>
              <div v-if="c.tolerance.exceeds && TOL_STATES.includes(c.status)" :title="c.tolerance.reasons.join('; ')"><ui-badge tone="danger" icon="alert" label="über Toleranz" /></div>
              <div v-if="c.hints.length" class="small muted" :title="c.hints.join(' ')"><ui-icon name="alert" /> {{ hintCount(c.hints.length) }}</div></td>
            <td class="nowrap">{{ $date(c.request_date) || '–' }}</td>
            <td><affected :list="c.affected" /></td>
            <td class="num">{{ $num(c.effort_pt) || '–' }}<div v-if="c.effort_external_pt" class="small muted">extern {{ $num(c.effort_external_pt) }}</div></td>
            <td class="num">{{ $num(c.cost_eur) || '–' }}</td>
            <td class="num nowrap">{{ days(c.shift_days) }}</td>
            <td>{{ c.priority }}</td>
            <td><ui-status v-if="c.archived_at" :value="c.status" /><ui-status-select v-else :value="c.status" :options="statuses" :label="'Status von ' + c.code" @change="setStatus(c, $event)" /></td>
            <td class="nowrap">{{ $date(c.decided_on) || '–' }}</td>
          </tr>
        </tbody>
      </table></div>
      <p v-else-if="f.archiv" class="muted">Keine archivierten Änderungsanträge.</p>
      <ui-empty v-else-if="total === 0" icon="repeat" title="Noch keine Änderungsanträge">
        <p>Sobald jemand eine Änderung an Umfang, Termin, Budget oder Abnahmekriterien wünscht, tragen Sie sie hier ein, bewerten sie und holen eine Entscheidung ein. So bleibt Scope Creep sichtbar.</p>
        <p><router-link class="btn btn-primary" to="/aenderungen/neu">Ersten Änderungsantrag erfassen</router-link></p>
      </ui-empty>
      <p v-else class="muted">Keine Änderungsanträge für diese Auswahl.</p>
    </div>`,
};

export const ChangeShow = {
  components: { Affected },
  data: () => ({ statuses: C.STATUSES }),
  computed: {
    item() {
      return C.getDetail(store, Number(this.$route.params.id), store.today());
    },
  },
  methods: {
    days,
    setStatus(s) {
      C.setStatus(store, this.item.id, s, store.today());
    },
    archive() {
      C.register.setArchived(store, this.item.id, true);
      toast('Änderungsantrag archiviert.');
      this.$router.push('/aenderungen');
    },
    restore() {
      C.register.setArchived(store, this.item.id, false);
      toast('Änderungsantrag wiederhergestellt.');
    },
  },
  template: /*html*/ `
    <not-found v-if="!item" />
    <template v-else>
    <ui-page-head :title="item.title" :code="item.code">
      <template #crumbs><router-link to="/aenderungen">Änderungsliste</router-link> › {{ item.code }}</template>
      <template #title><ui-badge v-if="item.archived_at" tone="muted" icon="archive" label="archiviert" /></template>
      <detail-actions :archived="Boolean(item.archived_at)" :edit-to="'/aenderungen/' + item.id + '/bearbeiten'" :archive-text="'Änderungsantrag „' + item.code + '“ archivieren? Er lässt sich jederzeit wiederherstellen.'" @archive="archive" @restore="restore">
        <router-link class="btn" :to="'/entscheidungen/neu?von=change_request:' + item.id"><ui-icon name="scale" />Entscheidung im Log anlegen</router-link>
        <router-link class="btn" :to="'/aufgaben/neu?von=change_request:' + item.id"><ui-icon name="plus" />Aufgabe dazu anlegen</router-link>
      </detail-actions>
    </ui-page-head>
    <div v-if="item.hints.length && !item.archived_at" class="card">
      <h2>Noch offen</h2>
      <p class="muted small">Empfohlene Angaben und offene Schritte. Speichern geht auch ohne sie.</p>
      <ui-hints :list="item.hints" />
      <p><router-link class="btn btn-sm" :to="'/aenderungen/' + item.id + '/bearbeiten'"><ui-icon name="edit" />Jetzt ergänzen</router-link></p>
    </div>
    <div class="grid grid-2">
      <div class="card">
        <h2>Stand</h2>
        <dl class="kv">
          <dt>Status</dt><dd><ui-status v-if="item.archived_at" :value="item.status" /><ui-status-select v-else :value="item.status" :options="statuses" @change="setStatus" /></dd>
          <dt>Antragsteller</dt><dd>{{ item.requester || '–' }}</dd>
          <dt>Datum</dt><dd>{{ $date(item.request_date) || '–' }}</dd>
          <dt>Priorität</dt><dd>{{ item.priority }}</dd>
          <dt>Gewünscht bis</dt><dd>{{ $date(item.wanted_by) || '–' }}</dd>
          <dt>Entscheider</dt><dd>{{ item.decider || '–' }}</dd>
          <dt>Entschieden am</dt><dd>{{ $date(item.decided_on) || '–' }}</dd>
          <template v-if="item.implemented_on"><dt>Umgesetzt am</dt><dd>{{ $date(item.implemented_on) }}</dd></template>
        </dl>
      </div>
      <div class="card">
        <h2>Auswirkung</h2>
        <dl class="kv">
          <dt>Zusatzaufwand</dt><dd><template v-if="item.effort_pt != null">{{ $num(item.effort_pt) }} PT<template v-if="item.effort_external_pt">, davon extern {{ $num(item.effort_external_pt) }} PT</template></template><template v-else>–</template></dd>
          <dt>Zusatzkosten</dt><dd>{{ $euro(item.cost_eur) || '–' }}</dd>
          <dt>Terminfolge</dt><dd>{{ days(item.shift_days) }}</dd>
          <dt>Betroffene AP</dt><dd><affected :list="item.affected" /></dd>
          <template v-if="item.risk_note"><dt>Risiko</dt><dd>{{ item.risk_note }}</dd></template>
          <template v-if="item.quality_impact"><dt>Qualität/Sicherheit/Betrieb</dt><dd>{{ item.quality_impact }}</dd></template>
          <template v-if="item.new_risks"><dt>Neue Risiken</dt><dd><ref-text tag="span" :text="item.new_risks" /></dd></template>
          <template v-if="item.heard"><dt>Gehört</dt><dd>{{ item.heard }}</dd></template>
        </dl>
        <div v-if="item.tolerance.exceeds" class="callout callout-warn" role="note"><ui-icon name="alert" /> <span>Über der Toleranz: <strong>Auftraggeber oder Lenkungskreis entscheidet.</strong> {{ item.tolerance.reasons.join('; ') }}.</span></div>
      </div>
    </div>
    <div class="card">
      <h2>Beschreibung</h2>
      <ref-text v-if="item.description" :text="item.description" />
      <p v-else class="muted">Keine Beschreibung.</p>
      <template v-if="item.reason"><h3 class="card-sub">Begründung</h3><ref-text :text="item.reason" /></template>
      <template v-if="item.options_text"><h3 class="card-sub">Optionen</h3><ref-text :text="item.options_text" /></template>
      <template v-if="item.decision_reason || item.conditions"><h3 class="card-sub">Entscheidung</h3>
        <ref-text v-if="item.decision_reason" :text="item.decision_reason" />
        <p v-if="item.conditions"><strong>Auflagen:</strong> {{ item.conditions }}</p></template>
      <template v-if="item.notes"><h3 class="card-sub">Notizen</h3><ref-text :text="item.notes" /></template>
    </div>
    <refs-panel type="change_request" :id="item.id" :readonly="Boolean(item.archived_at)" />
    <history-panel type="change_request" :id="item.id" />
    </template>`,
};

export const ChangeForm = registerForm({
  base: '/aenderungen',
  crumb: 'Änderungsliste',
  label: 'Änderungsantrag',
  newTitle: 'Neuer Änderungsantrag',
  form: 'aenderungen/form',
  help: 'aenderungen',
  gap: 'aenderungen',
  register: C.register,
  fields: C.FIELDS,
  schema: C.schema,
  rec: (values) => flags(C.recommendedFor(values.status)),
  defaults: () => ({ status: 'beantragt', priority: 'mittel', request_date: store.today() }),
  options: () => ({
    personOptions: SH.options(store),
    statusOptions: toOptions(C.STATUSES),
    priorityOptions: toOptions(C.PRIORITIES),
  }),
  validate: (data) => C.validate(data),
  save: (data, item) => {
    if (item) {
      C.update(store, item.id, data, store.today());
      return item.id;
    }
    return C.create(store, data, store.today());
  },
  sourceLabel: 'Der Änderungsantrag',
  msg: { created: 'Änderungsantrag angelegt.', saved: 'Änderungsantrag gespeichert.' },
});

export const routes = [
  { path: '/aenderungen', component: ChangeList, meta: { title: 'Änderungsliste' } },
  { path: '/aenderungen/neu', component: ChangeForm, meta: { title: 'Neuer Änderungsantrag' } },
  { path: '/aenderungen/:id(\\d+)', component: ChangeShow, meta: { title: 'Änderungsantrag' } },
  {
    path: '/aenderungen/:id(\\d+)/bearbeiten',
    component: ChangeForm,
    meta: { title: 'Änderungsantrag bearbeiten' },
  },
];
