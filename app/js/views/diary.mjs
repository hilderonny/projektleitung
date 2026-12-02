// Projekttagebuch: Wochenansicht, Eintrag (ergänzen, archivieren), Neu
import { store, readyPaths } from '../context.mjs';
import { toast } from '../ui/components.mjs';
import { queryFilters } from '../ui/register.mjs';
import { parseForm, toFormValues } from '../lib/validate.mjs';
import { weekdayShort } from '../lib/format.mjs';
import * as TB from '../logic/diary.mjs';
import { FORMS } from '../forms.mjs';

readyPaths.add('/tagebuch');

const WEEK_ROWS = [
  ['achieved', 'Erreicht'],
  ['missed', 'Nicht erreicht + Grund'],
  ['new_risks', 'Neue Risiken / Issues'],
  ['decisions_note', 'Entscheidungen'],
  ['next_week', 'Nächste Woche'],
  ['mood', 'Stimmung'],
];

const DiaryEntry = {
  props: { e: Object, withLink: { type: Boolean, default: true } },
  data: () => ({ weekRows: WEEK_ROWS }),
  methods: { weekdayShort },
  template: /*html*/ `
    <li class="entry" :class="{ 'entry-week': e.kind === 'woche' }" :id="e.code">
      <div class="entry-head">
        <h3>{{ $date(e.entry_date) }} ({{ weekdayShort(e.entry_date) }}) · {{ e.kindLabel }}</h3>
        <ui-ampel v-if="e.kind === 'woche'" :value="e.ampel" />
        <ui-badge v-if="e.archived_at" tone="muted" icon="archive" label="archiviert" />
        <router-link v-if="withLink" class="small" :to="'/tagebuch/' + e.id"><span class="code">{{ e.code }}</span></router-link>
      </div>
      <ul v-if="$lines(e.body).length" class="list-plain"><li v-for="(l, i) in $lines(e.body)" :key="i"><ref-text tag="span" :text="l" /></li></ul>
      <dl v-if="e.kind === 'woche'" class="kv">
        <template v-for="[k, label] in weekRows" :key="k"><template v-if="e[k]"><dt>{{ label }}</dt><dd><ref-text tag="div" :text="e[k]" /></dd></template></template>
      </dl>
      <div v-for="a in e.additions" :key="a.id" class="entry-note"><strong>{{ a.kind }}</strong> <span class="small muted">vom {{ $dateTime(a.created_at) }}</span><ref-text tag="div" :text="a.body" /></div>
      <div v-if="e.refs.length" class="small muted section-gap-sm">Verweise: <template v-for="(r, i) in e.refs" :key="r.type + r.id"><router-link :to="r.url" :title="r.label + ': ' + r.title"><span class="code">{{ r.code }}</span></router-link><template v-if="i < e.refs.length - 1">, </template></template></div>
    </li>`,
};

export const DiaryList = {
  components: { DiaryEntry },
  mixins: [queryFilters(['q', 'art', 'archiv'])],
  computed: {
    groups() {
      return TB.groupWeeks(
        TB.listItems(store, { q: this.f.q, kind: this.f.art, archived: this.f.archiv === '1' }),
      );
    },
    gaps() {
      return TB.reviewGaps(store, store.today());
    },
    total() {
      return store.active('diary_entries').length;
    },
  },
  template: /*html*/ `
    <ui-page-head kicker="Verlauf" title="Projekttagebuch" sub="Chronik des Projekts, neueste Einträge oben. Gespeicherte Einträge werden nicht umgeschrieben, sondern ergänzt.">
      <router-link class="btn" to="/tagebuch/neu?art=woche"><ui-icon name="calendar" />Wochenrückblick</router-link>
      <router-link class="btn btn-primary" to="/tagebuch/neu"><ui-icon name="plus" />Neuer Eintrag</router-link>
    </ui-page-head>
    <div v-if="gaps.length" class="callout callout-flex callout-warn" role="note"><ui-icon name="alert" /><div>Wochenrückblick fehlt für: <template v-for="(g, i) in gaps" :key="g.label"><strong>{{ g.label }}</strong><template v-if="i < gaps.length - 1">, </template></template>. <router-link to="/tagebuch/neu?art=woche">Jetzt ausfüllen</router-link></div></div>
    <module-help topic="tagebuch" />
    <div class="card">
      <div class="filters">
        <div class="field"><label for="f-q">Suche</label><input id="f-q" type="search" v-model="f.q" placeholder="Text oder ID …"></div>
        <div class="field"><label for="f-art">Art</label>
          <select id="f-art" v-model="f.art"><option value="">alle</option><option value="tag">Tageseinträge</option><option value="woche">Wochenrückblicke</option></select></div>
        <div class="field"><label for="f-archiv">Anzeige</label>
          <select id="f-archiv" v-model="f.archiv"><option value="">aktive</option><option value="1">Archiv</option></select></div>
        <button v-if="filtered" class="btn btn-quiet" type="button" @click="resetFilters">Zurücksetzen</button>
      </div>
      <template v-if="groups.length">
        <section v-for="g in groups" :key="g.key" :aria-labelledby="'w-' + g.key" class="section-gap">
          <h2 :id="'w-' + g.key">{{ g.label }} <span class="small muted">({{ g.items.length }})</span></h2>
          <ul class="entry-list">
            <diary-entry v-for="e in g.reviews" :key="e.id" :e="e" />
            <diary-entry v-for="e in g.days" :key="e.id" :e="e" />
          </ul>
        </section>
      </template>
      <p v-else-if="f.archiv" class="muted">Keine archivierten Einträge.</p>
      <ui-empty v-else-if="total === 0" icon="book" title="Noch keine Einträge">
        <p>Schreiben Sie kurz auf, was heute war, zum Beispiel: „Telefonat mit Lieferant X: Spezifikation kommt 5 Tage später (→ R-001 angehoben)“.</p>
        <p><router-link class="btn btn-primary" to="/tagebuch/neu">Ersten Eintrag schreiben</router-link></p>
      </ui-empty>
      <p v-else class="muted">Keine Einträge für diese Auswahl.</p>
    </div>`,
};

export const DiaryShow = {
  components: { DiaryEntry },
  data: () => ({
    add: { kind: 'Ergänzung', body: '' },
    addErrors: {},
    reason: '',
    archiveErrors: {},
    kinds: TB.ADDITION_KINDS,
  }),
  computed: {
    item() {
      return TB.getDetail(store, Number(this.$route.params.id));
    },
  },
  methods: {
    addAddition() {
      const { data, errors } = parseForm(TB.additionSchema, this.add);
      this.addErrors = errors || {};
      if (errors) return;
      TB.addAddition(store, this.item.id, data);
      this.add = { kind: 'Ergänzung', body: '' };
      toast(`${data.kind} hinzugefügt.`);
    },
    archive() {
      const { data, errors } = parseForm(TB.archiveSchema, { reason: this.reason });
      this.archiveErrors = errors || {};
      if (errors) return;
      TB.archive(store, this.item.id, data.reason);
      toast('Eintrag archiviert.');
      this.$router.push('/tagebuch');
    },
    restore() {
      TB.restore(store, this.item.id);
      toast('Eintrag wiederhergestellt.');
    },
  },
  template: /*html*/ `
    <not-found v-if="!item" />
    <template v-else>
    <ui-page-head :title="item.kindLabel + ' vom ' + $date(item.entry_date)" :code="item.code">
      <template #crumbs><router-link to="/tagebuch">Projekttagebuch</router-link> › {{ item.code }}</template>
      <button v-if="item.archived_at" class="btn btn-sm" type="button" @click="restore"><ui-icon name="undo" /><span>Wiederherstellen</span></button>
    </ui-page-head>
    <div v-if="item.archived_at" class="callout" role="note"><ui-icon name="archive" /> Archiviert am {{ $dateTime(item.archived_at) }}. Begründung: {{ item.archive_reason }}</div>
    <div class="card"><ul class="entry-list"><diary-entry :e="item" :with-link="false" /></ul></div>
    <template v-if="!item.archived_at">
      <div class="card" id="ergaenzungen">
        <h2>Ergänzen oder korrigieren</h2>
        <p class="muted small">Der Eintrag oben bleibt unverändert; Ihre Ergänzung erscheint darunter mit Zeitstempel.</p>
        <form novalidate @submit.prevent="addAddition">
          <div class="form-grid">
            <ui-field name="kind" label="Art" type="select" :options="kinds" v-model="add.kind" cls="col-4" hint="Korrektur: Im Eintrag stand etwas Falsches. Ergänzung: Es ist etwas dazugekommen." />
            <ui-field name="body" label="Text" type="textarea" :rows="3" cls="col-12" required v-model="add.body" :error="addErrors.body" placeholder="z. B. Korrektur: Die Verschiebung beträgt 7, nicht 5 Tage (Mail von Nordlicht vom 16.01.)" hint="Wenn möglich mit Quelle. Der ursprüngliche Eintrag bleibt unverändert sichtbar." />
          </div>
          <div class="form-actions"><button class="btn btn-primary" type="submit">Hinzufügen</button></div>
        </form>
      </div>
      <div class="card">
        <h2>Archivieren</h2>
        <p class="muted small">Einträge werden nie gelöscht. Archivierte bleiben mit Begründung erhalten.</p>
        <form novalidate class="inline-add simple" @submit.prevent="archive">
          <ui-field name="reason" label="Begründung" required cls="" v-model="reason" :error="archiveErrors.reason" placeholder="z. B. Doppelt erfasst, siehe TB-014" />
          <button class="btn btn-quiet" type="submit"><ui-icon name="archive" />Archivieren</button>
        </form>
      </div>
    </template>
    <refs-panel type="diary_entry" :id="item.id" :readonly="Boolean(item.archived_at)" />
    <history-panel type="diary_entry" :id="item.id" />
    </template>`,
};

// Neuer Eintrag (gespeicherte Einträge sind unveränderlich: kein Bearbeiten-Formular)
export const DiaryNew = {
  data() {
    const week = this.$route.query.art === 'woche';
    return {
      values: {
        ...toFormValues({}, TB.FIELDS),
        kind: week ? 'woche' : 'tag',
        entry_date: store.today(),
      },
      errors: {},
      groups: FORMS['tagebuch/form'],
      options: {
        kindOptions: TB.KINDS.map((k) => ({ value: k, label: TB.KIND_LABEL[k] })),
        ampelOptions: [
          { value: '', label: '– keine –' },
          { value: 'gruen', label: 'Grün – im Plan' },
          { value: 'gelb', label: 'Gelb – Gefahr' },
          { value: 'rot', label: 'Rot – Plan verfehlt' },
        ],
      },
    };
  },
  methods: {
    save() {
      const { data, errors } = parseForm(TB.schema, this.values);
      const extra = data ? TB.validate(data) : null;
      this.errors = { ...errors, ...extra };
      if (errors || extra) return;
      const id = TB.create(store, data);
      toast('Eintrag gespeichert.');
      this.$router.push(`/tagebuch/${id}`);
    },
  },
  template: /*html*/ `
    <ui-page-head :title="values.kind === 'woche' ? 'Neuer Wochenrückblick' : 'Neuer Tagebucheintrag'" sub="Gespeicherte Einträge werden nicht mehr verändert, nur ergänzt. Prüfen Sie den Text vor dem Speichern.">
      <template #crumbs><router-link to="/tagebuch">Projekttagebuch</router-link> › Neu</template>
    </ui-page-head>
    <module-help topic="tagebuch" />
    <form-shell :errors="errors" cancel-to="/tagebuch" no-legend @submit="save">
      <form-cards :groups="groups" :values="values" :errors="errors" :options="options" />
    </form-shell>`,
};

export const routes = [
  { path: '/tagebuch', component: DiaryList, meta: { title: 'Projekttagebuch' } },
  { path: '/tagebuch/neu', component: DiaryNew, meta: { title: 'Neuer Tagebucheintrag' } },
  { path: '/tagebuch/:id(\\d+)', component: DiaryShow, meta: { title: 'Tagebucheintrag' } },
];
