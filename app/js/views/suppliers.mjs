// Lieferanten, Lieferungen und Mängel
import { store, readyPaths } from '../context.mjs';
import { toast } from '../ui/components.mjs';
import { queryFilters } from '../ui/register.mjs';
import { registerForm } from '../ui/registerform.mjs';
import { AMPEL_OPTIONS, toOptions, flags } from '../lib/options.mjs';
import * as S from '../logic/suppliers.mjs';
import * as D from '../logic/deliveries.mjs';
import * as SH from '../logic/stakeholders.mjs';

readyPaths.add('/lieferanten');
readyPaths.add('/lieferungen');
readyPaths.add('/maengel');

const hintCount = (n) => `${n} ${n === 1 ? 'Hinweis' : 'Hinweise'}`;
const trunc = (s, n) => (s && s.length > n ? s.slice(0, n - 1) + '…' : s);

const Tabs = {
  props: { active: String },
  template: /*html*/ `<ui-tabs :active="active" :items="[
    { to: '/lieferanten', label: 'Lieferanten', key: 'lieferanten' },
    { to: '/lieferungen', label: 'Lieferungen', key: 'lieferungen' },
    { to: '/maengel', label: 'Mängel', key: 'maengel' },
  ]" />`,
};

const ContractBadge = {
  props: { c: Object },
  template: /*html*/ `<ui-badge v-if="c.state === 'abgelaufen'" tone="danger" icon="alert" label="abgelaufen" /><ui-badge v-else-if="c.state === 'bald'" tone="warn" icon="clock" :label="'endet in ' + c.days + ' Tagen'" />`,
};

const Codes = {
  props: { list: Array },
  template: /*html*/ `<template v-if="list.length"><template v-for="(a, i) in list" :key="a.type + a.id"><router-link :to="a.url">{{ a.code }}</router-link><template v-if="i < list.length - 1">, </template></template></template><template v-else>–</template>`,
};

// ---------- Lieferanten ----------
export const SupplierList = {
  components: { Tabs, ContractBadge },
  mixins: [queryFilters(['q', 'archiv'])],
  computed: {
    rows() {
      const q = this.$route.query;
      return S.listItems(store, store.today(), D.deliveryStats(store, store.today()), {
        q: this.f.q,
        archived: this.f.archiv === '1',
        sort: q.sort,
        dir: q.dir,
      });
    },
    total() {
      return store.active('suppliers').length;
    },
  },
  methods: { hintCount, trunc },
  template: /*html*/ `
    <ui-page-head kicker="Steuerung" title="Lieferanten" sub="Externe Partner mit Vertrag, Ansprechpartnern und Lieferungen.">
      <router-link class="btn btn-primary" to="/lieferanten/neu"><ui-icon name="plus" />Neuer Lieferant</router-link>
    </ui-page-head>
    <tabs active="lieferanten" />
    <module-help topic="lieferanten" />
    <div class="card">
      <div class="filters">
        <div class="field"><label for="f-q">Suche</label><input id="f-q" type="search" v-model="f.q" placeholder="ID, Firma, Leistung …"></div>
        <div class="field"><label for="f-archiv">Anzeige</label>
          <select id="f-archiv" v-model="f.archiv"><option value="">aktive</option><option value="1">Archiv</option></select></div>
        <button v-if="filtered" class="btn btn-quiet" type="button" @click="resetFilters">Zurücksetzen</button>
      </div>
      <div v-if="rows.length" class="table-wrap"><table class="table compact">
        <thead><tr><sort-th label="ID" k="code" def="code" /><sort-th label="Firma" k="name" def="code" /><sort-th label="Vertrag / Laufzeit" k="end" def="code" /><th>Ansprechpartner / intern</th><sort-th label="Lieferungen" k="open" def="code" /><sort-th label="Ampel" k="ampel" def="code" /></tr></thead>
        <tbody>
          <tr v-for="s in rows" :key="s.id" :class="{ 'row-archived': s.archived_at }">
            <td class="code">{{ s.code }}</td>
            <td class="col-title"><router-link :to="'/lieferanten/' + s.id"><strong>{{ s.name }}</strong></router-link>
              <div v-if="s.service" class="small muted">{{ trunc(s.service, 90) }}</div>
              <div v-if="s.hints.length" class="small muted" :title="s.hints.join(' ')"><ui-icon name="alert" /> {{ hintCount(s.hints.length) }}</div></td>
            <td>{{ s.contract_ref || '–' }}<div v-if="s.contract_value != null" class="small muted">{{ $euro(s.contract_value) }}</div>
              <div class="small nowrap">bis {{ $date(s.contract_end) || '–' }}</div><div><contract-badge :c="s.contract" /></div></td>
            <td>{{ s.contact_name || '–' }}<div v-if="s.contact_info" class="small muted wrap-any">{{ s.contact_info }}</div><div class="small muted">intern: {{ s.responsible || '–' }}</div></td>
            <td>{{ s.stats.open }} offen / {{ s.stats.total }}<div v-if="s.stats.ask"><ui-badge tone="warn" icon="clock" :label="s.stats.ask + ' jetzt nachfragen'" /></div></td>
            <td><ui-ampel :value="s.stats.ampel" /></td>
          </tr>
        </tbody>
      </table></div>
      <p v-else-if="f.archiv" class="muted">Keine archivierten Lieferanten.</p>
      <ui-empty v-else-if="total === 0" icon="truck" title="Noch keine Lieferanten">
        <p>Legen Sie jeden externen Partner an, von dem das Projekt abhängt: mit Vertrag, Ansprechpartner und internem Verantwortlichen. Anschließend erfassen Sie seine Lieferungen mit Fälligkeitsterminen.</p>
        <p><router-link class="btn btn-primary" to="/lieferanten/neu">Ersten Lieferanten anlegen</router-link></p>
      </ui-empty>
      <p v-else class="muted">Keine Lieferanten für diese Auswahl.</p>
    </div>`,
};

export const SupplierShow = {
  components: { ContractBadge },
  computed: {
    id() {
      return Number(this.$route.params.id);
    },
    item() {
      const t = store.today();
      const stats = D.deliveryStats(store, t);
      return (
        S.listItems(store, t, stats).find((s) => s.id === this.id) ||
        S.listItems(store, t, stats, { archived: true }).find((s) => s.id === this.id) ||
        null
      );
    },
    deliveryRows() {
      return D.listDeliveries(store, store.today(), { supplier: this.id });
    },
    checklist() {
      return S.listChecklist(store, this.id);
    },
  },
  methods: {
    toggle(c) {
      S.toggleChecklistItem(store, c.id);
    },
    archive() {
      S.register.setArchived(store, this.id, true);
      toast('Lieferant archiviert.');
      this.$router.push('/lieferanten');
    },
    restore() {
      S.register.setArchived(store, this.id, false);
      toast('Lieferant wiederhergestellt.');
    },
  },
  template: /*html*/ `
    <not-found v-if="!item" />
    <template v-else>
    <ui-page-head :title="item.name" :code="item.code">
      <template #crumbs><router-link to="/lieferanten">Lieferanten</router-link> › {{ item.code }}</template>
      <template #title><ui-badge v-if="item.archived_at" tone="muted" icon="archive" label="archiviert" /></template>
      <detail-actions :archived="Boolean(item.archived_at)" :edit-to="'/lieferanten/' + item.id + '/bearbeiten'" :archive-text="'Lieferant „' + item.code + ' ' + item.name + '“ archivieren? Er lässt sich jederzeit wiederherstellen.'" @archive="archive" @restore="restore">
        <router-link class="btn" :to="'/lieferungen/neu?lieferant=' + item.id"><ui-icon name="plus" />Lieferung erfassen</router-link>
      </detail-actions>
    </ui-page-head>
    <div v-if="item.hints.length && !item.archived_at" class="card">
      <h2>Noch offen</h2>
      <p class="muted small">Empfohlene Angaben und offene Punkte. Speichern geht auch ohne sie.</p>
      <ui-hints :list="item.hints" />
      <p><router-link class="btn btn-sm" :to="'/lieferanten/' + item.id + '/bearbeiten'"><ui-icon name="edit" />Jetzt ergänzen</router-link></p>
    </div>
    <div class="grid grid-2">
      <div class="card">
        <h2>Vertrag</h2>
        <dl class="kv">
          <dt>Leistung</dt><dd>{{ item.service || '–' }}</dd>
          <dt>Vertrag / Bestellung</dt><dd>{{ item.contract_ref || '–' }}</dd>
          <dt>Vertragsvolumen</dt><dd>{{ $euro(item.contract_value) || '–' }}</dd>
          <dt>Laufzeit</dt><dd>{{ $date(item.contract_start) || '–' }} bis {{ $date(item.contract_end) || '–' }} <contract-badge :c="item.contract" /></dd>
          <dt>Ampel</dt><dd><ui-ampel :value="item.stats.ampel" /><div class="small muted">schlechteste Lieferung</div></dd>
        </dl>
      </div>
      <div class="card">
        <h2>Ansprechpartner und Zusammenarbeit</h2>
        <dl class="kv">
          <dt>Ansprechpartner</dt><dd>{{ item.contact_name || '–' }}</dd>
          <dt>Kontakt</dt><dd>{{ item.contact_info || '–' }}</dd>
          <dt>Eskalationskontakt</dt><dd>{{ item.escalation_contact || '–' }}</dd>
          <dt>Verantwortlich (intern)</dt><dd>{{ item.responsible || '–' }}</dd>
          <dt>Regeltermin</dt><dd>{{ item.meeting_rhythm || '–' }}</dd>
          <dt>Kanal</dt><dd>{{ item.channel || '–' }}</dd>
        </dl>
        <ref-text v-if="item.collab_notes" :text="item.collab_notes" />
      </div>
    </div>
    <div class="card">
      <h2>Lieferungen und Leistungen</h2>
      <div v-if="deliveryRows.length" class="table-wrap"><table class="table compact">
        <thead><tr><th>Nr.</th><th>Lieferung</th><th>Fällig</th><th>Zugesagt</th><th>Status</th><th>Ampel</th></tr></thead>
        <tbody>
          <tr v-for="d in deliveryRows" :key="d.id">
            <td class="code">{{ d.code }}</td><td><router-link :to="'/lieferungen/' + d.id">{{ d.title }}</router-link>
              <div v-if="d.ask.state === 'jetzt'"><ui-badge tone="warn" icon="clock" :label="'Jetzt nachfragen (Fälligkeit in ' + d.ask.days + ' Tagen)'" /></div></td>
            <td class="nowrap">{{ $date(d.due_date) || '–' }}<div v-if="d.overdue"><ui-overdue flag /></div></td>
            <td class="nowrap">{{ $date(d.promised_date) || '–' }}</td>
            <td><ui-status :value="d.status" /></td><td :title="d.ampel.reason"><ui-ampel :value="d.ampel.value" :manual="d.ampel.manual" /></td>
          </tr>
        </tbody>
      </table></div>
      <p v-else class="muted">Noch keine Lieferungen erfasst. Was soll dieser Lieferant bis wann liefern?</p>
    </div>
    <div class="card" id="checkliste">
      <h2>Checkliste neuer Lieferant <span class="small muted">({{ checklist.done }} von {{ checklist.total }} erledigt)</span></h2>
      <ul class="checklist">
        <li v-for="c in checklist.items" :key="c.id">
          <button class="btn btn-quiet btn-sm" type="button" :aria-pressed="c.done ? 'true' : 'false'" :disabled="Boolean(item.archived_at)" @click="toggle(c)"><ui-icon :name="c.done ? 'check-circle' : 'circle'" /><span class="visually-hidden">{{ c.done ? 'Erledigt, zurücksetzen' : 'Als erledigt markieren' }}</span></button>
          <span class="check-text" :class="{ done: c.done }">{{ c.text }}</span>
        </li>
      </ul>
    </div>
    <refs-panel type="supplier" :id="item.id" :readonly="Boolean(item.archived_at)" />
    <history-panel type="supplier" :id="item.id" />
    </template>`,
};

export const SupplierForm = registerForm({
  base: '/lieferanten',
  crumb: 'Lieferanten',
  label: 'Lieferant',
  newTitle: 'Neuer Lieferant',
  form: 'lieferanten/form',
  help: 'lieferanten',
  gap: 'lieferanten',
  register: S.register,
  fields: S.FIELDS,
  schema: S.schema,
  rec: flags(S.RECOMMENDED),
  options: () => ({ personOptions: SH.options(store) }),
  validate: (d) => S.validate(d),
  save: (data, item) => {
    if (item) {
      S.register.update(store, item.id, data);
      return item.id;
    }
    return S.create(store, data);
  },
  msg: { created: 'Lieferant angelegt.', saved: 'Lieferant gespeichert.' },
});

// ---------- Lieferungen ----------
export const DeliveryList = {
  components: { Tabs, Codes },
  mixins: [queryFilters(['q', 'status', 'lieferant', 'nachfragen', 'archiv'])],
  data: () => ({ statuses: D.STATUSES }),
  computed: {
    rows() {
      const q = this.$route.query;
      return D.listDeliveries(store, store.today(), {
        q: this.f.q,
        status: this.f.status,
        supplier: this.f.lieferant,
        nachfragen: this.f.nachfragen === '1',
        archived: this.f.archiv === '1',
        sort: q.sort,
        dir: q.dir,
      });
    },
    total() {
      return store.active('deliveries').length;
    },
    supplierCount() {
      return store.active('suppliers').length;
    },
    supplierOptions() {
      return S.options(store);
    },
  },
  methods: {
    hintCount,
    setStatus(d, s) {
      D.deliveries.setStatus(store, d.id, s);
    },
    asked(d) {
      D.markAsked(store, d.id, store.today());
    },
  },
  template: /*html*/ `
    <ui-page-head kicker="Steuerung" title="Lieferungen" sub="Was liefern die Lieferanten bis wann? Rechtzeitig nachfragen, Abnahmekriterien vorher festlegen.">
      <router-link class="btn btn-primary" to="/lieferungen/neu"><ui-icon name="plus" />Neue Lieferung</router-link>
    </ui-page-head>
    <tabs active="lieferungen" />
    <module-help topic="lieferanten" variant="delivery" />
    <div class="card">
      <div class="filters">
        <div class="field"><label for="f-q">Suche</label><input id="f-q" type="search" v-model="f.q" placeholder="Nr., Lieferung, Lieferant …"></div>
        <div class="field"><label for="f-status">Status</label>
          <select id="f-status" v-model="f.status"><option value="">alle</option><option v-for="s in statuses" :key="s" :value="s">{{ s }}</option></select></div>
        <div class="field"><label for="f-lieferant">Lieferant</label>
          <select id="f-lieferant" v-model="f.lieferant"><option value="">alle</option><option v-for="o in supplierOptions" :key="o.value" :value="o.value">{{ o.label }}</option></select></div>
        <div class="field"><label for="f-nachfragen">Nachfragen</label>
          <select id="f-nachfragen" v-model="f.nachfragen"><option value="">alle</option><option value="1">jetzt nachfragen</option></select></div>
        <div class="field"><label for="f-archiv">Anzeige</label>
          <select id="f-archiv" v-model="f.archiv"><option value="">aktive</option><option value="1">Archiv</option></select></div>
        <button v-if="filtered" class="btn btn-quiet" type="button" @click="resetFilters">Zurücksetzen</button>
      </div>
      <div v-if="rows.length" class="table-wrap"><table class="table compact">
        <thead><tr><sort-th label="Nr." k="code" def="due" /><sort-th label="Lieferung" k="title" def="due" /><sort-th label="Lieferant" k="supplier" def="due" /><th>Abhängig</th><sort-th label="Fällig" k="due" def="due" /><th>Zusage / Nachfrage</th><sort-th label="Status" k="status" def="due" /><sort-th label="Ampel" k="ampel" def="due" /></tr></thead>
        <tbody>
          <tr v-for="d in rows" :key="d.id" :class="{ 'row-archived': d.archived_at }">
            <td class="code">{{ d.code }}</td>
            <td class="col-title"><router-link :to="'/lieferungen/' + d.id"><strong>{{ d.title }}</strong></router-link>
              <div v-if="d.ask.state === 'jetzt'"><ui-badge tone="warn" icon="clock" :label="'Jetzt nachfragen (in ' + d.ask.days + ' Tagen fällig)'" /></div>
              <div v-if="d.openDefects" class="small muted">{{ d.openDefects }} offene(r) Mangel/Mängel</div>
              <div v-if="d.hints.length" class="small muted" :title="d.hints.join(' ')"><ui-icon name="alert" /> {{ hintCount(d.hints.length) }}</div></td>
            <td><router-link :to="'/lieferanten/' + d.supplier_id">{{ d.supplierName }}</router-link></td>
            <td><codes :list="d.dependents" /></td>
            <td class="nowrap">{{ $date(d.due_date) || '–' }}<div v-if="d.overdue"><ui-overdue flag /></div></td>
            <td class="small">zugesagt: {{ $date(d.promised_date) || '–' }}<div>nachgefragt: {{ $date(d.last_asked) || '–' }}</div>
              <button v-if="d.ask.state === 'jetzt' && !d.archived_at" class="btn btn-quiet btn-sm" type="button" @click="asked(d)"><ui-icon name="check-circle" /><span>Nachgefragt</span></button></td>
            <td><ui-status v-if="d.archived_at" :value="d.status" /><ui-status-select v-else :value="d.status" :options="statuses" :label="'Status von ' + d.code" @change="setStatus(d, $event)" /></td>
            <td :title="d.ampel.reason"><ui-ampel :value="d.ampel.value" :manual="d.ampel.manual" /></td>
          </tr>
        </tbody>
      </table></div>
      <p v-else-if="f.archiv" class="muted">Keine archivierten Lieferungen.</p>
      <ui-empty v-else-if="total === 0" icon="truck" title="Noch keine Lieferungen">
        <template v-if="supplierCount === 0">
          <p>Legen Sie zuerst einen Lieferanten an. Dann erfassen Sie hier, was er bis wann liefern soll, zum Beispiel „Schnittstellenspezifikation v1.0, fällig am 15.12.“ mit Abnahmekriterium „Review durch Architekt“.</p>
          <p><router-link class="btn btn-primary" to="/lieferanten/neu">Lieferanten anlegen</router-link></p>
        </template>
        <template v-else>
          <p>Erfassen Sie, was ein Lieferant bis wann liefern soll, zum Beispiel „Schnittstellenspezifikation v1.0, fällig am 15.12.“ mit Abnahmekriterium „Review durch Architekt“.</p>
          <p><router-link class="btn btn-primary" to="/lieferungen/neu">Erste Lieferung erfassen</router-link></p>
        </template>
      </ui-empty>
      <p v-else class="muted">Keine Lieferungen für diese Auswahl.</p>
    </div>`,
};

export const DeliveryShow = {
  components: { Codes },
  data: () => ({ statuses: D.STATUSES, defectStatuses: D.DEFECT_STATUSES }),
  computed: {
    item() {
      return D.getDelivery(store, Number(this.$route.params.id), store.today());
    },
    supplier() {
      return S.register.get(store, this.item.supplier_id) || {};
    },
    defectRows() {
      return D.listDefects(store, store.today(), { delivery: this.item.id });
    },
  },
  methods: {
    setStatus(s) {
      D.deliveries.setStatus(store, this.item.id, s);
    },
    setDefectStatus(m, s) {
      D.defects.setStatus(store, m.id, s);
    },
    asked() {
      D.markAsked(store, this.item.id, store.today());
    },
    archive() {
      D.deliveries.setArchived(store, this.item.id, true);
      toast('Lieferung archiviert.');
      this.$router.push('/lieferungen');
    },
    restore() {
      D.deliveries.setArchived(store, this.item.id, false);
      toast('Lieferung wiederhergestellt.');
    },
  },
  template: /*html*/ `
    <not-found v-if="!item" />
    <template v-else>
    <ui-page-head :title="item.title" :code="item.code">
      <template #crumbs><router-link to="/lieferungen">Lieferungen</router-link> › {{ item.code }}</template>
      <template #title><ui-badge v-if="item.archived_at" tone="muted" icon="archive" label="archiviert" /></template>
      <detail-actions :archived="Boolean(item.archived_at)" :edit-to="'/lieferungen/' + item.id + '/bearbeiten'" :archive-text="'Lieferung „' + item.code + ' ' + item.title + '“ archivieren? Sie lässt sich jederzeit wiederherstellen.'" @archive="archive" @restore="restore">
        <router-link class="btn" :to="'/maengel/neu?lieferung=' + item.id"><ui-icon name="plus" />Mangel erfassen</router-link>
      </detail-actions>
    </ui-page-head>
    <div v-if="item.hints.length && !item.archived_at" class="card">
      <h2>Noch offen</h2>
      <p class="muted small">Empfohlene Angaben und offene Punkte. Speichern geht auch ohne sie.</p>
      <ui-hints :list="item.hints" />
      <p><router-link class="btn btn-sm" :to="'/lieferungen/' + item.id + '/bearbeiten'"><ui-icon name="edit" />Jetzt ergänzen</router-link></p>
    </div>
    <div v-if="item.ask.state === 'jetzt'" class="callout callout-warn" role="note"><ui-icon name="clock" /> <span><strong>Jetzt nachfragen:</strong> Die Lieferung ist in {{ item.ask.days }} Tagen fällig (Nachfragefenster 14 bis 21 Tage vor Fälligkeit).
      <button v-if="!item.archived_at" class="btn btn-sm" type="button" @click="asked"><ui-icon name="check-circle" /><span>Nachgefragt</span></button></span></div>
    <div v-else-if="item.ask.state === 'gefragt'" class="callout" role="note"><ui-icon name="check-circle" /> Zuletzt nachgefragt am {{ $date(item.last_asked) }}. Der Nachfrage-Hinweis ruht 7 Tage.</div>
    <div class="grid grid-2">
      <div class="card">
        <h2>Stand</h2>
        <dl class="kv">
          <dt>Lieferant</dt><dd><router-link :to="'/lieferanten/' + supplier.id">{{ supplier.code }} {{ supplier.name }}</router-link></dd>
          <dt>Status</dt><dd><ui-status v-if="item.archived_at" :value="item.status" /><ui-status-select v-else :value="item.status" :options="statuses" @change="setStatus" /></dd>
          <dt>Ampel</dt><dd><ui-ampel :value="item.ampel.value" :manual="item.ampel.manual" /><div v-if="item.ampel.reason" class="small muted">{{ item.ampel.manual ? 'Begründung: ' : 'Grund: ' }}{{ item.ampel.reason }}</div></dd>
          <dt>Fällig</dt><dd>{{ $date(item.due_date) || '–' }} <ui-overdue :flag="item.overdue" /></dd>
          <dt>Zugesagt</dt><dd>{{ $date(item.promised_date) || '–' }}</dd>
          <dt>Zuletzt nachgefragt</dt><dd>{{ $date(item.last_asked) || '–' }}</dd>
          <dt>Abhängig</dt><dd><codes :list="item.dependents" /></dd>
        </dl>
      </div>
      <div class="card">
        <h2>Abnahmekriterien</h2>
        <ul v-if="$lines(item.acceptance_criteria).length" class="list-plain"><li v-for="(l, i) in $lines(item.acceptance_criteria)" :key="i">{{ l }}</li></ul>
        <p v-else class="muted">Noch keine Kriterien. Woran erkennen Sie, dass die Lieferung in Ordnung ist?</p>
        <template v-if="item.notes"><h3 class="card-sub">Bemerkung</h3><ref-text :text="item.notes" /></template>
      </div>
    </div>
    <div class="card">
      <h2>Mängel</h2>
      <div v-if="defectRows.length" class="table-wrap"><table class="table compact">
        <thead><tr><th>ID</th><th>Mangel / Abweichung</th><th>Gemeldet</th><th>Frist Nachbesserung</th><th>Status</th></tr></thead>
        <tbody>
          <tr v-for="m in defectRows" :key="m.id"><td class="code">{{ m.code }}</td><td><router-link :to="'/maengel/' + m.id">{{ m.title }}</router-link></td>
            <td class="nowrap">{{ $date(m.reported_on) || '–' }}</td>
            <td class="nowrap">{{ $date(m.fix_due) || '–' }}<div v-if="m.overdue"><ui-overdue flag /></div></td>
            <td><ui-status v-if="m.archived_at" :value="m.status" /><ui-status-select v-else :value="m.status" :options="defectStatuses" :label="'Status von ' + m.code" @change="setDefectStatus(m, $event)" /></td></tr>
        </tbody>
      </table></div>
      <p v-else class="muted">Keine Mängel erfasst.</p>
    </div>
    <refs-panel type="delivery" :id="item.id" :readonly="Boolean(item.archived_at)" />
    <history-panel type="delivery" :id="item.id" />
    </template>`,
};

export const DeliveryForm = registerForm({
  base: '/lieferungen',
  crumb: 'Lieferungen',
  label: 'Lieferung',
  newTitle: 'Neue Lieferung',
  form: 'lieferungen/form',
  help: 'lieferanten',
  helpVariant: () => 'delivery',
  gap: 'lieferanten',
  register: D.deliveries,
  fields: D.D_FIELDS,
  schema: D.deliverySchema,
  rec: flags(D.DELIVERY_RECOMMENDED),
  defaults: (vm) => ({ status: 'bestellt', supplier_id: String(vm.$route.query.lieferant || '') }),
  options: () => ({
    supplierOptions: [{ value: '', label: '– Lieferant wählen –' }, ...S.options(store)],
    statusOptions: toOptions(D.STATUSES),
    ampelOptions: AMPEL_OPTIONS,
  }),
  validate: (d) => D.validateDelivery(store, d),
  save: (data, item) => {
    if (item) {
      // Lieferant bleibt fest (Code hängt an ihm)
      D.deliveries.update(store, item.id, { ...data, supplier_id: item.supplier_id });
      return item.id;
    }
    return D.createDelivery(store, data);
  },
  msg: { created: 'Lieferung angelegt.', saved: 'Lieferung gespeichert.' },
});

// ---------- Mängel ----------
export const DefectList = {
  components: { Tabs },
  mixins: [queryFilters(['q', 'status', 'archiv'])],
  data: () => ({ statuses: D.DEFECT_STATUSES }),
  computed: {
    rows() {
      const q = this.$route.query;
      return D.listDefects(store, store.today(), {
        q: this.f.q,
        status: this.f.status,
        archived: this.f.archiv === '1',
        sort: q.sort,
        dir: q.dir,
      });
    },
    total() {
      return store.active('defects').length;
    },
  },
  methods: {
    hintCount,
    setStatus(m, s) {
      D.defects.setStatus(store, m.id, s);
    },
  },
  template: /*html*/ `
    <ui-page-head kicker="Steuerung" title="Mängel" sub="Abweichungen bei Lieferungen mit Frist für die Nachbesserung.">
      <router-link class="btn btn-primary" to="/maengel/neu"><ui-icon name="plus" />Neuer Mangel</router-link>
    </ui-page-head>
    <tabs active="maengel" />
    <module-help topic="lieferanten" variant="defect" />
    <div class="card">
      <div class="filters">
        <div class="field"><label for="f-q">Suche</label><input id="f-q" type="search" v-model="f.q" placeholder="ID, Mangel, Lieferung …"></div>
        <div class="field"><label for="f-status">Status</label>
          <select id="f-status" v-model="f.status"><option value="">alle</option><option v-for="s in statuses" :key="s" :value="s">{{ s }}</option></select></div>
        <div class="field"><label for="f-archiv">Anzeige</label>
          <select id="f-archiv" v-model="f.archiv"><option value="">aktive</option><option value="1">Archiv</option></select></div>
        <button v-if="filtered" class="btn btn-quiet" type="button" @click="resetFilters">Zurücksetzen</button>
      </div>
      <div v-if="rows.length" class="table-wrap"><table class="table compact">
        <thead><tr><sort-th label="ID" k="code" def="due" /><sort-th label="Mangel / Abweichung" k="title" def="due" /><sort-th label="Lieferung" k="delivery" def="due" /><th>Gemeldet</th><sort-th label="Frist Nachbesserung" k="due" def="due" /><sort-th label="Status" k="status" def="due" /></tr></thead>
        <tbody>
          <tr v-for="m in rows" :key="m.id" :class="{ 'row-archived': m.archived_at }">
            <td class="code">{{ m.code }}</td>
            <td class="col-title"><router-link :to="'/maengel/' + m.id"><strong>{{ m.title }}</strong></router-link>
              <div v-if="m.hints.length" class="small muted" :title="m.hints.join(' ')"><ui-icon name="alert" /> {{ hintCount(m.hints.length) }}</div></td>
            <td><router-link :to="'/lieferungen/' + m.delivery_id">{{ m.deliveryCode }}</router-link> <span class="small muted">{{ m.deliveryTitle }}</span><div v-if="m.supplierName" class="small muted">{{ m.supplierName }}</div></td>
            <td class="nowrap">{{ $date(m.reported_on) || '–' }}</td>
            <td class="nowrap">{{ $date(m.fix_due) || '–' }}<div v-if="m.overdue"><ui-overdue flag /></div></td>
            <td><ui-status v-if="m.archived_at" :value="m.status" /><ui-status-select v-else :value="m.status" :options="statuses" :label="'Status von ' + m.code" @change="setStatus(m, $event)" /></td>
          </tr>
        </tbody>
      </table></div>
      <p v-else-if="f.archiv" class="muted">Keine archivierten Mängel.</p>
      <ui-empty v-else-if="total === 0" icon="truck" title="Noch keine Mängel"><p>Ein Mangel ist eine Abweichung einer Lieferung von den Abnahmekriterien. Erfassen Sie ihn an der Lieferung über „Mangel erfassen“ und setzen Sie eine Frist für die Nachbesserung.</p></ui-empty>
      <p v-else class="muted">Keine Mängel für diese Auswahl.</p>
    </div>`,
};

export const DefectShow = {
  data: () => ({ statuses: D.DEFECT_STATUSES }),
  computed: {
    item() {
      return D.getDefect(store, Number(this.$route.params.id), store.today());
    },
  },
  methods: {
    setStatus(s) {
      D.defects.setStatus(store, this.item.id, s);
    },
    archive() {
      D.defects.setArchived(store, this.item.id, true);
      toast('Mangel archiviert.');
      this.$router.push('/maengel');
    },
    restore() {
      D.defects.setArchived(store, this.item.id, false);
      toast('Mangel wiederhergestellt.');
    },
  },
  template: /*html*/ `
    <not-found v-if="!item" />
    <template v-else>
    <ui-page-head :title="item.title" :code="item.code">
      <template #crumbs><router-link to="/maengel">Mängel</router-link> › {{ item.code }}</template>
      <template #title><ui-badge v-if="item.archived_at" tone="muted" icon="archive" label="archiviert" /></template>
      <detail-actions :archived="Boolean(item.archived_at)" :edit-to="'/maengel/' + item.id + '/bearbeiten'" :archive-text="'Mangel „' + item.code + '“ archivieren? Er lässt sich jederzeit wiederherstellen.'" @archive="archive" @restore="restore">
        <router-link class="btn" :to="'/aufgaben/neu?von=defect:' + item.id"><ui-icon name="plus" />Aufgabe dazu anlegen</router-link>
      </detail-actions>
    </ui-page-head>
    <div v-if="item.hints.length && !item.archived_at" class="card">
      <h2>Noch offen</h2>
      <p class="muted small">Empfohlene Angaben und offene Punkte. Speichern geht auch ohne sie.</p>
      <ui-hints :list="item.hints" />
      <p><router-link class="btn btn-sm" :to="'/maengel/' + item.id + '/bearbeiten'"><ui-icon name="edit" />Jetzt ergänzen</router-link></p>
    </div>
    <div class="card">
      <h2>Stand</h2>
      <dl class="kv">
        <dt>Lieferung</dt><dd><router-link :to="'/lieferungen/' + item.delivery_id">{{ item.deliveryCode }} {{ item.deliveryTitle }}</router-link><template v-if="item.supplierName"> ({{ item.supplierName }})</template></dd>
        <dt>Status</dt><dd><ui-status v-if="item.archived_at" :value="item.status" /><ui-status-select v-else :value="item.status" :options="statuses" @change="setStatus" /></dd>
        <dt>Gemeldet am</dt><dd>{{ $date(item.reported_on) || '–' }}</dd>
        <dt>Frist Nachbesserung</dt><dd>{{ $date(item.fix_due) || '–' }} <ui-overdue :flag="item.overdue" /></dd>
      </dl>
      <template v-if="item.notes"><h3 class="card-sub">Notizen</h3><ref-text :text="item.notes" /></template>
    </div>
    <refs-panel type="defect" :id="item.id" :readonly="Boolean(item.archived_at)" />
    <history-panel type="defect" :id="item.id" />
    </template>`,
};

export const DefectForm = registerForm({
  base: '/maengel',
  crumb: 'Mängel',
  label: 'Mangel',
  newTitle: 'Neuer Mangel',
  form: 'maengel/form',
  help: 'lieferanten',
  helpVariant: () => 'defect',
  gap: 'lieferanten',
  register: D.defects,
  fields: D.M_FIELDS,
  schema: D.defectSchema,
  rec: flags(D.DEFECT_RECOMMENDED),
  defaults: (vm) => ({
    status: 'offen',
    reported_on: store.today(),
    delivery_id: String(vm.$route.query.lieferung || ''),
  }),
  options: () => ({
    deliveryOptions: [{ value: '', label: '– Lieferung wählen –' }, ...D.deliveryOptions(store)],
    statusOptions: toOptions(D.DEFECT_STATUSES),
  }),
  validate: (d) => D.validateDefect(store, d),
  save: (data, item) => {
    if (item) {
      D.defects.update(store, item.id, data);
      return item.id;
    }
    return D.createDefect(store, data, store.today());
  },
  msg: { created: 'Mangel erfasst.', saved: 'Mangel gespeichert.' },
});

export const routes = [
  { path: '/lieferanten', component: SupplierList, meta: { title: 'Lieferanten' } },
  { path: '/lieferanten/neu', component: SupplierForm, meta: { title: 'Neuer Lieferant' } },
  { path: '/lieferanten/:id(\\d+)', component: SupplierShow, meta: { title: 'Lieferant' } },
  {
    path: '/lieferanten/:id(\\d+)/bearbeiten',
    component: SupplierForm,
    meta: { title: 'Lieferant bearbeiten' },
  },
  { path: '/lieferungen', component: DeliveryList, meta: { title: 'Lieferungen' } },
  { path: '/lieferungen/neu', component: DeliveryForm, meta: { title: 'Neue Lieferung' } },
  { path: '/lieferungen/:id(\\d+)', component: DeliveryShow, meta: { title: 'Lieferung' } },
  {
    path: '/lieferungen/:id(\\d+)/bearbeiten',
    component: DeliveryForm,
    meta: { title: 'Lieferung bearbeiten' },
  },
  { path: '/maengel', component: DefectList, meta: { title: 'Mängel' } },
  { path: '/maengel/neu', component: DefectForm, meta: { title: 'Neuer Mangel' } },
  { path: '/maengel/:id(\\d+)', component: DefectShow, meta: { title: 'Mangel' } },
  {
    path: '/maengel/:id(\\d+)/bearbeiten',
    component: DefectForm,
    meta: { title: 'Mangel bearbeiten' },
  },
];
