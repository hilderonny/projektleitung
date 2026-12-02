// Kommunikationsplan: Regeltermine, Berichtswesen, Kommunikation je Stakeholder
import { store, readyPaths } from '../context.mjs';
import { toast } from '../ui/components.mjs';
import { queryFilters } from '../ui/register.mjs';
import { registerForm } from '../ui/registerform.mjs';
import { parseForm } from '../lib/validate.mjs';
import { flags } from '../lib/options.mjs';
import * as CO from '../logic/comm.mjs';
import * as SH from '../logic/stakeholders.mjs';
import { FORMS } from '../forms.mjs';

readyPaths.add('/kommunikation/termine');
readyPaths.add('/kommunikation/berichte');

const hintCount = (n) => `${n} ${n === 1 ? 'Hinweis' : 'Hinweise'}`;
const trunc = (s, n) => (s && s.length > n ? s.slice(0, n - 1) + '…' : s);

export const ReportBadge = {
  props: { d: Object },
  template: /*html*/ `
    <ui-badge v-if="d.state === 'ueberfaellig'" tone="danger" icon="alert" label="überfällig" />
    <ui-badge v-else-if="d.state === 'bald'" tone="warn" icon="clock" label="bald fällig" />
    <ui-badge v-else-if="d.state === 'ok'" tone="ok" icon="check-circle" label="im Plan" />
    <ui-badge v-else tone="muted" icon="minus" label="kein Rhythmus" />`,
};

// Kopf mit Reitern und Hinweis auf fällige Berichte
const CommHead = {
  props: { active: String },
  computed: {
    due() {
      return CO.dueReports(store, store.today());
    },
    gapCount() {
      return CO.stakeholderGapCount(store);
    },
    tabs() {
      return [
        { to: '/kommunikation/termine', label: 'Regeltermine', key: 'termine' },
        {
          to: '/kommunikation/berichte',
          label: 'Berichtswesen' + (this.due.length ? ` (${this.due.length} fällig)` : ''),
          key: 'berichte',
        },
        {
          to: '/kommunikation/stakeholder',
          label: 'Je Stakeholder' + (this.gapCount ? ` (${this.gapCount} mit Lücken)` : ''),
          key: 'stakeholder',
        },
      ];
    },
  },
  template: /*html*/ `
    <ui-page-head kicker="Verlauf" title="Kommunikationsplan" sub="Wer erfährt was, wann, von wem und auf welchem Weg?">
      <router-link v-if="active === 'termine'" class="btn btn-primary" to="/kommunikation/termine/neu"><ui-icon name="plus" />Neuer Regeltermin</router-link>
      <router-link v-if="active === 'berichte'" class="btn btn-primary" to="/kommunikation/berichte/neu"><ui-icon name="plus" />Neuer Bericht</router-link>
    </ui-page-head>
    <ui-tabs :items="tabs" :active="active" />
    <div v-if="due.length" class="callout callout-flex callout-warn" role="note"><ui-icon name="alert" /><div><strong>{{ due.length === 1 ? 'Ein Bericht ist' : due.length + ' Berichte sind' }} fällig:</strong>
      <template v-for="(r, i) in due" :key="r.id"><router-link :to="'/kommunikation/berichte/' + r.id">{{ r.title }}</router-link> ({{ r.due.text }})<template v-if="i < due.length - 1">, </template></template>.</div></div>`,
};

// ---------- Regeltermine ----------
export const EventList = {
  components: { CommHead },
  mixins: [queryFilters(['q', 'archiv'])],
  computed: {
    rows() {
      const q = this.$route.query;
      return CO.listEvents(store, {
        q: this.f.q,
        archived: this.f.archiv === '1',
        sort: q.sort,
        dir: q.dir,
      });
    },
    total() {
      return store.active('comm_events').length;
    },
  },
  methods: { hintCount, trunc },
  template: /*html*/ `
    <comm-head active="termine" />
    <module-help topic="kommunikation" />
    <div class="card">
      <div class="filters">
        <div class="field"><label for="f-q">Suche</label><input id="f-q" type="search" v-model="f.q" placeholder="ID, Termin, Teilnehmer …"></div>
        <div class="field"><label for="f-archiv">Anzeige</label>
          <select id="f-archiv" v-model="f.archiv"><option value="">aktive</option><option value="1">Archiv</option></select></div>
        <button v-if="filtered" class="btn btn-quiet" type="button" @click="resetFilters">Zurücksetzen</button>
      </div>
      <div v-if="rows.length" class="table-wrap"><table class="table compact">
        <thead><tr><sort-th label="ID" k="code" def="code" /><sort-th label="Termin" k="title" def="code" /><sort-th label="Rhythmus" k="rhythm" def="code" /><th scope="col">Teilnehmer</th><th scope="col">Leitung / Protokoll</th><sort-th label="Zuletzt" k="last" def="code" /><th scope="col"><span class="visually-hidden">Aktion</span></th></tr></thead>
        <tbody>
          <tr v-for="e in rows" :key="e.id" :class="{ 'row-archived': e.archived_at }">
            <td class="code">{{ e.code }}</td>
            <td><router-link :to="'/kommunikation/termine/' + e.id"><strong>{{ e.title }}</strong></router-link>
              <div v-if="e.purpose" class="small muted">{{ trunc(e.purpose, 100) }}</div>
              <div v-if="e.hints.length" class="small muted" :title="e.hints.join(' ')"><ui-icon name="alert" /> {{ hintCount(e.hints.length) }}</div></td>
            <td>{{ e.rhythm || '–' }}<div v-if="e.duration_min" class="small muted">{{ e.duration_min }} Min.</div></td>
            <td>{{ trunc(e.participants, 60) || '–' }}</td>
            <td>{{ e.leader || '–' }}<div v-if="e.recorder" class="small muted">Protokoll: {{ e.recorder }}</div></td>
            <td class="nowrap">{{ $date(e.lastMeeting) || '–' }}</td>
            <td class="nowrap"><router-link v-if="!e.archived_at" class="btn btn-quiet btn-sm" :to="'/besprechungen/neu?termin=' + e.id"><ui-icon name="plus" /><span>Protokoll</span></router-link></td>
          </tr>
        </tbody>
      </table></div>
      <p v-else-if="f.archiv" class="muted">Keine archivierten Regeltermine.</p>
      <ui-empty v-else-if="total === 0" icon="calendar" title="Noch keine Regeltermine">
        <p>Legen Sie die festen Termine fest, zum Beispiel „Teambesprechung: wöchentlich montags, 30 Min., Kernteam, Status, Blocker, Prioritäten“ oder „Lenkungskreis: alle 4 Wochen, Auftraggeber entscheidet“.</p>
        <p><router-link class="btn btn-primary" to="/kommunikation/termine/neu">Ersten Regeltermin anlegen</router-link></p>
      </ui-empty>
      <p v-else class="muted">Keine Regeltermine für diese Auswahl.</p>
    </div>`,
};

export const EventShow = {
  computed: {
    item() {
      return CO.getEvent(store, Number(this.$route.params.id));
    },
  },
  methods: {
    archive() {
      CO.events.setArchived(store, this.item.id, true);
      toast('Regeltermin archiviert.');
      this.$router.push('/kommunikation/termine');
    },
    restore() {
      CO.events.setArchived(store, this.item.id, false);
      toast('Regeltermin wiederhergestellt.');
    },
  },
  template: /*html*/ `
    <not-found v-if="!item" />
    <template v-else>
    <ui-page-head :title="item.title" :code="item.code">
      <template #crumbs><router-link to="/kommunikation/termine">Kommunikationsplan</router-link> › {{ item.code }}</template>
      <template #title><ui-badge v-if="item.archived_at" tone="muted" icon="archive" label="archiviert" /></template>
      <detail-actions :archived="Boolean(item.archived_at)" :edit-to="'/kommunikation/termine/' + item.id + '/bearbeiten'" :archive-text="'Regeltermin „' + item.code + ' ' + item.title + '“ archivieren? Er lässt sich jederzeit wiederherstellen.'" @archive="archive" @restore="restore">
        <router-link class="btn" :to="'/besprechungen/neu?termin=' + item.id"><ui-icon name="plus" />Protokoll anlegen</router-link>
      </detail-actions>
    </ui-page-head>
    <hints-card v-if="!item.archived_at" :hints="item.hints" :edit-to="'/kommunikation/termine/' + item.id + '/bearbeiten'" />
    <div class="card">
      <dl class="kv">
        <dt>Rhythmus</dt><dd>{{ item.rhythm || '–' }}<template v-if="item.duration_min">, {{ item.duration_min }} Min.</template></dd>
        <dt>Teilnehmer</dt><dd class="prewrap">{{ item.participants || '–' }}</dd>
        <dt>Ziel / Agenda</dt><dd class="prewrap">{{ item.purpose || '–' }}</dd>
        <dt>Leitung</dt><dd>{{ item.leader || '–' }}</dd>
        <dt>Protokoll</dt><dd>{{ item.recorder || '–' }}</dd>
        <dt>Ablage</dt><dd>{{ item.storage || '–' }}</dd>
        <dt>Zuletzt abgehalten</dt><dd><template v-if="item.lastMeeting">{{ $date(item.lastMeeting) }} ({{ item.meetingCount }} {{ item.meetingCount === 1 ? 'Protokoll' : 'Protokolle' }}, <router-link :to="'/besprechungen?termin=' + item.id">anzeigen</router-link>)</template><template v-else>noch kein Protokoll</template></dd>
      </dl>
    </div>
    <refs-panel type="comm_event" :id="item.id" :readonly="Boolean(item.archived_at)" />
    <history-panel type="comm_event" :id="item.id" />
    </template>`,
};

export const EventForm = registerForm({
  base: '/kommunikation/termine',
  crumb: 'Kommunikationsplan',
  label: 'Regeltermin',
  newTitle: 'Neuer Regeltermin',
  form: 'kommunikation/termine/form',
  help: 'kommunikation',
  gap: 'kommunikation',
  register: CO.events,
  fields: CO.EVENT_FIELDS,
  schema: CO.eventSchema,
  rec: flags(CO.RECOMMENDED.event),
  options: () => ({ rhythmOptions: CO.rhythmOptions }),
  msg: { created: 'Regeltermin angelegt.', saved: 'Regeltermin gespeichert.' },
});

// ---------- Berichte ----------
export const ReportList = {
  components: { CommHead, ReportBadge },
  mixins: [queryFilters(['q', 'sicht', 'archiv'])],
  computed: {
    rows() {
      const q = this.$route.query;
      return CO.listReports(store, store.today(), {
        q: this.f.q,
        view: this.f.sicht,
        archived: this.f.archiv === '1',
        sort: q.sort,
        dir: q.dir,
      });
    },
    total() {
      return store.active('comm_reports').length;
    },
  },
  methods: {
    hintCount,
    trunc,
    sent(r) {
      CO.markSent(store, r.id, store.today());
      toast(`${r.code} als versendet vermerkt.`);
    },
  },
  template: /*html*/ `
    <comm-head active="berichte" />
    <module-help topic="kommunikation" variant="report" />
    <div class="card">
      <div class="filters">
        <div class="field"><label for="f-q">Suche</label><input id="f-q" type="search" v-model="f.q" placeholder="ID, Bericht, Empfänger …"></div>
        <div class="field"><label for="f-sicht">Anzeige</label>
          <select id="f-sicht" v-model="f.sicht"><option value="">alle</option><option value="faellig">nur fällige</option></select></div>
        <div class="field"><label for="f-archiv">Bestand</label>
          <select id="f-archiv" v-model="f.archiv"><option value="">aktive</option><option value="1">Archiv</option></select></div>
        <button v-if="filtered" class="btn btn-quiet" type="button" @click="resetFilters">Zurücksetzen</button>
      </div>
      <div v-if="rows.length" class="table-wrap"><table class="table compact">
        <thead><tr><sort-th label="ID" k="code" def="due" /><sort-th label="Bericht" k="title" def="due" /><th scope="col">Empfänger</th><th scope="col">Rhythmus</th><th scope="col">Von</th><sort-th label="Zuletzt versendet" k="last" def="due" /><sort-th label="Nächster Versand" k="due" def="due" /><th scope="col"><span class="visually-hidden">Aktion</span></th></tr></thead>
        <tbody>
          <tr v-for="r in rows" :key="r.id" :class="{ 'row-archived': r.archived_at }">
            <td class="code">{{ r.code }}</td>
            <td><router-link :to="'/kommunikation/berichte/' + r.id"><strong>{{ r.title }}</strong></router-link>
              <div v-if="r.hints.length" class="small muted" :title="r.hints.join(' ')"><ui-icon name="alert" /> {{ hintCount(r.hints.length) }}</div></td>
            <td>{{ trunc(r.recipients, 60) || '–' }}</td>
            <td>{{ r.rhythm || '–' }}<div v-if="r.interval_days" class="small muted">alle {{ r.interval_days }} Tage</div></td>
            <td>{{ r.sender || '–' }}</td>
            <td class="nowrap">{{ $date(r.last_sent) || 'noch nie' }}</td>
            <td><report-badge :d="r.due" /><div v-if="r.due.dueDate" class="small muted">{{ r.due.text }}</div></td>
            <td class="nowrap"><button v-if="!r.archived_at" class="btn btn-quiet btn-sm" type="button" :aria-label="r.code + ' jetzt als versendet vermerken'" @click="sent(r)"><ui-icon name="check-circle" /><span>Versendet</span></button></td>
          </tr>
        </tbody>
      </table></div>
      <p v-else-if="f.archiv" class="muted">Keine archivierten Berichte.</p>
      <ui-empty v-else-if="total === 0" icon="file" title="Noch keine Berichte">
        <p>Legen Sie fest, welche Berichte regelmäßig erscheinen, zum Beispiel „Statusbericht an Auftraggeber und Lenkungskreis, alle 4 Wochen, von der Projektleitung“.</p>
        <p><router-link class="btn btn-primary" to="/kommunikation/berichte/neu">Ersten Bericht anlegen</router-link></p>
      </ui-empty>
      <p v-else class="muted">Keine Berichte für diese Auswahl.</p>
    </div>`,
};

export const ReportShow = {
  components: { ReportBadge },
  computed: {
    item() {
      return CO.getReport(store, Number(this.$route.params.id), store.today());
    },
  },
  methods: {
    sent() {
      CO.markSent(store, this.item.id, store.today());
      toast('Als versendet vermerkt.');
    },
    archive() {
      CO.reports.setArchived(store, this.item.id, true);
      toast('Bericht archiviert.');
      this.$router.push('/kommunikation/berichte');
    },
    restore() {
      CO.reports.setArchived(store, this.item.id, false);
      toast('Bericht wiederhergestellt.');
    },
  },
  template: /*html*/ `
    <not-found v-if="!item" />
    <template v-else>
    <ui-page-head :title="item.title" :code="item.code">
      <template #crumbs><router-link to="/kommunikation/berichte">Berichtswesen</router-link> › {{ item.code }}</template>
      <template #title><ui-badge v-if="item.archived_at" tone="muted" icon="archive" label="archiviert" /></template>
      <detail-actions :archived="Boolean(item.archived_at)" :edit-to="'/kommunikation/berichte/' + item.id + '/bearbeiten'" :archive-text="'Bericht „' + item.code + ' ' + item.title + '“ archivieren? Er lässt sich jederzeit wiederherstellen.'" @archive="archive" @restore="restore">
        <button class="btn btn-sm" type="button" @click="sent"><ui-icon name="check-circle" /><span>Jetzt versendet</span></button>
      </detail-actions>
    </ui-page-head>
    <hints-card v-if="!item.archived_at" :hints="item.hints" :edit-to="'/kommunikation/berichte/' + item.id + '/bearbeiten'" />
    <div class="card">
      <dl class="kv">
        <dt>Nächster Versand</dt><dd><report-badge :d="item.due" /> <span class="small muted">{{ item.due.text }}</span></dd>
        <dt>Zuletzt versendet</dt><dd>{{ $date(item.last_sent) || 'noch nie' }}</dd>
        <dt>Rhythmus</dt><dd>{{ item.rhythm || '–' }}<span v-if="item.intervalDays" class="small muted"> (alle {{ item.intervalDays }} Tage<template v-if="item.interval_days">, überschrieben</template>)</span></dd>
        <dt>Empfänger</dt><dd class="prewrap">{{ item.recipients || '–' }}</dd>
        <dt>Von</dt><dd>{{ item.sender || '–' }}</dd>
        <dt>Format</dt><dd>{{ item.format || '–' }}</dd>
        <dt>Vorlage</dt><dd>{{ item.template || '–' }}</dd>
      </dl>
    </div>
    <refs-panel type="comm_report" :id="item.id" :readonly="Boolean(item.archived_at)" />
    <history-panel type="comm_report" :id="item.id" />
    </template>`,
};

export const ReportForm = registerForm({
  base: '/kommunikation/berichte',
  crumb: 'Berichtswesen',
  label: 'Bericht',
  newTitle: 'Neuer Bericht',
  form: 'kommunikation/berichte/form',
  help: 'kommunikation',
  helpVariant: () => 'report',
  gap: 'kommunikation',
  register: CO.reports,
  fields: CO.REPORT_FIELDS,
  schema: CO.reportSchema,
  rec: flags(CO.RECOMMENDED.report),
  options: () => ({ rhythmOptions: CO.rhythmOptions, personOptions: SH.options(store) }),
  validate: (d) => {
    const e = CO.checkSender(store, d.sender_id);
    return e ? { sender_id: e } : null;
  },
  msg: { created: 'Bericht angelegt.', saved: 'Bericht gespeichert.' },
});

// ---------- Je Stakeholder ----------
export const StakeholderCommList = {
  components: { CommHead },
  mixins: [queryFilters(['q', 'luecken'])],
  computed: {
    rows() {
      return CO.listStakeholders(store, { q: this.f.q, onlyGaps: this.f.luecken === '1' });
    },
    totalStakeholders() {
      return store.active('stakeholders').length;
    },
  },
  methods: { hintCount, trunc },
  template: /*html*/ `
    <comm-head active="stakeholder" />
    <module-help topic="kommunikation" variant="stakeholder" />
    <div class="card">
      <div class="filters">
        <div class="field"><label for="f-q">Suche</label><input id="f-q" type="search" v-model="f.q" placeholder="Name, Kanal, Info-Bedarf …"></div>
        <div class="field"><label for="f-luecken">Anzeige</label>
          <select id="f-luecken" v-model="f.luecken"><option value="">alle</option><option value="1">nur mit Lücken</option></select></div>
        <button v-if="filtered" class="btn btn-quiet" type="button" @click="resetFilters">Zurücksetzen</button>
      </div>
      <div v-if="rows.length" class="table-wrap"><table class="table compact">
        <thead><tr><th scope="col">Stakeholder</th><th scope="col">Info-Bedarf</th><th scope="col">Kanal</th><th scope="col">Rhythmus</th><th scope="col">Verantwortlich</th><th scope="col"><span class="visually-hidden">Aktion</span></th></tr></thead>
        <tbody>
          <tr v-for="r in rows" :key="r.stakeholder.id">
            <td><router-link :to="'/stakeholder/' + r.stakeholder.id"><span class="code">{{ r.stakeholder.code }}</span> <strong>{{ r.label }}</strong></router-link>
              <div v-if="r.hints.length" class="small muted" :title="r.hints.join(' ')"><ui-icon name="alert" /> {{ hintCount(r.hints.length) }}</div></td>
            <td>{{ (r.comm && trunc(r.comm.info_need, 80)) || '–' }}</td>
            <td>{{ (r.comm && r.comm.channel) || '–' }}</td>
            <td>{{ (r.comm && r.comm.rhythm) || '–' }}</td>
            <td>{{ r.responsible || '–' }}</td>
            <td class="nowrap"><router-link class="btn btn-quiet btn-sm" :to="'/kommunikation/stakeholder/' + r.stakeholder.id"><ui-icon name="edit" /><span>{{ r.comm ? 'Bearbeiten' : 'Festlegen' }}</span></router-link></td>
          </tr>
        </tbody>
      </table></div>
      <ui-empty v-else-if="totalStakeholders === 0" icon="users" title="Noch keine Stakeholder">
        <p>Legen Sie zuerst die Beteiligten an. Danach legen Sie hier für jeden fest, wie er informiert wird, zum Beispiel „Auftraggeber: Status, Entscheidungsbedarf, Risiken · persönlich + Bericht · alle 2 Wochen · Projektleitung“.</p>
        <p><router-link class="btn btn-primary" to="/stakeholder/neu">Ersten Stakeholder anlegen</router-link></p>
      </ui-empty>
      <p v-else class="muted">Kein Stakeholder passt zur Auswahl.</p>
    </div>`,
};

export const StakeholderCommForm = {
  data() {
    const row = CO.getStakeholderComm(store, Number(this.$route.params.id));
    const c = row?.comm || {};
    return {
      row,
      values: {
        info_need: c.info_need || '',
        channel: c.channel || '',
        rhythm: c.rhythm || '',
        responsible_id: c.responsible_id ? String(c.responsible_id) : '',
      },
      errors: {},
      groups: FORMS['kommunikation/stakeholder/form'],
      rec: flags(CO.RECOMMENDED.stakeholder),
      options: { personOptions: SH.options(store) },
    };
  },
  methods: {
    save() {
      const { data, errors } = parseForm(CO.stakeholderCommSchema, this.values);
      const extra =
        data && CO.checkSender(store, data.responsible_id)
          ? { responsible_id: 'Diese Person gibt es nicht.' }
          : null;
      this.errors = { ...errors, ...extra };
      if (errors || extra) return;
      CO.saveStakeholderComm(store, this.row.stakeholder.id, data);
      toast('Kommunikation gespeichert.');
      this.$router.push('/kommunikation/stakeholder');
    },
  },
  template: /*html*/ `
    <not-found v-if="!row" />
    <template v-else>
    <ui-page-head :title="'Kommunikation: ' + row.label" :code="row.stakeholder.code" sub="Was braucht diese Person, wann und auf welchem Weg?">
      <template #crumbs><router-link to="/kommunikation/stakeholder">Kommunikationsplan</router-link> › {{ row.stakeholder.code }}</template>
    </ui-page-head>
    <module-help topic="kommunikation" variant="stakeholder" />
    <form-shell :errors="errors" cancel-to="/kommunikation/stakeholder" gap-module="kommunikation" @submit="save">
      <form-cards :groups="groups" :values="values" :errors="errors" :rec="rec" :options="options" />
    </form-shell>
    <history-panel type="stakeholder" :id="row.stakeholder.id" />
    </template>`,
};

export const routes = [
  { path: '/kommunikation', redirect: '/kommunikation/termine' },
  { path: '/kommunikation/termine', component: EventList, meta: { title: 'Kommunikationsplan' } },
  {
    path: '/kommunikation/termine/neu',
    component: EventForm,
    meta: { title: 'Neuer Regeltermin' },
  },
  {
    path: '/kommunikation/termine/:id(\\d+)',
    component: EventShow,
    meta: { title: 'Regeltermin' },
  },
  {
    path: '/kommunikation/termine/:id(\\d+)/bearbeiten',
    component: EventForm,
    meta: { title: 'Regeltermin bearbeiten' },
  },
  { path: '/kommunikation/berichte', component: ReportList, meta: { title: 'Berichtswesen' } },
  { path: '/kommunikation/berichte/neu', component: ReportForm, meta: { title: 'Neuer Bericht' } },
  { path: '/kommunikation/berichte/:id(\\d+)', component: ReportShow, meta: { title: 'Bericht' } },
  {
    path: '/kommunikation/berichte/:id(\\d+)/bearbeiten',
    component: ReportForm,
    meta: { title: 'Bericht bearbeiten' },
  },
  {
    path: '/kommunikation/stakeholder',
    component: StakeholderCommList,
    meta: { title: 'Kommunikation je Stakeholder' },
  },
  {
    path: '/kommunikation/stakeholder/:id(\\d+)',
    component: StakeholderCommForm,
    meta: { title: 'Kommunikation festlegen' },
  },
];
