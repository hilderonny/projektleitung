// Schnittstellenregister und Schnittstellenfragen
import { store, readyPaths } from '../context.mjs';
import { toast } from '../ui/components.mjs';
import { queryFilters } from '../ui/register.mjs';
import { registerForm } from '../ui/registerform.mjs';
import { AMPEL_OPTIONS, toOptions, flags } from '../lib/options.mjs';
import * as I from '../logic/interfaces.mjs';
import * as SH from '../logic/stakeholders.mjs';
import { FORMS } from '../forms.mjs';

readyPaths.add('/schnittstellen');
readyPaths.add('/fragen');

const hintCount = (n) => `${n} ${n === 1 ? 'Hinweis' : 'Hinweise'}`;
const trunc = (s, n) => (s && s.length > n ? s.slice(0, n - 1) + '…' : s);

const Tabs = {
  props: { active: String },
  template: /*html*/ `<ui-tabs :active="active" :items="[
    { to: '/schnittstellen', label: 'Register', key: 'register' },
    { to: '/fragen', label: 'Schnittstellenfragen', key: 'fragen' },
  ]" />`,
};

function setSpec(i, s) {
  const res = I.setSpecStatus(store, i.id, s);
  if (res.frozen)
    toast(
      'Die Spezifikation ist eingefroren. Änderungen nur per genehmigtem Änderungsantrag.',
      'warn',
    );
}

export const InterfaceList = {
  components: { Tabs },
  mixins: [queryFilters(['q', 'spec', 'impl', 'ampel', 'archiv'])],
  data: () => ({ specStatuses: I.SPEC_STATUSES, implStatuses: I.IMPL_STATUSES }),
  computed: {
    rows() {
      const q = this.$route.query;
      return I.listItems(store, store.today(), {
        q: this.f.q,
        spec: this.f.spec,
        impl: this.f.impl,
        ampel: this.f.ampel,
        archived: this.f.archiv === '1',
        sort: q.sort,
        dir: q.dir,
      });
    },
    total() {
      return store.active('interfaces').length;
    },
  },
  methods: {
    hintCount,
    setSpec,
    setImpl(i, s) {
      I.setImplStatus(store, i.id, s);
    },
  },
  template: /*html*/ `
    <ui-page-head kicker="Steuerung" title="Schnittstellenregister" sub="Wer liefert, wer nutzt, wie weit ist die Spezifikation, und ab wann ist die Schnittstelle testbar?">
      <router-link class="btn btn-primary" to="/schnittstellen/neu"><ui-icon name="plus" />Neue Schnittstelle</router-link>
    </ui-page-head>
    <tabs active="register" />
    <module-help topic="schnittstellen" />
    <div class="card">
      <div class="filters">
        <div class="field"><label for="f-q">Suche</label><input id="f-q" type="search" v-model="f.q" placeholder="ID, Name, Anbieter, Konsument …"></div>
        <div class="field"><label for="f-spec">Spezifikation</label>
          <select id="f-spec" v-model="f.spec"><option value="">alle</option><option v-for="s in specStatuses" :key="s" :value="s">{{ s }}</option></select></div>
        <div class="field"><label for="f-impl">Umsetzung</label>
          <select id="f-impl" v-model="f.impl"><option value="">alle</option><option v-for="s in implStatuses" :key="s" :value="s">{{ s }}</option></select></div>
        <div class="field"><label for="f-ampel">Ampel</label>
          <select id="f-ampel" v-model="f.ampel"><option value="">alle</option><option value="gruen">Im Plan</option><option value="gelb">Gefahr</option><option value="rot">Plan verfehlt</option></select></div>
        <div class="field"><label for="f-archiv">Anzeige</label>
          <select id="f-archiv" v-model="f.archiv"><option value="">aktive</option><option value="1">Archiv</option></select></div>
        <button v-if="filtered" class="btn btn-quiet" type="button" @click="resetFilters">Zurücksetzen</button>
      </div>
      <div v-if="rows.length" class="table-wrap"><table class="table compact">
        <thead><tr><sort-th label="ID" k="code" def="code" /><sort-th label="Schnittstelle" k="name" def="code" /><th>Anbieter → Konsument</th><sort-th label="Spezifikation" k="spec" def="code" /><sort-th label="Umsetzung" k="impl" def="code" /><sort-th label="Testbar ab" k="testable" def="code" /><th>Verantwortlich</th><sort-th label="Ampel" k="ampel" def="code" /></tr></thead>
        <tbody>
          <tr v-for="i in rows" :key="i.id" :class="{ 'row-archived': i.archived_at }">
            <td class="code">{{ i.code }}</td>
            <td class="col-title"><router-link :to="'/schnittstellen/' + i.id"><strong>{{ i.name }}</strong></router-link>
              <div v-if="i.kind" class="small muted">{{ i.kind }}<template v-if="i.spec_version"> · v{{ i.spec_version }}</template></div>
              <div v-if="i.linked.length" class="small muted"><template v-for="(l, n) in i.linked" :key="l.type + l.id"><router-link :to="l.url">{{ l.code }}</router-link><template v-if="n < i.linked.length - 1">, </template></template></div>
              <div v-if="i.questions.open" class="small muted"><router-link :to="'/fragen?schnittstelle=' + i.id">{{ i.questions.open }} offene {{ i.questions.open === 1 ? 'Frage' : 'Fragen' }}</router-link><template v-if="i.questions.overdue"> ({{ i.questions.overdue }} überfällig)</template></div>
              <div v-if="i.hints.length" class="small muted" :title="i.hints.join(' ')"><ui-icon name="alert" /> {{ hintCount(i.hints.length) }}</div></td>
            <td>{{ i.provider || '–' }} → {{ i.consumer || '–' }}</td>
            <td><ui-status v-if="i.archived_at || i.spec_status === 'eingefroren'" :value="i.spec_status" /><ui-status-select v-else :value="i.spec_status" :options="specStatuses" :label="'Spezifikationsstatus von ' + i.code" @change="setSpec(i, $event)" /></td>
            <td><ui-status v-if="i.archived_at" :value="i.impl_status" /><ui-status-select v-else :value="i.impl_status" :options="implStatuses" :label="'Umsetzungsstatus von ' + i.code" @change="setImpl(i, $event)" /></td>
            <td class="nowrap">{{ $date(i.testable_from) || '–' }}</td>
            <td>{{ i.responsible || '–' }}</td>
            <td :title="i.ampel.reason"><ui-ampel :value="i.ampel.value" :manual="i.ampel.manual" /></td>
          </tr>
        </tbody>
      </table></div>
      <p v-else-if="f.archiv" class="muted">Keine archivierten Schnittstellen.</p>
      <ui-empty v-else-if="total === 0" icon="plug" title="Noch keine Schnittstellen">
        <p>Typische Schnittstellen sind „Client ↔ Server API“, „Server ↔ Datenbank“, „Server ↔ Fremdsystem X“ oder „Server ↔ SSO / Verzeichnisdienst“. Erfassen Sie sie mit Anbieter, Konsument, Spezifikationsstand und dem Termin, ab dem sie testbar sein soll.</p>
        <p><router-link class="btn btn-primary" to="/schnittstellen/neu">Erste Schnittstelle anlegen</router-link></p>
      </ui-empty>
      <p v-else class="muted">Keine Schnittstellen für diese Auswahl.</p>
    </div>`,
};

export const InterfaceShow = {
  data: () => ({ specStatuses: I.SPEC_STATUSES, implStatuses: I.IMPL_STATUSES }),
  computed: {
    item() {
      return I.getDetail(store, Number(this.$route.params.id), store.today());
    },
    questionRows() {
      return I.listQuestions(store, store.today(), { interfaceId: this.item.id, status: 'alle' });
    },
  },
  methods: {
    trunc,
    setSpec(s) {
      setSpec(this.item, s);
    },
    setImpl(s) {
      I.setImplStatus(store, this.item.id, s);
    },
    archive() {
      I.register.setArchived(store, this.item.id, true);
      toast('Schnittstelle archiviert.');
      this.$router.push('/schnittstellen');
    },
    restore() {
      I.register.setArchived(store, this.item.id, false);
      toast('Schnittstelle wiederhergestellt.');
    },
  },
  template: /*html*/ `
    <not-found v-if="!item" />
    <template v-else>
    <ui-page-head :title="item.name" :code="item.code">
      <template #crumbs><router-link to="/schnittstellen">Schnittstellen</router-link> › {{ item.code }}</template>
      <template #title><ui-badge v-if="item.archived_at" tone="muted" icon="archive" label="archiviert" /></template>
      <detail-actions :archived="Boolean(item.archived_at)" :edit-to="'/schnittstellen/' + item.id + '/bearbeiten'" :archive-text="'Schnittstelle „' + item.code + ' ' + item.name + '“ archivieren? Sie lässt sich jederzeit wiederherstellen.'" @archive="archive" @restore="restore">
        <router-link class="btn" :to="'/fragen/neu?schnittstelle=' + item.id"><ui-icon name="plus" />Frage erfassen</router-link>
      </detail-actions>
    </ui-page-head>
    <div v-if="item.hints.length && !item.archived_at" class="card">
      <h2>Noch offen</h2>
      <p class="muted small">Empfohlene Angaben und offene Punkte. Speichern geht auch ohne sie.</p>
      <ui-hints :list="item.hints" />
      <p><router-link class="btn btn-sm" :to="'/schnittstellen/' + item.id + '/bearbeiten'"><ui-icon name="edit" />Jetzt ergänzen</router-link></p>
    </div>
    <div v-if="item.spec_status === 'eingefroren'" class="callout" role="note"><ui-icon name="shield" /> Spezifikation eingefroren: Änderungen nur per genehmigtem Änderungsantrag (CR).</div>
    <div class="grid grid-2">
      <div class="card">
        <h2>Stand</h2>
        <dl class="kv">
          <dt>Anbieter (liefert)</dt><dd>{{ item.provider || '–' }}</dd>
          <dt>Konsument (nutzt)</dt><dd>{{ item.consumer || '–' }}</dd>
          <dt>Typ</dt><dd>{{ item.kind || '–' }}</dd>
          <dt>Spezifikation</dt><dd>{{ item.spec_link || '–' }}<template v-if="item.spec_version"> (Version {{ item.spec_version }})</template></dd>
          <dt>Status Spezifikation</dt><dd><ui-status v-if="item.archived_at || item.spec_status === 'eingefroren'" :value="item.spec_status" /><ui-status-select v-else :value="item.spec_status" :options="specStatuses" label="Spezifikationsstatus ändern" @change="setSpec" /></dd>
          <dt>Status Umsetzung</dt><dd><ui-status v-if="item.archived_at" :value="item.impl_status" /><ui-status-select v-else :value="item.impl_status" :options="implStatuses" label="Umsetzungsstatus ändern" @change="setImpl" /></dd>
          <dt>Testbar ab</dt><dd>{{ $date(item.testable_from) || '–' }}</dd>
          <dt>Ampel</dt><dd><ui-ampel :value="item.ampel.value" :manual="item.ampel.manual" /><div v-if="item.ampel.reason" class="small muted">{{ item.ampel.manual ? 'Begründung: ' : 'Grund: ' }}{{ item.ampel.reason }}</div></dd>
          <dt>Verantwortlich</dt><dd>{{ item.responsible || '–' }}</dd>
          <dt>Abgestimmt</dt><dd><template v-if="item.agreed_on">{{ $date(item.agreed_on) }}<template v-if="item.agreed_by"> von {{ item.agreed_by }}</template></template><template v-else>–</template></dd>
        </dl>
      </div>
      <div class="card">
        <h2>Steckbrief</h2>
        <dl class="kv">
          <dt>Zweck</dt><dd>{{ item.purpose || '–' }}</dd>
          <dt>Protokoll / Format</dt><dd>{{ item.protocol || '–' }}</dd>
          <dt>Authentifizierung</dt><dd>{{ item.auth || '–' }}</dd>
          <dt>Datenvolumen / Last</dt><dd>{{ item.load_info || '–' }}</dd>
          <dt>Fehlerverhalten</dt><dd>{{ item.error_behavior || '–' }}</dd>
          <dt>Testumgebung / Mock</dt><dd>{{ item.test_env || '–' }}</dd>
          <dt>Sicherheit</dt><dd>{{ item.security || '–' }}</dd>
          <dt>Datenschutz</dt><dd>{{ item.privacy || '–' }}</dd>
          <dt>Ansprechpartner</dt><dd>{{ item.contacts || '–' }}</dd>
          <dt>Änderungsprozess</dt><dd>{{ item.change_process || '–' }}</dd>
        </dl>
        <template v-if="item.notes"><h3 class="card-sub">Notizen</h3><ref-text :text="item.notes" /></template>
      </div>
    </div>
    <div class="card" id="fragen">
      <h2>Schnittstellenfragen</h2>
      <div v-if="questionRows.length" class="table-wrap"><table class="table compact">
        <thead><tr><th>Nr.</th><th>Frage</th><th>An wen</th><th>Bis</th><th>Status</th></tr></thead>
        <tbody>
          <tr v-for="q in questionRows" :key="q.id"><td class="code">{{ q.code }}</td><td><router-link :to="'/fragen/' + q.id">{{ trunc(q.question, 120) }}</router-link></td><td>{{ q.addressee || '–' }}</td>
            <td class="nowrap">{{ $date(q.due_date) || '–' }}<div v-if="q.overdue"><ui-overdue flag /></div></td><td><ui-status :value="q.status" /></td></tr>
        </tbody>
      </table></div>
      <p v-else class="muted">Keine Fragen zu dieser Schnittstelle.</p>
    </div>
    <refs-panel type="interface" :id="item.id" :readonly="Boolean(item.archived_at)" />
    <history-panel type="interface" :id="item.id" />
    </template>`,
};

export const InterfaceForm = registerForm({
  base: '/schnittstellen',
  crumb: 'Schnittstellen',
  label: 'Schnittstelle',
  newTitle: 'Neue Schnittstelle',
  // CR-ID nur bei eingefrorener Spezifikation
  form: (vm) =>
    FORMS['schnittstellen/form'].map((g) => ({
      ...g,
      fields: g.fields.filter(
        (f) => f.name !== 'change_ref' || vm.item?.spec_status === 'eingefroren',
      ),
    })),
  help: 'schnittstellen',
  gap: 'schnittstellen',
  register: I.register,
  fields: I.FIELDS,
  schema: I.schema,
  rec: (values) => flags(I.recommendedFor(values.spec_status)),
  defaults: () => ({ spec_status: 'Entwurf', impl_status: 'offen' }),
  toValues: (item) => ({
    ...Object.fromEntries(I.FIELDS.map((k) => [k, item[k] == null ? '' : String(item[k])])),
    change_ref: '',
  }),
  options: () => ({
    personOptions: SH.options(store),
    specOptions: toOptions(I.SPEC_STATUSES),
    implOptions: toOptions(I.IMPL_STATUSES),
    ampelOptions: AMPEL_OPTIONS,
  }),
  validate: (data, item) => I.validate(data) || (item ? I.checkFrozen(store, item, data) : null),
  save: (data, item) => {
    if (item) {
      I.update(store, item.id, data);
      return item.id;
    }
    return I.create(store, data);
  },
  msg: { created: 'Schnittstelle angelegt.', saved: 'Schnittstelle gespeichert.' },
});

// ---------- Fragen ----------
export const QuestionList = {
  components: { Tabs },
  mixins: [queryFilters(['q', 'status', 'schnittstelle', 'archiv'])],
  data: () => ({ statuses: I.Q_STATUSES }),
  computed: {
    rows() {
      const q = this.$route.query;
      return I.listQuestions(store, store.today(), {
        q: this.f.q,
        status: this.f.status,
        interfaceId: this.f.schnittstelle,
        archived: this.f.archiv === '1',
        sort: q.sort,
        dir: q.dir,
      });
    },
    total() {
      return store.active('interface_questions').length;
    },
    interfaceOptions() {
      return I.interfaceOptions(store);
    },
  },
  methods: {
    hintCount,
    trunc,
    setStatus(q, s) {
      I.questions.setStatus(store, q.id, s);
    },
  },
  template: /*html*/ `
    <ui-page-head kicker="Steuerung" title="Schnittstellenfragen" sub="Offene Fragen an Anbieter oder Konsumenten, mit Frist und Antwort.">
      <router-link class="btn btn-primary" to="/fragen/neu"><ui-icon name="plus" />Neue Frage</router-link>
    </ui-page-head>
    <tabs active="fragen" />
    <module-help topic="schnittstellen" variant="question" />
    <div class="card">
      <div class="filters">
        <div class="field"><label for="f-q">Suche</label><input id="f-q" type="search" v-model="f.q" placeholder="Nr., Frage, Adressat …"></div>
        <div class="field"><label for="f-status">Status</label>
          <select id="f-status" v-model="f.status"><option value="">offene</option><option value="alle">alle</option><option v-for="s in statuses" :key="s" :value="s">{{ s }}</option></select></div>
        <div class="field"><label for="f-schnittstelle">Schnittstelle</label>
          <select id="f-schnittstelle" v-model="f.schnittstelle"><option value="">alle</option><option v-for="o in interfaceOptions" :key="o.value" :value="o.value">{{ o.label }}</option></select></div>
        <div class="field"><label for="f-archiv">Anzeige</label>
          <select id="f-archiv" v-model="f.archiv"><option value="">aktive</option><option value="1">Archiv</option></select></div>
        <button v-if="filtered" class="btn btn-quiet" type="button" @click="resetFilters">Zurücksetzen</button>
      </div>
      <div v-if="rows.length" class="table-wrap"><table class="table compact">
        <thead><tr><sort-th label="Nr." k="code" def="due" /><sort-th label="Frage" k="question" def="due" /><sort-th label="Schnittstelle" k="interface" def="due" /><th>An wen</th><sort-th label="Bis" k="due" def="due" /><sort-th label="Status" k="status" def="due" /></tr></thead>
        <tbody>
          <tr v-for="q in rows" :key="q.id" :class="{ 'row-archived': q.archived_at }">
            <td class="code">{{ q.code }}</td>
            <td class="col-title"><router-link :to="'/fragen/' + q.id"><strong>{{ trunc(q.question, 140) }}</strong></router-link>
              <div v-if="q.answer" class="small muted">→ {{ trunc(q.answer, 110) }}</div>
              <div v-if="q.hints.length" class="small muted" :title="q.hints.join(' ')"><ui-icon name="alert" /> {{ hintCount(q.hints.length) }}</div></td>
            <td><router-link v-if="q.interface_id" :to="'/schnittstellen/' + q.interface_id">{{ q.interfaceCode }}</router-link><template v-else>–</template></td>
            <td>{{ q.addressee || '–' }}</td>
            <td class="nowrap">{{ $date(q.due_date) || '–' }}<div v-if="q.overdue"><ui-overdue flag /></div></td>
            <td><ui-status v-if="q.archived_at" :value="q.status" /><ui-status-select v-else :value="q.status" :options="statuses" :label="'Status von ' + q.code" @change="setStatus(q, $event)" /></td>
          </tr>
        </tbody>
      </table></div>
      <p v-else-if="f.archiv" class="muted">Keine archivierten Fragen.</p>
      <ui-empty v-else-if="total === 0" icon="plug" title="Noch keine Schnittstellenfragen"><p>Halten Sie offene Fragen zu Schnittstellen fest, zum Beispiel „Welche Felder liefert die ERP-API für Kundenstammdaten?“ mit Adressat und Frist.</p><p><router-link class="btn btn-primary" to="/fragen/neu">Erste Frage erfassen</router-link></p></ui-empty>
      <p v-else class="muted">Keine Fragen für diese Auswahl.</p>
    </div>`,
};

export const QuestionShow = {
  data: () => ({ statuses: I.Q_STATUSES }),
  computed: {
    item() {
      return I.getQuestion(store, Number(this.$route.params.id), store.today());
    },
  },
  methods: {
    setStatus(s) {
      I.questions.setStatus(store, this.item.id, s);
    },
    archive() {
      I.questions.setArchived(store, this.item.id, true);
      toast('Frage archiviert.');
      this.$router.push('/fragen');
    },
    restore() {
      I.questions.setArchived(store, this.item.id, false);
      toast('Frage wiederhergestellt.');
    },
  },
  template: /*html*/ `
    <not-found v-if="!item" />
    <template v-else>
    <ui-page-head :title="item.question.length > 120 ? item.question.slice(0, 119) + '…' : item.question" :code="item.code">
      <template #crumbs><router-link to="/fragen">Schnittstellenfragen</router-link> › {{ item.code }}</template>
      <template #title><ui-badge v-if="item.archived_at" tone="muted" icon="archive" label="archiviert" /></template>
      <detail-actions :archived="Boolean(item.archived_at)" :edit-to="'/fragen/' + item.id + '/bearbeiten'" :archive-text="'Frage „' + item.code + '“ archivieren? Sie lässt sich jederzeit wiederherstellen.'" @archive="archive" @restore="restore" />
    </ui-page-head>
    <hints-card v-if="!item.archived_at" :hints="item.hints" :edit-to="'/fragen/' + item.id + '/bearbeiten'" />
    <div class="grid grid-2">
      <div class="card">
        <h2>Stand</h2>
        <dl class="kv">
          <dt>Schnittstelle</dt><dd><router-link v-if="item.interface_id" :to="'/schnittstellen/' + item.interface_id">{{ item.interfaceCode }} {{ item.interfaceName }}</router-link><template v-else>–</template></dd>
          <dt>Status</dt><dd><ui-status v-if="item.archived_at" :value="item.status" /><ui-status-select v-else :value="item.status" :options="statuses" @change="setStatus" /></dd>
          <dt>An wen</dt><dd>{{ item.addressee || '–' }}</dd>
          <dt>Bis</dt><dd>{{ $date(item.due_date) || '–' }} <ui-overdue :flag="item.overdue" /></dd>
        </dl>
      </div>
      <div class="card">
        <h2>Frage</h2>
        <ref-text :text="item.question" />
        <h3 class="card-sub">Antwort</h3>
        <ref-text v-if="item.answer" :text="item.answer" />
        <p v-else class="muted">Noch keine Antwort.</p>
      </div>
    </div>
    <refs-panel type="interface_question" :id="item.id" :readonly="Boolean(item.archived_at)" />
    <history-panel type="interface_question" :id="item.id" />
    </template>`,
};

export const QuestionForm = registerForm({
  base: '/fragen',
  crumb: 'Schnittstellenfragen',
  label: 'Schnittstellenfrage',
  newTitle: 'Neue Schnittstellenfrage',
  form: 'fragen/form',
  help: 'schnittstellen',
  helpVariant: () => 'question',
  gap: 'schnittstellen',
  register: I.questions,
  fields: I.Q_FIELDS,
  schema: I.questionSchema,
  rec: (values) => flags(I.Q_RECOMMENDED[values.status] || {}),
  defaults: (vm) => ({
    status: 'offen',
    interface_id: String(vm.$route.query.schnittstelle || ''),
  }),
  options: () => ({
    interfaceOptions: [{ value: '', label: '– keine –' }, ...I.interfaceOptions(store)],
    statusOptions: toOptions(I.Q_STATUSES),
  }),
  validate: (d) => {
    const e = I.checkInterface(store, d.interface_id);
    return e ? { interface_id: e } : null;
  },
  msg: { created: 'Frage erfasst.', saved: 'Frage gespeichert.' },
});

export const routes = [
  { path: '/schnittstellen', component: InterfaceList, meta: { title: 'Schnittstellen' } },
  { path: '/schnittstellen/neu', component: InterfaceForm, meta: { title: 'Neue Schnittstelle' } },
  { path: '/schnittstellen/:id(\\d+)', component: InterfaceShow, meta: { title: 'Schnittstelle' } },
  {
    path: '/schnittstellen/:id(\\d+)/bearbeiten',
    component: InterfaceForm,
    meta: { title: 'Schnittstelle bearbeiten' },
  },
  { path: '/fragen', component: QuestionList, meta: { title: 'Schnittstellenfragen' } },
  { path: '/fragen/neu', component: QuestionForm, meta: { title: 'Neue Schnittstellenfrage' } },
  { path: '/fragen/:id(\\d+)', component: QuestionShow, meta: { title: 'Schnittstellenfrage' } },
  {
    path: '/fragen/:id(\\d+)/bearbeiten',
    component: QuestionForm,
    meta: { title: 'Schnittstellenfrage bearbeiten' },
  },
];
