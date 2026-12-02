// Besprechungen: Liste, Detail, Formular mit Teilnehmern, Übernahme ins Register, Druckansicht
import { store, readyPaths } from '../context.mjs';
import { toast } from '../ui/components.mjs';
import { queryFilters } from '../ui/register.mjs';
import { PrintPage } from '../ui/print.mjs';
import { parseForm, toFormValues } from '../lib/validate.mjs';
import { toOptions, flags } from '../lib/options.mjs';
import { extractRefs } from '../logic/references.mjs';
import { createdBy } from '../logic/auditview.mjs';
import * as BP from '../logic/meetings.mjs';
import * as R from '../logic/raid.mjs';
import * as SH from '../logic/stakeholders.mjs';
import { FORMS } from '../forms.mjs';

readyPaths.add('/besprechungen');

const hintCount = (n) => `${n} ${n === 1 ? 'Hinweis' : 'Hinweise'}`;

export const ProtocolBadge = {
  props: { p: Object },
  template: /*html*/ `
    <ui-badge v-if="p.state === 'ueberfaellig'" tone="danger" icon="alert" label="Protokoll überfällig" />
    <ui-badge v-else-if="p.state === 'faellig'" tone="warn" icon="clock" label="Protokoll heute fällig" />
    <ui-badge v-else-if="p.state === 'einspruchsfrist'" tone="ok" icon="check-circle" label="gilt als genehmigt" />`,
};

export const MeetingList = {
  components: { ProtocolBadge },
  mixins: [queryFilters(['q', 'status', 'termin', 'archiv'])],
  data: () => ({ statuses: BP.STATUSES }),
  computed: {
    view() {
      return this.$route.query.sicht === 'zu-versenden' ? 'zu-versenden' : '';
    },
    rows() {
      const q = this.$route.query;
      return BP.listItems(store, store.today(), {
        q: this.f.q,
        status: this.f.status,
        event: this.f.termin,
        view: this.view,
        archived: this.f.archiv === '1',
        sort: q.sort,
        dir: q.dir,
      });
    },
    groups() {
      const sort = this.$route.query.sort;
      return !sort || sort === 'date'
        ? BP.groupByMonth(this.rows)
        : [{ key: 'alle', label: null, items: this.rows }];
    },
    counts() {
      return BP.viewCounts(store, store.today());
    },
    eventOptions() {
      return BP.eventOptions(store);
    },
    tabs() {
      return [
        { to: { path: '/besprechungen' }, label: `Alle (${this.counts.alle})`, key: 'alle' },
        {
          to: { path: '/besprechungen', query: { sicht: 'zu-versenden' } },
          label: `Protokoll zu versenden (${this.counts['zu-versenden']})`,
          key: 'zu-versenden',
        },
      ];
    },
  },
  methods: {
    hintCount,
    setStatus(m, s) {
      BP.setStatus(store, m.id, s, store.today());
    },
  },
  template: /*html*/ `
    <ui-page-head kicker="Verlauf" title="Besprechungen" sub="Protokolle mit Teilnehmern, Ergebnissen und den daraus entstandenen Aufgaben, Entscheidungen und Risiken.">
      <router-link class="btn btn-primary" to="/besprechungen/neu"><ui-icon name="plus" />Neues Protokoll</router-link>
    </ui-page-head>
    <ui-tabs :items="tabs" :active="view || 'alle'" />
    <module-help topic="besprechungen" />
    <div class="card">
      <div class="filters">
        <div class="field"><label for="f-q">Suche</label><input id="f-q" type="search" v-model="f.q" placeholder="ID, Titel, Ergebnisse …"></div>
        <div class="field"><label for="f-status">Status</label>
          <select id="f-status" v-model="f.status"><option value="">alle</option><option v-for="s in statuses" :key="s" :value="s">{{ s }}</option></select></div>
        <div class="field"><label for="f-termin">Regeltermin</label>
          <select id="f-termin" v-model="f.termin"><option value="">alle</option><option v-for="o in eventOptions" :key="o.value" :value="o.value">{{ o.label }}</option></select></div>
        <div class="field"><label for="f-archiv">Anzeige</label>
          <select id="f-archiv" v-model="f.archiv"><option value="">aktive</option><option value="1">Archiv</option></select></div>
        <button v-if="filtered" class="btn btn-quiet" type="button" @click="resetFilters">Zurücksetzen</button>
      </div>
      <div v-if="rows.length" class="table-wrap"><table class="table compact">
        <thead><tr><sort-th label="ID" k="code" def="date" /><sort-th label="Besprechung" k="title" def="date" /><sort-th label="Datum" k="date" def="date" /><th scope="col">Teilnehmer</th><th scope="col">Entstanden</th><sort-th label="Status" k="status" def="date" /></tr></thead>
        <tbody v-for="g in groups" :key="g.key">
          <tr v-if="g.label" class="group-row"><th colspan="6" scope="colgroup">{{ g.label }} <span class="small muted">({{ g.items.length }})</span></th></tr>
          <tr v-for="m in g.items" :key="m.id" :class="{ 'row-archived': m.archived_at }">
            <td class="code">{{ m.code }}</td>
            <td><router-link :to="'/besprechungen/' + m.id"><strong>{{ m.title }}</strong></router-link>
              <div v-if="m.event" class="small muted">{{ m.event.code }} {{ m.event.title }}</div>
              <div v-if="m.hints.length" class="small muted" :title="m.hints.join(' ')"><ui-icon name="alert" /> {{ hintCount(m.hints.length) }}</div></td>
            <td class="nowrap">{{ $date(m.meeting_date) }}<div v-if="m.start_time" class="small muted">{{ m.start_time }}<template v-if="m.end_time">–{{ m.end_time }}</template></div></td>
            <td>{{ m.attendeeCount || '–' }}</td>
            <td>{{ m.produced || '–' }}</td>
            <td><ui-status v-if="m.archived_at" :value="m.status" /><template v-else><ui-status-select :value="m.status" :options="statuses" :label="'Status von ' + m.code" @change="setStatus(m, $event)" /> <protocol-badge :p="m.protocol" /></template></td>
          </tr>
        </tbody>
      </table></div>
      <p v-else-if="f.archiv" class="muted">Keine archivierten Protokolle.</p>
      <ui-empty v-else-if="counts.alle === 0" icon="calendar" title="Noch keine Protokolle">
        <p>Ein Protokoll hält fest, wer dabei war, was besprochen wurde und wer bis wann was erledigt, zum Beispiel „Lenkungskreis am 12.03.: Budgetfreigabe beschlossen, 2 Aufgaben vereinbart“.</p>
        <p><router-link class="btn btn-primary" to="/besprechungen/neu">Erstes Protokoll anlegen</router-link></p>
      </ui-empty>
      <p v-else class="muted">Keine Protokolle für diese Auswahl.</p>
    </div>`,
};

export const MeetingShow = {
  components: { ProtocolBadge },
  data: () => ({ statuses: BP.STATUSES }),
  computed: {
    item() {
      return BP.getDetail(store, Number(this.$route.params.id), store.today());
    },
    produced() {
      return BP.producedObjects(store, this.item.id);
    },
    textRefs() {
      const i = this.item;
      return extractRefs(store, [i.agenda, i.results, i.open_points].join('\n')).filter(
        (r) => !(r.type === 'meeting' && r.id === i.id),
      );
    },
  },
  methods: {
    setStatus(s) {
      BP.setStatus(store, this.item.id, s, store.today());
    },
    archive() {
      BP.register.setArchived(store, this.item.id, true);
      toast('Protokoll archiviert.');
      this.$router.push('/besprechungen');
    },
    restore() {
      BP.register.setArchived(store, this.item.id, false);
      toast('Protokoll wiederhergestellt.');
    },
  },
  template: /*html*/ `
    <not-found v-if="!item" />
    <template v-else>
    <ui-page-head :title="item.title" :code="item.code">
      <template #crumbs><router-link to="/besprechungen">Besprechungen</router-link> › {{ item.code }}</template>
      <template #title><ui-badge v-if="item.archived_at" tone="muted" icon="archive" label="archiviert" /></template>
      <detail-actions :archived="Boolean(item.archived_at)" :archive-text="'Protokoll „' + item.code + ' ' + item.title + '“ archivieren? Es lässt sich jederzeit wiederherstellen.'" @archive="archive" @restore="restore">
        <router-link class="btn" :to="'/besprechungen/' + item.id + '/bearbeiten'"><ui-icon name="edit" />Bearbeiten</router-link>
        <router-link class="btn" :to="'/besprechungen/' + item.id + '/druck'"><ui-icon name="printer" />Druckansicht</router-link>
        <router-link class="btn btn-primary" :to="'/besprechungen/' + item.id + '/uebernehmen'"><ui-icon name="list-check" />Aus dem Protokoll übernehmen</router-link>
      </detail-actions>
    </ui-page-head>
    <div v-if="item.hints.length && !item.archived_at" class="card">
      <h2>Noch offen</h2>
      <p class="muted small">Empfohlene Angaben und offene Schritte. Speichern geht auch ohne sie.</p>
      <ui-hints :list="item.hints" />
      <p><router-link class="btn btn-sm" :to="'/besprechungen/' + item.id + '/bearbeiten'"><ui-icon name="edit" />Jetzt ergänzen</router-link></p>
    </div>
    <div class="grid grid-2">
      <div class="card">
        <h2>Eckdaten</h2>
        <dl class="kv">
          <dt>Datum</dt><dd>{{ $date(item.meeting_date) }}<template v-if="item.start_time">, {{ item.start_time }}<template v-if="item.end_time">–{{ item.end_time }}</template> Uhr</template></dd>
          <dt>Ort / Medium</dt><dd>{{ item.location || '–' }}</dd>
          <dt>Leitung</dt><dd>{{ item.leader || '–' }}</dd>
          <dt>Protokoll</dt><dd>{{ item.recorder || '–' }}</dd>
          <dt>Regeltermin</dt><dd><router-link v-if="item.event" :to="'/kommunikation/termine/' + item.event.id">{{ item.event.code }} {{ item.event.title }}</router-link><template v-else>–</template></dd>
          <dt>Nächster Termin</dt><dd>{{ $date(item.next_date) || '–' }}</dd>
          <dt>Status</dt><dd><ui-status v-if="item.archived_at" :value="item.status" /><ui-status-select v-else :value="item.status" :options="statuses" @change="setStatus" />
            <protocol-badge :p="item.protocol" /><div v-if="item.sent_on" class="small muted">Versendet am {{ $date(item.sent_on) }}<template v-if="item.protocol.text && item.protocol.state === 'ok'">. {{ item.protocol.text }}</template></div></dd>
          <dt>Verteiler</dt><dd>{{ item.distribution || '–' }}</dd>
        </dl>
      </div>
      <div class="card">
        <h2>Teilnehmer</h2>
        <ul v-if="item.attendees.length || item.participants_text || item.excused_text" class="list-plain">
          <li v-for="a in item.attendees" :key="a.id">{{ a.label }}<span v-if="a.excused" class="small muted"> (entschuldigt)</span></li>
          <li v-if="item.participants_text" class="prewrap">{{ item.participants_text }} <span class="small muted">(Freitext)</span></li>
          <li v-if="item.excused_text" class="prewrap">{{ item.excused_text }} <span class="small muted">(entschuldigt, Freitext)</span></li>
        </ul>
        <p v-else class="muted">Noch keine Teilnehmer erfasst.</p>
      </div>
    </div>
    <div class="card">
      <h2>Agenda</h2>
      <ol v-if="$lines(item.agenda).length"><li v-for="(l, i) in $lines(item.agenda)" :key="i">{{ l }}</li></ol>
      <p v-else class="muted">Keine Agenda erfasst.</p>
      <h2 class="section-gap">Ergebnisse und Diskussion</h2>
      <ref-text v-if="item.results" :text="item.results" />
      <p v-else class="muted">Noch keine Ergebnisse. Halten Sie je Thema die Kernpunkte und Beschlüsse fest.</p>
      <template v-if="item.open_points"><h3 class="card-sub">Offene Punkte für das nächste Mal</h3><ref-text :text="item.open_points" /></template>
      <template v-if="textRefs.length">
        <h3 class="card-sub">Im Text genannt</h3>
        <ul class="list-plain ref-list"><li v-for="r in textRefs" :key="r.type + r.id"><router-link :to="r.url"><span class="code">{{ r.code }}</span> {{ r.title }}</router-link> <span class="small muted">{{ r.label }}</span></li></ul>
      </template>
    </div>
    <div class="card" id="entstanden">
      <h2>Aus diesem Protokoll entstanden</h2>
      <div v-if="produced.total" class="grid grid-3">
        <div v-for="[key, label] in [['tasks', 'Aufgaben'], ['decisions', 'Entscheidungen'], ['raid', 'RAID-Einträge']]" :key="key">
          <h3 class="card-sub">{{ label }} ({{ produced[key].length }})</h3>
          <ul v-if="produced[key].length" class="list-plain ref-list"><li v-for="t in produced[key]" :key="t.id"><router-link :to="t.url"><span class="code">{{ t.code }}</span> {{ t.title }}</router-link> <ui-status :value="t.status" /><span v-if="key === 'tasks' && t.due_date" class="small muted"> bis {{ $date(t.due_date) }}</span></li></ul>
          <p v-else class="muted">–</p>
        </div>
      </div>
      <p v-else class="muted">Noch nichts angelegt. Mit „Aus dem Protokoll übernehmen“ entstehen Aufgaben, Entscheidungen und Risiken mit Rückverweis auf dieses Protokoll.</p>
      <p v-if="!item.archived_at"><router-link class="btn" :to="'/besprechungen/' + item.id + '/uebernehmen'"><ui-icon name="plus" />Weitere übernehmen</router-link></p>
    </div>
    <refs-panel type="meeting" :id="item.id" :readonly="Boolean(item.archived_at)" />
    <history-panel type="meeting" :id="item.id" />
    </template>`,
};

export const MeetingForm = {
  data() {
    const id = this.$route.params.id ? Number(this.$route.params.id) : null;
    const item = id ? BP.register.get(store, id) : null;
    const values = item
      ? toFormValues(item, BP.FIELDS)
      : {
          ...toFormValues({}, BP.FIELDS),
          status: 'Entwurf',
          ...BP.defaultsFromEvent(
            store,
            Number(this.$route.query.termin) || null,
            store.today(),
            store.state.user.name,
          ),
        };
    const att = item ? BP.getAttendees(store, item.id) : [];
    return {
      id,
      item,
      values,
      present: att.filter((a) => !a.excused).map((a) => a.stakeholder_id),
      excused: att.filter((a) => a.excused).map((a) => a.stakeholder_id),
      errors: {},
      groups: FORMS['besprechungen/form'],
      rec: flags(BP.RECOMMENDED),
    };
  },
  computed: {
    people() {
      return SH.options(store, { empty: null }).map((o) => ({ ...o, id: Number(o.value) }));
    },
    options() {
      return {
        eventOptions: [{ value: '', label: '– kein Regeltermin –' }, ...BP.eventOptions(store)],
        statusOptions: toOptions(BP.STATUSES),
      };
    },
  },
  methods: {
    save() {
      const { data, errors } = parseForm(BP.schema, this.values);
      let extra = data ? BP.checkEvent(store, data.event_id) : null;
      extra = extra ? { event_id: extra } : null;
      this.errors = { ...errors, ...extra };
      if (errors || extra) return;
      const att = { attendee: this.present, excused: this.excused };
      if (this.item) {
        BP.update(store, this.item.id, data, att, store.today());
        toast('Protokoll gespeichert.');
        this.$router.push(`/besprechungen/${this.item.id}`);
      } else {
        const id = BP.create(store, data, att, store.today());
        toast('Protokoll angelegt.');
        this.$router.push(`/besprechungen/${id}`);
      }
    },
  },
  template: /*html*/ `
    <not-found v-if="id && !item" />
    <template v-else>
    <ui-page-head :title="item ? item.code + ' bearbeiten' : 'Neues Protokoll'">
      <template #crumbs><router-link to="/besprechungen">Besprechungen</router-link> › <template v-if="item"><router-link :to="'/besprechungen/' + item.id">{{ item.code }}</router-link> › Bearbeiten</template><template v-else>Neu</template></template>
    </ui-page-head>
    <module-help topic="besprechungen" />
    <form-shell :errors="errors" :cancel-to="item ? '/besprechungen/' + item.id : '/besprechungen'" gap-module="besprechungen" @submit="save">
      <form-cards :groups="groups" :values="values" :errors="errors" :rec="rec" :options="options">
        <template #before-1>
          <table v-if="people.length" class="table compact attendees">
            <thead><tr><th scope="col">Stakeholder</th><th scope="col">Anwesend</th><th scope="col">Entschuldigt</th></tr></thead>
            <tbody>
              <tr v-for="p in people" :key="p.id"><td>{{ p.label }}</td>
                <td><label class="check-line"><input type="checkbox" :value="p.id" v-model="present"> anwesend</label></td>
                <td><label class="check-line"><input type="checkbox" :value="p.id" v-model="excused"> entschuldigt</label></td></tr>
            </tbody>
          </table>
          <p v-else class="muted">Noch keine Stakeholder angelegt. Teilnehmer lassen sich auch als Freitext eintragen.</p>
        </template>
      </form-cards>
    </form-shell>
    </template>`,
};

const emptyTask = () => ({ title: '', outcome: '', responsible_id: '', due_date: '' });
const emptyDecision = () => ({ title: '', decider_id: '', decision: '' });
const emptyRaid = () => ({ type: 'risk', title: '', responsible_id: '', due_date: '' });

export const MeetingTakeover = {
  data: () => ({
    rows: {
      tasks: [emptyTask(), emptyTask(), emptyTask()],
      decisions: [emptyDecision(), emptyDecision()],
      raid: [emptyRaid(), emptyRaid()],
    },
    errors: [],
    raidTypes: R.TYPE_KEYS.map((t) => ({ value: t, label: R.TYPES[t].label })),
  }),
  computed: {
    item() {
      return BP.register.get(store, Number(this.$route.params.id));
    },
    people() {
      return SH.options(store);
    },
  },
  methods: {
    add(kind) {
      this.rows[kind].push({ tasks: emptyTask, decisions: emptyDecision, raid: emptyRaid }[kind]());
    },
    save() {
      const res = BP.createFromProtocol(store, this.item, this.rows, store.today());
      if (!res.ok) {
        this.errors = res.empty
          ? [{ kind: 'Hinweis', row: 0, message: 'Es ist keine Zeile ausgefüllt.' }]
          : res.errors;
        return;
      }
      toast(BP.createdSummary(res.created));
      this.$router.push(`/besprechungen/${this.item.id}`);
    },
  },
  template: /*html*/ `
    <not-found v-if="!item" />
    <template v-else>
    <ui-page-head title="Aus dem Protokoll übernehmen" :sub="item.code + ' ' + item.title + ' vom ' + $date(item.meeting_date)">
      <template #crumbs><router-link to="/besprechungen">Besprechungen</router-link> › <router-link :to="'/besprechungen/' + item.id">{{ item.code }}</router-link> › Übernehmen</template>
    </ui-page-head>
    <div v-if="errors.length" class="callout callout-flex callout-warn" role="alert"><ui-icon name="alert" /><div>Es wurde <strong>nichts</strong> angelegt. Bitte diese Zeilen prüfen (Eingaben bleiben erhalten):
      <ul><li v-for="(e, i) in errors" :key="i"><template v-if="e.row">{{ e.kind }}, Zeile {{ e.row }}: </template>{{ e.message }}</li></ul></div></div>
    <ui-help title="So funktioniert die Übernahme">
      <p>Tragen Sie in die Tabellen ein, was aus der Besprechung folgt. Leere Zeilen werden ignoriert. Mit „Weitere Zeile“ kommen neue hinzu. Beim Speichern wird <strong>alles oder nichts</strong> angelegt, jeweils mit Rückverweis auf dieses Protokoll.</p>
      <p>Bei Entscheidungen gilt: Steht ein Beschluss im Feld „Beschluss“, wird die Entscheidung als <em>beschlossen</em> mit dem Datum der Besprechung angelegt, sonst als <em>vorgeschlagen</em>. Weitere Angaben ergänzen Sie danach in den jeweiligen Modulen, bei Entscheidungen zum Beispiel die Begründung.</p>
    </ui-help>
    <form novalidate @submit.prevent="save">
      <div class="card">
        <h2>Aufgaben</h2>
        <p class="muted small">Ein Verantwortlicher, ein Datum, ein Ergebnis. Das erwartete Ergebnis beschreibt, woran man erkennt, dass die Aufgabe erledigt ist.</p>
        <table class="table compact row-table">
          <thead><tr><th scope="col">Aufgabe</th><th scope="col">Erwartetes Ergebnis</th><th scope="col">Verantwortlich</th><th scope="col">Fällig am</th></tr></thead>
          <tbody><tr v-for="(r, i) in rows.tasks" :key="i">
            <td><input type="text" v-model="r.title" aria-label="Aufgabe" placeholder="z. B. Mock-Server für ERP aufsetzen"></td>
            <td><input type="text" v-model="r.outcome" aria-label="Erwartetes Ergebnis" placeholder="z. B. Tests laufen gegen den Mock"></td>
            <td><select v-model="r.responsible_id" aria-label="Verantwortlich"><option v-for="o in people" :key="o.value" :value="o.value">{{ o.label }}</option></select></td>
            <td><input type="date" v-model="r.due_date" aria-label="Fällig am"></td>
          </tr></tbody>
        </table>
        <button class="btn btn-quiet btn-sm" type="button" @click="add('tasks')"><ui-icon name="plus" />Weitere Zeile</button>
      </div>
      <div class="card">
        <h2>Entscheidungen</h2>
        <table class="table compact row-table">
          <thead><tr><th scope="col">Frage / Entscheidung</th><th scope="col">Entscheider</th><th scope="col">Beschluss (leer = noch offen)</th></tr></thead>
          <tbody><tr v-for="(r, i) in rows.decisions" :key="i">
            <td><input type="text" v-model="r.title" aria-label="Frage / Entscheidung"></td>
            <td><select v-model="r.decider_id" aria-label="Entscheider"><option v-for="o in people" :key="o.value" :value="o.value">{{ o.label }}</option></select></td>
            <td><input type="text" v-model="r.decision" aria-label="Beschluss (leer = noch offen)"></td>
          </tr></tbody>
        </table>
        <button class="btn btn-quiet btn-sm" type="button" @click="add('decisions')"><ui-icon name="plus" />Weitere Zeile</button>
      </div>
      <div class="card">
        <h2>Neue Risiken, Annahmen, Issues, Abhängigkeiten</h2>
        <table class="table compact row-table">
          <thead><tr><th scope="col">Typ</th><th scope="col">Beschreibung</th><th scope="col">Verantwortlich</th><th scope="col">Frist</th></tr></thead>
          <tbody><tr v-for="(r, i) in rows.raid" :key="i">
            <td><select v-model="r.type" aria-label="Typ"><option v-for="o in raidTypes" :key="o.value" :value="o.value">{{ o.label }}</option></select></td>
            <td><input type="text" v-model="r.title" aria-label="Beschreibung"></td>
            <td><select v-model="r.responsible_id" aria-label="Verantwortlich"><option v-for="o in people" :key="o.value" :value="o.value">{{ o.label }}</option></select></td>
            <td><input type="date" v-model="r.due_date" aria-label="Frist"></td>
          </tr></tbody>
        </table>
        <button class="btn btn-quiet btn-sm" type="button" @click="add('raid')"><ui-icon name="plus" />Weitere Zeile</button>
      </div>
      <div class="form-actions">
        <button class="btn btn-primary" type="submit">Anlegen und verknüpfen</button>
        <router-link class="btn" :to="'/besprechungen/' + item.id">Abbrechen</router-link>
      </div>
    </form>
    </template>`,
};

export const MeetingPrint = {
  components: { PrintPage },
  data: () => ({ creator: null }),
  computed: {
    item() {
      return BP.getDetail(store, Number(this.$route.params.id), store.today());
    },
    p() {
      return BP.printModel(store, this.item, store.today());
    },
    projectName() {
      return store.get('projects', 1)?.name || '';
    },
  },
  async created() {
    if (this.item) this.creator = await createdBy(store, 'meeting', this.item.id);
  },
  template: /*html*/ `
    <not-found v-if="!item" />
    <print-page v-else :title="(p.invitation ? 'Einladung ' : 'Protokoll ') + item.code" :back-to="'/besprechungen/' + item.id">
      <article class="report">
        <header class="report-head">
          <h1>{{ p.invitation ? 'Einladung' : 'Protokoll' }}: {{ item.title }}</h1>
          <p class="report-meta">{{ projectName }} · {{ item.code }}<template v-if="item.event"> · Regeltermin {{ item.event.code }} {{ item.event.title }}</template><template v-if="!p.invitation"> · Status: {{ item.status }}<template v-if="item.sent_on">, versendet am {{ $date(item.sent_on) }}</template></template><template v-if="creator"><br>Angelegt von {{ creator.actor }} am {{ creator.at }}</template></p>
        </header>
        <div class="table-wrap"><table class="table report-table"><tbody>
          <tr><th scope="row">Datum / Zeit</th><td>{{ $date(item.meeting_date) }}<template v-if="item.start_time">, {{ item.start_time }}<template v-if="item.end_time">–{{ item.end_time }}</template> Uhr</template></td></tr>
          <tr><th scope="row">Ort / Medium</th><td>{{ item.location || '–' }}</td></tr>
          <tr><th scope="row">Leitung</th><td>{{ item.leader || '–' }}</td></tr>
          <tr><th scope="row">Protokoll</th><td>{{ item.recorder || '–' }}</td></tr>
          <tr><th scope="row">{{ p.invitation ? 'Eingeladen' : 'Teilnehmer' }}</th><td class="prewrap">{{ p.present || '–' }}</td></tr>
          <tr v-if="!p.invitation"><th scope="row">Entschuldigt</th><td class="prewrap">{{ p.excused || '–' }}</td></tr>
          <tr><th scope="row">Verteiler</th><td>{{ item.distribution || '–' }}</td></tr>
          <tr><th scope="row">Nächster Termin</th><td>{{ $date(item.next_date) || '–' }}</td></tr>
        </tbody></table></div>
        <h2>Agenda</h2>
        <ol v-if="$lines(item.agenda).length"><li v-for="(l, i) in $lines(item.agenda)" :key="i">{{ l }}</li></ol><p v-else>–</p>
        <template v-if="!p.invitation">
          <h2>Ergebnisse und Diskussion</h2>
          <p v-if="item.results" class="prewrap">{{ item.results }}</p><p v-else>–</p>
          <h2>Aufgaben und Maßnahmen</h2>
          <div v-if="p.tasks.length" class="table-wrap"><table class="table report-table">
            <thead><tr><th scope="col">ID</th><th scope="col">Aufgabe / erwartetes Ergebnis</th><th scope="col">Verantwortlich</th><th scope="col">Bis</th><th scope="col">Status</th></tr></thead>
            <tbody><tr v-for="t in p.tasks" :key="t.id"><td class="code">{{ t.code }}</td><td>{{ t.title }}<div v-if="t.outcome" class="small">{{ t.outcome }}</div></td><td>{{ t.responsible || '–' }}</td><td class="nowrap">{{ $date(t.due_date) || '–' }}</td><td>{{ t.status }}</td></tr></tbody>
          </table></div><p v-else>Keine Aufgaben übernommen.</p>
          <h2>Entscheidungen</h2>
          <div v-if="p.decisions.length" class="table-wrap"><table class="table report-table">
            <thead><tr><th scope="col">ID</th><th scope="col">Entscheidung</th><th scope="col">Entscheider</th><th scope="col">Status</th></tr></thead>
            <tbody><tr v-for="d in p.decisions" :key="d.id"><td class="code">{{ d.code }}</td><td>{{ d.title }}<div v-if="d.decision" class="small">{{ d.decision }}</div></td><td>{{ d.decider || '–' }}</td><td>{{ d.status }}</td></tr></tbody>
          </table></div><p v-else>Keine Entscheidungen übernommen.</p>
          <h2>Neue Risiken, Annahmen, Issues, Abhängigkeiten</h2>
          <div v-if="p.raid.length" class="table-wrap"><table class="table report-table">
            <thead><tr><th scope="col">ID</th><th scope="col">Art</th><th scope="col">Beschreibung</th><th scope="col">Verantwortlich</th></tr></thead>
            <tbody><tr v-for="r in p.raid" :key="r.id"><td class="code">{{ r.code }}</td><td>{{ r.typeLabel }}</td><td>{{ r.title }}</td><td>{{ r.responsible || '–' }}</td></tr></tbody>
          </table></div><p v-else>Keine übernommen.</p>
          <h2>Offene Punkte für das nächste Mal</h2>
          <p v-if="item.open_points" class="prewrap">{{ item.open_points }}</p><p v-else>–</p>
          <p class="report-foot small">Einwände zum Protokoll bitte innerhalb von {{ p.objectionWorkdays }} Arbeitstagen, danach gilt es als genehmigt.</p>
        </template>
      </article>
    </print-page>`,
};

export const routes = [
  { path: '/besprechungen', component: MeetingList, meta: { title: 'Besprechungen' } },
  { path: '/besprechungen/neu', component: MeetingForm, meta: { title: 'Neues Protokoll' } },
  { path: '/besprechungen/:id(\\d+)', component: MeetingShow, meta: { title: 'Besprechung' } },
  {
    path: '/besprechungen/:id(\\d+)/bearbeiten',
    component: MeetingForm,
    meta: { title: 'Protokoll bearbeiten' },
  },
  {
    path: '/besprechungen/:id(\\d+)/uebernehmen',
    component: MeetingTakeover,
    meta: { title: 'Aus dem Protokoll übernehmen' },
  },
  {
    path: '/besprechungen/:id(\\d+)/druck',
    component: MeetingPrint,
    meta: { title: 'Protokoll drucken', print: true },
  },
];
