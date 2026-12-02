// Lessons Learned: Liste mit Arten, Detail, Formular
import { store, readyPaths } from '../context.mjs';
import { toast } from '../ui/components.mjs';
import { queryFilters } from '../ui/register.mjs';
import { registerForm } from '../ui/registerform.mjs';
import { toOptions, flags } from '../lib/options.mjs';
import * as L from '../logic/lessons.mjs';

readyPaths.add('/lessons');

const hintCount = (n) => `${n} ${n === 1 ? 'Hinweis' : 'Hinweise'}`;
const trunc = (s, n) => (s && s.length > n ? s.slice(0, n - 1) + '…' : s);

export const LessonList = {
  mixins: [queryFilters(['q', 'kategorie', 'meilenstein', 'gruppe', 'archiv'])],
  data: () => ({ categories: L.CATEGORIES }),
  computed: {
    art() {
      return L.KINDS.includes(this.$route.query.art) ? this.$route.query.art : '';
    },
    rows() {
      const q = this.$route.query;
      return L.listItems(store, {
        q: this.f.q,
        kind: this.art,
        category: this.f.kategorie,
        milestone: this.f.meilenstein,
        archived: this.f.archiv === '1',
        sort: q.sort,
        dir: q.dir,
      });
    },
    groups() {
      return this.f.gruppe === 'meilenstein'
        ? L.groupByMilestone(this.rows)
        : [{ key: 'alle', label: null, items: this.rows }];
    },
    counts() {
      return L.counts(store);
    },
    missingRetro() {
      return L.milestonesWithoutRetro(store);
    },
    milestoneOptions() {
      return L.milestoneOptions(store);
    },
    tabs() {
      const c = this.counts;
      const to = (art) => ({ path: '/lessons', query: art ? { art } : {} });
      return [
        { to: to(''), label: `Alle (${c.alle})`, key: 'alle' },
        { to: to('lesson'), label: `Erkenntnisse (${c.lesson})`, key: 'lesson' },
        { to: to('retro'), label: `Meilenstein-Retros (${c.retro})`, key: 'retro' },
      ];
    },
  },
  methods: { hintCount, trunc },
  template: /*html*/ `
    <ui-page-head kicker="Verlauf" title="Lessons Learned" sub="Erkenntnisse laufend sammeln, nicht erst am Projektende, und nach jedem Meilenstein kurz reflektieren.">
      <router-link class="btn" to="/lessons/neu?art=retro"><ui-icon name="bulb" />Neue Retro</router-link>
      <router-link class="btn btn-primary" to="/lessons/neu"><ui-icon name="plus" />Neue Erkenntnis</router-link>
    </ui-page-head>
    <ui-tabs :items="tabs" :active="art || 'alle'" />
    <div v-if="missingRetro.length" class="callout callout-flex callout-warn" role="note"><ui-icon name="alert" /><div>Für {{ missingRetro.length === 1 ? 'diesen abgenommenen Meilenstein' : 'diese abgenommenen Meilensteine' }} gibt es noch keine Retro:
      <template v-for="(m, i) in missingRetro" :key="m.id"><router-link :to="'/lessons/neu?art=retro&meilenstein=' + m.id"><strong>{{ m.code }}</strong> {{ m.title }}</router-link><template v-if="i < missingRetro.length - 1">, </template></template></div></div>
    <module-help topic="lessons" :variant="art || 'default'" />
    <div class="card">
      <div class="filters">
        <div class="field"><label for="f-q">Suche</label><input id="f-q" type="search" v-model="f.q" placeholder="ID, Titel, Text …"></div>
        <div class="field"><label for="f-kat">Kategorie</label>
          <select id="f-kat" v-model="f.kategorie"><option value="">alle</option><option v-for="c in categories" :key="c" :value="c">{{ c }}</option></select></div>
        <div class="field"><label for="f-ms">Meilenstein</label>
          <select id="f-ms" v-model="f.meilenstein"><option value="">alle</option><option v-for="o in milestoneOptions" :key="o.value" :value="o.value">{{ o.label }}</option></select></div>
        <div class="field"><label for="f-gruppe">Gruppierung</label>
          <select id="f-gruppe" v-model="f.gruppe"><option value="">keine</option><option value="meilenstein">nach Meilenstein</option></select></div>
        <div class="field"><label for="f-archiv">Anzeige</label>
          <select id="f-archiv" v-model="f.archiv"><option value="">aktive</option><option value="1">Archiv</option></select></div>
        <button v-if="filtered" class="btn btn-quiet" type="button" @click="resetFilters">Zurücksetzen</button>
      </div>
      <div v-if="rows.length" class="table-wrap"><table class="table compact">
        <thead><tr><sort-th label="ID" k="code" def="date" /><sort-th label="Titel" k="title" def="date" /><th scope="col">Art</th><sort-th label="Kategorie" k="category" def="date" /><sort-th label="Meilenstein" k="milestone" def="date" /><sort-th label="Datum" k="date" def="date" /><th scope="col">Maßnahmen</th></tr></thead>
        <tbody v-for="g in groups" :key="g.key">
          <tr v-if="g.label" class="group-row"><th colspan="7" scope="colgroup">{{ g.label }} <span class="small muted">({{ g.items.length }})</span></th></tr>
          <tr v-for="l in g.items" :key="l.id" :class="{ 'row-archived': l.archived_at }">
            <td class="code">{{ l.code }}</td>
            <td><router-link :to="'/lessons/' + l.id"><strong>{{ l.title }}</strong></router-link>
              <div v-if="l.recommendation || l.learned" class="small muted">{{ trunc(l.recommendation || l.learned, 110) }}</div>
              <div v-if="l.hints.length" class="small muted" :title="l.hints.join(' ')"><ui-icon name="alert" /> {{ hintCount(l.hints.length) }}</div></td>
            <td><ui-badge :tone="l.kind === 'retro' ? 'info' : 'muted'" :icon="l.kind === 'retro' ? 'bulb' : 'info'" :label="l.kindLabel" /></td>
            <td>{{ l.category || '–' }}</td>
            <td><router-link v-if="l.milestone" :to="'/meilensteine/' + l.milestone.id">{{ l.milestone.code }}</router-link><template v-else>–</template></td>
            <td class="nowrap">{{ $date(l.lesson_date) }}</td>
            <td>{{ l.measures || '–' }}</td>
          </tr>
        </tbody>
      </table></div>
      <p v-else-if="f.archiv" class="muted">Keine archivierten Einträge.</p>
      <ui-empty v-else-if="counts.alle === 0" icon="bulb" title="Noch keine Lessons Learned">
        <p>Halten Sie fest, was künftige Projekte wissen sollten, zum Beispiel „Spezifikation des Lieferanten kam 5 Tage zu spät. Ursache: kein verbindlicher Liefertermin im Vertrag. Empfehlung: Termine mit Konventionalstrafe vereinbaren.“</p>
        <p><router-link class="btn btn-primary" to="/lessons/neu">Erste Erkenntnis erfassen</router-link></p>
      </ui-empty>
      <p v-else class="muted">Keine Einträge für diese Auswahl.</p>
    </div>`,
};

const BLOCKS = [
  ['what_happened', 'Was ist passiert?'],
  ['went_well', 'Was lief gut?'],
  ['went_bad', 'Was lief schlecht?'],
  ['cause', 'Ursache'],
  ['learned', 'Was haben wir gelernt?'],
  ['recommendation', 'Empfehlung für künftige Projekte'],
  ['next_steps', 'Was probieren wir ab jetzt anders?'],
];

export const LessonShow = {
  data: () => ({ blocks: BLOCKS }),
  computed: {
    item() {
      return L.getDetail(store, Number(this.$route.params.id));
    },
    empty() {
      return !BLOCKS.some(([k]) => this.item[k]);
    },
  },
  methods: {
    archive() {
      L.register.setArchived(store, this.item.id, true);
      toast('Eintrag archiviert.');
      this.$router.push('/lessons');
    },
    restore() {
      L.register.setArchived(store, this.item.id, false);
      toast('Eintrag wiederhergestellt.');
    },
  },
  template: /*html*/ `
    <not-found v-if="!item" />
    <template v-else>
    <ui-page-head :title="item.title" :code="item.code">
      <template #crumbs><router-link to="/lessons">Lessons Learned</router-link> › {{ item.code }}</template>
      <template #title><ui-badge v-if="item.archived_at" tone="muted" icon="archive" label="archiviert" /></template>
      <detail-actions :archived="Boolean(item.archived_at)" :edit-to="'/lessons/' + item.id + '/bearbeiten'" :archive-text="'Eintrag „' + item.code + ' ' + item.title + '“ archivieren? Er lässt sich jederzeit wiederherstellen.'" @archive="archive" @restore="restore">
        <router-link class="btn" :to="'/aufgaben/neu?von=lesson:' + item.id"><ui-icon name="list-check" />Maßnahme als Aufgabe anlegen</router-link>
      </detail-actions>
    </ui-page-head>
    <hints-card v-if="!item.archived_at" :hints="item.hints" :edit-to="'/lessons/' + item.id + '/bearbeiten'" />
    <div class="grid grid-2">
      <div class="card">
        <h2>Eckdaten</h2>
        <dl class="kv">
          <dt>Art</dt><dd>{{ item.kindLabel }}</dd>
          <dt>Datum</dt><dd>{{ $date(item.lesson_date) }}</dd>
          <dt>Meilenstein</dt><dd><router-link v-if="item.milestone" :to="'/meilensteine/' + item.milestone.id">{{ item.milestone.code }} {{ item.milestone.title }}</router-link><template v-else>–</template></dd>
          <dt>Kategorie</dt><dd>{{ item.category || '–' }}</dd>
          <dt>Betroffene Bereiche</dt><dd>{{ item.areas || '–' }}</dd>
          <dt>Maßnahmen (Aufgaben)</dt><dd>{{ item.measures || 'keine verknüpft' }}</dd>
        </dl>
      </div>
      <div class="card">
        <h2>Rückblick</h2>
        <template v-for="[k, label] in blocks" :key="k"><template v-if="item[k]"><h3 class="card-sub">{{ label }}</h3><ref-text :text="item[k]" /></template></template>
        <p v-if="empty" class="muted">Noch nichts festgehalten.</p>
      </div>
    </div>
    <refs-panel type="lesson" :id="item.id" :readonly="Boolean(item.archived_at)" />
    <history-panel type="lesson" :id="item.id" />
    </template>`,
};

const kindOf = (vm) =>
  vm.item?.kind || vm.values?.kind || (vm.$route.query.art === 'retro' ? 'retro' : 'lesson');

export const LessonForm = registerForm({
  base: '/lessons',
  crumb: 'Lessons Learned',
  label: 'Lessons Learned',
  newTitle: (vm) => (kindOf(vm) === 'retro' ? 'Neue Meilenstein-Retro' : 'Neue Erkenntnis'),
  form: 'lessons/form',
  help: 'lessons',
  helpVariant: (vm) => kindOf(vm),
  gap: 'lessons',
  register: L.register,
  fields: L.FIELDS,
  schema: L.schema,
  rec: (values) => flags(L.RECOMMENDED[values.kind] || {}),
  defaults: (vm) => ({
    kind: vm.$route.query.art === 'retro' ? 'retro' : 'lesson',
    lesson_date: store.today(),
    milestone_id: String(vm.$route.query.meilenstein || ''),
  }),
  options: () => ({
    kindOptions: L.KINDS.map((k) => ({ value: k, label: L.KIND_LABEL[k] })),
    milestoneOptions: [{ value: '', label: '– keiner –' }, ...L.milestoneOptions(store)],
    categoryOptions: [{ value: '', label: '– keine –' }, ...toOptions(L.CATEGORIES)],
  }),
  validate: (d) => {
    const e = L.checkMilestone(store, d.milestone_id);
    return e ? { milestone_id: e } : null;
  },
  sourceLabel: 'Der Eintrag',
  msg: { created: 'Eintrag angelegt.', saved: 'Eintrag gespeichert.' },
});

export const routes = [
  { path: '/lessons', component: LessonList, meta: { title: 'Lessons Learned' } },
  { path: '/lessons/neu', component: LessonForm, meta: { title: 'Neue Erkenntnis' } },
  { path: '/lessons/:id(\\d+)', component: LessonShow, meta: { title: 'Lessons Learned' } },
  {
    path: '/lessons/:id(\\d+)/bearbeiten',
    component: LessonForm,
    meta: { title: 'Lessons Learned bearbeiten' },
  },
];
