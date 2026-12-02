// Stakeholder: Register, Matrix, Erwartungsmanagement, Detail, Formular
import { store, readyPaths } from '../context.mjs';
import { toast, confirmAction } from '../ui/components.mjs';
import { parseForm, toFormValues } from '../lib/validate.mjs';
import { queryFilters } from '../ui/register.mjs';
import * as SH from '../logic/stakeholders.mjs';
import { QUADRANTS } from '../logic/status.mjs';
import { FORMS } from '../forms.mjs';

readyPaths.add('/stakeholder');

export const LEVEL_OPTIONS = [
  { value: 'H', label: 'H – hoch' },
  { value: 'M', label: 'M – mittel' },
  { value: 'N', label: 'N – niedrig' },
];
export const ATTITUDE_OPTIONS = [
  { value: '+', label: '+ unterstützend' },
  { value: '0', label: '0 neutral' },
  { value: '-', label: '− skeptisch / ablehnend' },
];
const flags = (o) => Object.fromEntries(Object.keys(o).map((k) => [k, true]));

const Tabs = {
  props: { active: String },
  template: /*html*/ `<ui-tabs :active="active" :items="[
    { to: '/stakeholder', label: 'Register', key: 'register' },
    { to: '/stakeholder/matrix', label: 'Einfluss-Interesse-Matrix', key: 'matrix' },
    { to: '/stakeholder/erwartungen', label: 'Erwartungsmanagement', key: 'erwartungen' },
  ]" />`,
};

// Tabelle der Erwartungen (Detailseite und Gesamtübersicht)
const ExpectationTable = {
  props: { list: Array, showWho: Boolean },
  data: () => ({ statuses: SH.EXPECTATION_STATUS }),
  methods: {
    setStatus(e, s) {
      SH.setExpectationStatus(store, e.id, s);
    },
    async remove(e) {
      const t = e.description.length > 60 ? e.description.slice(0, 57) + '…' : e.description;
      if (
        await confirmAction(
          `Erwartung „${t}“ entfernen? Sie bleibt im Änderungsverlauf sichtbar.`,
          { label: 'Entfernen' },
        )
      )
        SH.archiveExpectation(store, e.id);
    },
  },
  template: /*html*/ `
    <div v-if="list.length" class="table-wrap"><table class="table">
      <thead><tr><th v-if="showWho">Stakeholder</th><th>Erwartung / Wunsch</th><th>Bewertung / Antwort</th><th>Status</th><th><span class="visually-hidden">Aktion</span></th></tr></thead>
      <tbody>
        <tr v-for="e in list" :key="e.id">
          <td v-if="showWho"><router-link :to="'/stakeholder/' + e.stakeholder_id">{{ e.s_label }}</router-link></td>
          <td class="prewrap">{{ e.description }}</td>
          <td class="prewrap">{{ e.response || '–' }}</td>
          <td><ui-status-select :value="e.status" :options="statuses" label="Status der Erwartung" @change="setStatus(e, $event)" /></td>
          <td class="nowrap"><button class="btn btn-quiet btn-sm" type="button" @click="remove(e)"><ui-icon name="archive" /><span>Entfernen</span></button></td>
        </tr>
      </tbody>
    </table></div>
    <p v-else class="muted">Noch keine Erwartungen erfasst. Halten Sie Wünsche fest, die Sie nicht sofort erfüllen können, und notieren Sie, was Sie geantwortet haben.</p>`,
};

export const StakeholderList = {
  components: { Tabs },
  mixins: [queryFilters(['q', 'attitude', 'quadrant', 'contact', 'archiv'])],
  data: () => ({ attitudes: ATTITUDE_OPTIONS, quadrants: Object.values(QUADRANTS) }),
  computed: {
    list() {
      const q = this.$route.query;
      return SH.list(store, store.today(), {
        ...this.f,
        archived: this.f.archiv === '1',
        sort: q.sort,
        dir: q.dir,
      });
    },
    total() {
      return store.active('stakeholders').length;
    },
  },
  template: /*html*/ `
    <ui-page-head kicker="Planung" title="Stakeholder" sub="Wer ist vom Projekt betroffen oder kann es beeinflussen? Einmal im Monat auf Aktualität prüfen.">
      <router-link class="btn btn-primary" to="/stakeholder/neu"><ui-icon name="plus" />Neuer Stakeholder</router-link>
    </ui-page-head>
    <tabs active="register" />
    <module-help topic="stakeholder" />
    <div class="card">
      <div class="filters">
        <div class="field"><label for="f-q">Suche</label><input id="f-q" type="search" v-model="f.q" placeholder="Name, Funktion, Strategie …"></div>
        <div class="field"><label for="f-attitude">Haltung</label>
          <select id="f-attitude" v-model="f.attitude"><option value="">alle</option><option v-for="o in attitudes" :key="o.value" :value="o.value">{{ o.label }}</option></select></div>
        <div class="field"><label for="f-quadrant">Matrixfeld</label>
          <select id="f-quadrant" v-model="f.quadrant"><option value="">alle</option><option v-for="q in quadrants" :key="q.key" :value="q.key">{{ q.label }}</option></select></div>
        <div class="field"><label for="f-contact">Kontakt</label>
          <select id="f-contact" v-model="f.contact"><option value="">alle</option><option value="1">nur überfällig</option></select></div>
        <div class="field"><label for="f-archiv">Anzeige</label>
          <select id="f-archiv" v-model="f.archiv"><option value="">aktive</option><option value="1">Archiv</option></select></div>
        <button v-if="filtered" class="btn btn-quiet" type="button" @click="resetFilters">Zurücksetzen</button>
      </div>
      <div v-if="list.length" class="table-wrap"><table class="table">
        <thead><tr>
          <sort-th label="ID" k="code" def="code" /><sort-th label="Name / Funktion" k="name" def="code" /><th>Rolle</th>
          <sort-th label="Einfluss" k="influence" def="code" /><sort-th label="Interesse" k="interest" def="code" /><sort-th label="Haltung" k="attitude" def="code" />
          <th>Matrixfeld</th><sort-th label="Kontakt" k="contact" def="code" />
        </tr></thead>
        <tbody>
          <tr v-for="s in list" :key="s.id" :class="{ 'row-archived': s.archived_at }">
            <td class="code">{{ s.code }}</td>
            <td><router-link :to="'/stakeholder/' + s.id"><strong>{{ s.label }}</strong></router-link><div v-if="s.name && s.function_area" class="muted small">{{ s.function_area }}</div></td>
            <td>{{ s.role }}</td>
            <td><ui-level :value="s.influence" /></td>
            <td><ui-level :value="s.interest" /></td>
            <td><ui-attitude :value="s.attitude" /></td>
            <td>{{ s.quadrant.label }}<div v-if="s.strategy" class="muted small">{{ s.strategy }}</div></td>
            <td><ui-contact :c="s.contact" /></td>
          </tr>
        </tbody>
      </table></div>
      <ui-empty v-else-if="total === 0 && !f.archiv" icon="users" title="Noch keine Stakeholder erfasst">
        <p>Beginnen Sie mit dem Auftraggeber und den Bereichen, die dem Projekt zustimmen müssen (z. B. IT-Betrieb, IT-Sicherheit, Datenschutz, Fachabteilung).</p>
        <p><router-link class="btn btn-primary" to="/stakeholder/neu">Ersten Stakeholder anlegen</router-link></p>
      </ui-empty>
      <p v-else class="muted">Keine Stakeholder für diese Auswahl.</p>
    </div>`,
};

export const StakeholderMatrix = {
  components: { Tabs },
  data: () => ({
    quadrants: QUADRANTS,
    cells: [
      ['zufriedenstellen', 'steuern'],
      ['beobachten', 'einbeziehen'],
    ],
  }),
  computed: {
    all() {
      return SH.list(store, store.today());
    },
    groups() {
      return SH.groupByQuadrant(this.all);
    },
  },
  template: /*html*/ `
    <ui-page-head title="Einfluss-Interesse-Matrix" sub="Wird automatisch aus Einfluss und Interesse im Register abgeleitet.">
      <template #crumbs><router-link to="/stakeholder">Stakeholder</router-link> › Matrix</template>
      <router-link class="btn" to="/stakeholder/neu"><ui-icon name="plus" />Neuer Stakeholder</router-link>
    </ui-page-head>
    <tabs active="matrix" />
    <ui-help title="So lesen Sie die Matrix">
      <p>Einfluss gilt als <strong>hoch</strong>, wenn im Register H steht. Interesse gilt als <strong>hoch</strong> bei H oder M. Die Felder geben die Strategie vor: <em>eng steuern</em> heißt regelmäßig sprechen und früh einbinden, <em>zufriedenstellen</em> gezielt und kurz informieren, <em>einbeziehen</em> Feedback einholen, <em>beobachten</em> nur informieren.</p>
    </ui-help>
    <div class="card">
      <div v-if="all.length" class="matrix">
        <template v-for="(row, ri) in cells" :key="ri">
          <div class="matrix-axis vertical">{{ ri === 0 ? 'Einfluss hoch' : 'Einfluss niedrig' }}</div>
          <section v-for="key in row" :key="key" class="quadrant" :class="'q-' + key" :aria-labelledby="'q-' + key">
            <h3 :id="'q-' + key">{{ quadrants[key].label }}</h3>
            <ul>
              <li v-for="s in groups[key]" :key="s.id"><router-link :to="'/stakeholder/' + s.id"><span class="code">{{ s.code }}</span> {{ s.label }}</router-link><span v-if="s.attitude === '-'" class="small"> <ui-attitude value="-" /></span></li>
              <li v-if="!groups[key].length" class="muted small">niemand</li>
            </ul>
          </section>
        </template>
        <div></div>
        <div class="matrix-axis">Interesse niedrig</div>
        <div class="matrix-axis">Interesse hoch</div>
      </div>
      <ui-empty v-else icon="users" title="Die Matrix füllt sich automatisch"><p>Legen Sie Stakeholder mit Einfluss und Interesse an, dann erscheinen sie hier im passenden Feld.</p><p><router-link class="btn btn-primary" to="/stakeholder/neu">Stakeholder anlegen</router-link></p></ui-empty>
    </div>`,
};

export const StakeholderExpectations = {
  components: { Tabs, ExpectationTable },
  mixins: [queryFilters(['status'])],
  data() {
    return {
      statuses: SH.EXPECTATION_STATUS,
      values: { stakeholder_id: '', description: '', status: 'offen' },
      errors: {},
    };
  },
  computed: {
    list() {
      return SH.listExpectations(store, { status: this.f.status });
    },
    people() {
      return SH.options(store, { empty: null });
    },
  },
  methods: {
    add() {
      const { data, errors } = parseForm(SH.expectationSchema, this.values);
      const sid = Number(this.values.stakeholder_id || this.people[0]?.value);
      this.errors = errors || {};
      if (errors || !store.get('stakeholders', sid)) return;
      SH.addExpectation(store, sid, data);
      this.values.description = '';
      toast('Erwartung hinzugefügt.');
    },
  },
  template: /*html*/ `
    <ui-page-head title="Erwartungsmanagement" sub="Offene Wünsche und Erwartungen aller Stakeholder und Ihre Antworten darauf.">
      <template #crumbs><router-link to="/stakeholder">Stakeholder</router-link> › Erwartungen</template>
    </ui-page-head>
    <tabs active="erwartungen" />
    <ui-help title="Wozu Erwartungsmanagement?">
      <p>Unausgesprochene Erwartungen sind eine häufige Ursache für Konflikte am Projektende. Notieren Sie, was jemand erwartet, bewerten Sie es ehrlich („machen wir“, „nicht im Umfang“, „nur als Änderungsantrag“) und teilen Sie die Antwort mit.</p>
    </ui-help>
    <div class="card">
      <div class="filters">
        <div class="field"><label for="f-status">Status</label>
          <select id="f-status" v-model="f.status"><option value="">alle</option><option v-for="s in statuses" :key="s" :value="s">{{ s }}</option></select></div>
      </div>
      <expectation-table :list="list" show-who />
      <form v-if="people.length" class="inline-add exp" novalidate @submit.prevent="add">
        <ui-field name="stakeholder_id" label="Stakeholder" type="select" :options="people" v-model="values.stakeholder_id" cls="" />
        <ui-field name="description" label="Erwartung / Wunsch" v-model="values.description" :error="errors.description" required cls="" />
        <ui-field name="status" label="Status" type="select" :options="statuses" v-model="values.status" cls="" />
        <button class="btn" type="submit"><ui-icon name="plus" />Hinzufügen</button>
      </form>
      <p v-else class="muted">Legen Sie zuerst <router-link to="/stakeholder/neu">einen Stakeholder</router-link> an.</p>
    </div>`,
};

export const StakeholderShow = {
  components: { ExpectationTable },
  data() {
    return {
      contact: { contact_date: store.today(), note: '', next_contact: '' },
      contactErrors: {},
      exp: { description: '', response: '', status: 'offen' },
      expErrors: {},
      statuses: SH.EXPECTATION_STATUS,
    };
  },
  computed: {
    id() {
      return Number(this.$route.params.id);
    },
    s() {
      return SH.get(store, this.id, store.today());
    },
    contacts() {
      return SH.listContacts(store, this.id);
    },
    expectations() {
      return SH.listExpectations(store, { stakeholderId: this.id });
    },
  },
  methods: {
    addContact() {
      const { data, errors } = parseForm(SH.contactSchema, this.contact);
      this.contactErrors = errors || {};
      if (errors) return;
      SH.addContact(store, this.id, data);
      this.contact = { contact_date: store.today(), note: '', next_contact: '' };
      toast('Kontakt festgehalten.');
    },
    addExpectation() {
      const { data, errors } = parseForm(SH.expectationSchema, this.exp);
      this.expErrors = errors || {};
      if (errors) return;
      SH.addExpectation(store, this.id, data);
      this.exp = { description: '', response: '', status: 'offen' };
      toast('Erwartung hinzugefügt.');
    },
    archive() {
      SH.setArchived(store, this.id, true);
      toast('Stakeholder archiviert.');
      this.$router.push('/stakeholder');
    },
    restore() {
      SH.setArchived(store, this.id, false);
      toast('Stakeholder wiederhergestellt.');
    },
  },
  template: /*html*/ `
    <not-found v-if="!s" />
    <template v-else>
    <ui-page-head :title="s.label" :sub="s.code + (s.role ? ' · ' + s.role : '') + (s.name && s.function_area ? ' · ' + s.function_area : '')">
      <template #crumbs><router-link to="/stakeholder">Stakeholder</router-link> › {{ s.code }}</template>
      <template #title><ui-badge v-if="s.archived_at" tone="muted" icon="archive" label="archiviert" /></template>
      <detail-actions :archived="Boolean(s.archived_at)" :edit-to="'/stakeholder/' + s.id + '/bearbeiten'" :archive-text="'Stakeholder „' + s.label + '“ archivieren? Er lässt sich jederzeit wiederherstellen.'" @archive="archive" @restore="restore" />
    </ui-page-head>
    <hints-card v-if="!s.archived_at" :hints="s.hints" :edit-to="'/stakeholder/' + s.id + '/bearbeiten'" />
    <div class="grid grid-2">
      <div class="card">
        <h2>Profil</h2>
        <dl class="kv">
          <dt>Telefon</dt><dd><a v-if="s.phone" :href="'tel:' + s.phone.replace(/ /g, '')">{{ s.phone }}</a><template v-else>–</template></dd>
          <dt>E-Mail</dt><dd><a v-if="s.email" :href="'mailto:' + s.email">{{ s.email }}</a><template v-else>–</template></dd>
          <dt>Einfluss</dt><dd><ui-level :value="s.influence" /></dd>
          <dt>Interesse</dt><dd><ui-level :value="s.interest" /></dd>
          <dt>Haltung</dt><dd><ui-attitude :value="s.attitude" /></dd>
          <dt>Matrixfeld</dt><dd><router-link to="/stakeholder/matrix">{{ s.quadrant.label }}</router-link></dd>
          <dt>Strategie</dt><dd>{{ s.strategy || '–' }}</dd>
          <dt>Kernerwartung</dt><dd class="prewrap">{{ s.expectation || '–' }}</dd>
          <dt>Befürchtung</dt><dd class="prewrap">{{ s.fear || '–' }}</dd>
          <dt>Kontaktverantw.</dt><dd>{{ s.contact_owner || '–' }}</dd>
        </dl>
      </div>
      <div class="card" id="kontakt">
        <h2>Beziehungspflege</h2>
        <p class="muted small">Interne Notizen zur Zusammenarbeit. Sachlich und respektvoll halten, nicht weitergeben.</p>
        <p><ui-contact :c="s.contact" /> <span class="small">{{ s.contact.text }}</span></p>
        <dl class="kv">
          <dt>Letzter Kontakt</dt><dd>{{ $date(s.last_contact) || '–' }}</dd>
          <dt>Nächster Kontakt</dt><dd>{{ $date(s.next_contact) || '–' }}</dd>
          <dt>Intervall</dt><dd>alle {{ s.contact_interval_days || s.quadrant.intervalDays }} Tage<template v-if="!s.contact_interval_days"> (Standard für „{{ s.quadrant.label }}“)</template></dd>
        </dl>
        <form v-if="!s.archived_at" class="inline-add contact" novalidate @submit.prevent="addContact">
          <ui-field name="contact_date" label="Kontakt am" type="date" v-model="contact.contact_date" :error="contactErrors.contact_date" required cls="" />
          <ui-field name="note" label="Worum ging es?" v-model="contact.note" cls="" placeholder="z. B. Auswertungskonzept vorgestellt, Rückmeldung bis Freitag" />
          <ui-field name="next_contact" label="Nächster Kontakt" type="date" v-model="contact.next_contact" :error="contactErrors.next_contact" cls="" />
          <button class="btn" type="submit"><ui-icon name="plus" />Festhalten</button>
        </form>
        <div v-if="contacts.length" class="table-wrap card-sub"><table class="table">
          <thead><tr><th>Datum</th><th>Notiz</th></tr></thead>
          <tbody><tr v-for="c in contacts" :key="c.id"><td class="nowrap">{{ $date(c.contact_date) }}</td><td>{{ c.note || '–' }}</td></tr></tbody>
        </table></div>
      </div>
    </div>
    <div class="card" id="erwartungen">
      <h2>Erwartungsmanagement</h2>
      <expectation-table :list="expectations" />
      <form v-if="!s.archived_at" class="inline-add exp" novalidate @submit.prevent="addExpectation">
        <ui-field name="description" label="Erwartung / Wunsch" v-model="exp.description" :error="expErrors.description" required cls="" placeholder="z. B. Export der Aufträge nach Excel" />
        <ui-field name="response" label="Bewertung / Antwort" v-model="exp.response" cls="" placeholder="z. B. Nicht im Umfang, nur als Änderungsantrag" />
        <ui-field name="status" label="Status" type="select" :options="statuses" v-model="exp.status" cls="" />
        <button class="btn" type="submit"><ui-icon name="plus" />Hinzufügen</button>
      </form>
    </div>
    <history-panel type="stakeholder" :id="s.id" />
    </template>`,
};

export const StakeholderForm = {
  data() {
    const id = this.$route.params.id ? Number(this.$route.params.id) : null;
    const item = id ? store.get('stakeholders', id) : null;
    return {
      id,
      item,
      values: item
        ? toFormValues(item, SH.FIELDS)
        : { ...toFormValues({}, SH.FIELDS), influence: 'M', interest: 'M', attitude: '0' },
      errors: {},
      groups: FORMS['stakeholder/form'],
      rec: flags(SH.RECOMMENDED),
      options: { levels: LEVEL_OPTIONS, attitudes: ATTITUDE_OPTIONS },
    };
  },
  methods: {
    save() {
      const { data, errors } = parseForm(SH.stakeholderSchema, this.values);
      const extra = data ? SH.validateStakeholder(data) : null;
      this.errors = { ...errors, ...extra };
      if (errors || extra) return;
      if (this.item) {
        SH.update(store, this.id, data);
        toast('Stakeholder gespeichert.');
        this.$router.push(`/stakeholder/${this.id}`);
      } else {
        const id = SH.create(store, data);
        toast('Stakeholder angelegt.');
        this.$router.push(`/stakeholder/${id}`);
      }
    },
  },
  template: /*html*/ `
    <not-found v-if="id && !item" />
    <template v-else>
    <ui-page-head :title="item ? item.code + ' bearbeiten' : 'Neuer Stakeholder'">
      <template #crumbs><router-link to="/stakeholder">Stakeholder</router-link> › <template v-if="item"><router-link :to="'/stakeholder/' + item.id">{{ item.code }}</router-link> › Bearbeiten</template><template v-else>Neu</template></template>
    </ui-page-head>
    <module-help topic="stakeholder" />
    <form-shell :errors="errors" :cancel-to="item ? '/stakeholder/' + item.id : '/stakeholder'" gap-module="stakeholder" @submit="save">
      <form-cards :groups="groups" :values="values" :errors="errors" :rec="rec" :options="options" />
    </form-shell>
    </template>`,
};

export const routes = [
  { path: '/stakeholder', component: StakeholderList, meta: { title: 'Stakeholder' } },
  {
    path: '/stakeholder/matrix',
    component: StakeholderMatrix,
    meta: { title: 'Einfluss-Interesse-Matrix' },
  },
  {
    path: '/stakeholder/erwartungen',
    component: StakeholderExpectations,
    meta: { title: 'Erwartungsmanagement' },
  },
  { path: '/stakeholder/neu', component: StakeholderForm, meta: { title: 'Neuer Stakeholder' } },
  { path: '/stakeholder/:id(\\d+)', component: StakeholderShow, meta: { title: 'Stakeholder' } },
  {
    path: '/stakeholder/:id(\\d+)/bearbeiten',
    component: StakeholderForm,
    meta: { title: 'Stakeholder bearbeiten' },
  },
];
