// Arbeitspakete: Baumliste, Detail (Checklisten, Abhängigkeiten), Formular
import { store, readyPaths } from '../context.mjs';
import { toast, confirmAction } from '../ui/components.mjs';
import { parseForm, toFormValues } from '../lib/validate.mjs';
import { queryFilters } from '../ui/register.mjs';
import { AMPEL_OPTIONS, toOptions, flags } from '../lib/options.mjs';
import * as W from '../logic/workpackages.mjs';
import { FORMS } from '../forms.mjs';

readyPaths.add('/arbeitspakete');

const metaOpts = () => ({
  tolerancePct: store.get('projects', 1)?.tolerance_budget_pct ?? undefined,
});
const hintCount = (n) => `${n} ${n === 1 ? 'Hinweis' : 'Hinweise'}`;

export const WpList = {
  mixins: [queryFilters(['q', 'status', 'ampel', 'luecken', 'archiv'])],
  data: () => ({ statuses: W.STATUSES }),
  computed: {
    all() {
      return W.listWithMeta(store, store.today(), metaOpts());
    },
    rows() {
      const f = this.f;
      const filtered = Boolean(f.q || f.status || f.ampel || f.luecken);
      const q = f.q.toLowerCase();
      return this.all
        .filter(
          (r) =>
            (!f.status || r.status === f.status) &&
            (!f.ampel || r.ampel.value === f.ampel) &&
            (!f.luecken || r.hints.length) &&
            (!q || `${r.code} ${r.title} ${r.responsible.join(' ')}`.toLowerCase().includes(q)),
        )
        .map((r) => ({ ...r, indent: filtered ? 0 : Math.min(r.depth, 5) }));
    },
    archived() {
      return W.listArchived(store);
    },
  },
  methods: {
    hintCount,
    setStatus(r, s) {
      W.setStatus(store, r.id, s);
    },
    restore(r) {
      W.setArchived(store, r.id, false);
      toast('Arbeitspaket wiederhergestellt.');
    },
  },
  template: /*html*/ `
    <ui-page-head kicker="Planung" title="Arbeitspakete" sub="Projektstrukturplan: das Projekt in überschaubare Pakete zerlegt. Pro Paket ein Verantwortlicher, ein Ergebnis, ein Termin.">
      <router-link class="btn" to="/raci"><ui-icon name="grid" />RACI-Matrix</router-link>
      <router-link class="btn btn-primary" to="/arbeitspakete/neu"><ui-icon name="plus" />Neues Arbeitspaket</router-link>
    </ui-page-head>
    <module-help topic="arbeitspakete" />
    <div class="card">
      <div class="filters">
        <div class="field"><label for="f-q">Suche</label><input id="f-q" type="search" v-model="f.q" placeholder="ID, Titel, Verantwortlicher …"></div>
        <div class="field"><label for="f-status">Status</label>
          <select id="f-status" v-model="f.status"><option value="">alle</option><option v-for="s in statuses" :key="s" :value="s">{{ s }}</option></select></div>
        <div class="field"><label for="f-ampel">Ampel</label>
          <select id="f-ampel" v-model="f.ampel"><option value="">alle</option><option value="gruen">Im Plan</option><option value="gelb">Gefahr</option><option value="rot">Plan verfehlt</option></select></div>
        <div class="field"><label for="f-luecken">Lücken</label>
          <select id="f-luecken" v-model="f.luecken"><option value="">alle</option><option value="1">nur mit Hinweisen</option></select></div>
        <div class="field"><label for="f-archiv">Anzeige</label>
          <select id="f-archiv" v-model="f.archiv"><option value="">aktive</option><option value="1">Archiv</option></select></div>
        <button v-if="filtered" class="btn btn-quiet" type="button" @click="resetFilters">Zurücksetzen</button>
      </div>
      <template v-if="f.archiv">
        <div v-if="archived.length" class="table-wrap"><table class="table compact">
          <thead><tr><th>ID</th><th>Arbeitspaket</th><th><span class="visually-hidden">Aktion</span></th></tr></thead>
          <tbody>
            <tr v-for="r in archived" :key="r.id" class="row-archived"><td class="code">{{ r.code }}</td><td><router-link :to="'/arbeitspakete/' + r.id">{{ r.title }}</router-link></td>
              <td class="nowrap"><button class="btn btn-sm" type="button" @click="restore(r)"><ui-icon name="undo" /><span>Wiederherstellen</span></button></td></tr>
          </tbody>
        </table></div>
        <p v-else class="muted">Keine archivierten Arbeitspakete.</p>
      </template>
      <div v-else-if="rows.length" class="table-wrap"><table class="table compact">
        <thead><tr>
          <th>ID</th><th>Arbeitspaket</th><th>Verantwortlich (A)</th><th>Zeitraum</th>
          <th class="num">Aufwand PT <span class="visually-hidden">(Plan / Ist / Rest)</span><div class="small muted">Plan / Ist / Rest</div></th>
          <th>Status</th><th>Fortschritt</th><th>Ampel</th>
        </tr></thead>
        <tbody>
          <tr v-for="r in rows" :key="r.id" :class="{ 'is-parent': r.hasChildren }">
            <td class="code">{{ r.code }}</td>
            <td class="col-title"><div :class="'lvl-' + r.indent">
              <router-link class="tree-title" :to="'/arbeitspakete/' + r.id">{{ r.title }}</router-link>
              <div v-if="r.hints.length" class="small muted" :title="r.hints.join('; ')"><ui-icon name="alert" /> {{ hintCount(r.hints.length) }}</div>
            </div></td>
            <td>{{ r.responsible.join(', ') || '–' }}</td>
            <td class="nowrap"><template v-if="r.start_date || r.end_date">{{ $date(r.start_date) || '?' }} – {{ $date(r.end_date) || '?' }}</template><template v-else>–</template>
              <div v-if="r.overdue"><ui-overdue flag /></div></td>
            <td class="num nowrap" :title="r.hasChildren ? 'Summe der Unterpakete' : null">{{ $num(r.effort_plan) || '–' }} / {{ $num(r.effort_actual) || '–' }} / {{ $num(r.effort_rest) || '–' }}<template v-if="r.hasChildren"> Σ</template></td>
            <td><ui-status v-if="r.hasChildren" :value="r.status" /><ui-status-select v-else :value="r.status" :options="statuses" :label="'Status von ' + r.code" @change="setStatus(r, $event)" /></td>
            <td class="nowrap"><ui-progress :value="r.progress" /></td>
            <td :title="r.ampel.reason"><ui-ampel :value="r.ampel.value" :manual="r.ampel.manual" /></td>
          </tr>
        </tbody>
      </table></div>
      <ui-empty v-else-if="all.length === 0" icon="tree" title="Noch keine Arbeitspakete">
        <p>Zerlegen Sie das Projekt in überschaubare Pakete mit je einem Verantwortlichen, einem Ergebnis und einem Termin. Typisch für Client-Server-Projekte: Anforderungen &amp; Architektur, Infrastruktur, Server, Client, Integration &amp; Test, Rollout, Betriebsübergabe, Projektsteuerung.</p>
        <p><router-link class="btn btn-primary" to="/arbeitspakete/neu">Erstes Arbeitspaket anlegen</router-link></p>
      </ui-empty>
      <p v-else class="muted">Keine Arbeitspakete für diese Auswahl.</p>
    </div>`,
};

const Checklist = {
  props: { items: Array, title: String, readonly: Boolean },
  methods: {
    toggle(i) {
      W.toggleChecklistItem(store, i.id);
    },
    async remove(i) {
      if (await confirmAction(`Eintrag „${i.text}“ entfernen?`))
        W.archiveChecklistItem(store, i.id);
    },
  },
  template: /*html*/ `
    <h3>{{ title }}</h3>
    <ul v-if="items.length" class="checklist">
      <li v-for="i in items" :key="i.id" :class="{ done: i.done }">
        <button class="check-toggle" type="button" :disabled="readonly" @click="toggle(i)" :aria-pressed="i.done ? 'true' : 'false'" :aria-label="(i.done ? 'Als offen markieren' : 'Als erledigt markieren') + ': ' + i.text"><ui-icon :name="i.done ? 'check-circle' : 'circle'" /></button>
        <span class="check-text">{{ i.text }}<span v-if="i.done" class="visually-hidden"> (erledigt)</span></span>
        <button v-if="!readonly" class="btn btn-quiet btn-sm" type="button" @click="remove(i)"><ui-icon name="archive" /><span class="visually-hidden">Entfernen</span></button>
      </li>
    </ul>
    <p v-else class="muted small">Noch keine Einträge.</p>`,
};

export const WpShow = {
  components: { Checklist },
  data() {
    return {
      statuses: W.STATUSES,
      list: { kind: 'deliverable', text: '' },
      listErrors: {},
      dep: '',
      depError: '',
      kinds: [
        { value: 'deliverable', label: 'Lieferobjekt' },
        { value: 'criterion', label: 'Abnahmekriterium' },
      ],
    };
  },
  computed: {
    id() {
      return Number(this.$route.params.id);
    },
    row() {
      return W.get(store, this.id);
    },
    all() {
      return W.listWithMeta(store, store.today(), metaOpts());
    },
    wp() {
      const r = this.row;
      if (!r) return null;
      return (
        this.all.find((x) => x.id === r.id) || {
          ...r,
          hints: [],
          ampel: { value: null },
          responsible: [],
          executors: [],
        }
      );
    },
    parent() {
      return this.all.find((r) => r.id === this.row.parent_id) || null;
    },
    children() {
      return this.all.filter((r) => r.parent_id === this.id);
    },
    checklist() {
      return W.listChecklist(store, this.id);
    },
    deps() {
      return W.listDependencies(store, this.id);
    },
    milestones() {
      return W.milestonesOf(store, this.id);
    },
    depOptions() {
      const taken = new Set([this.id, ...this.deps.predecessors.map((p) => p.id)]);
      return [{ value: '', label: '– Arbeitspaket wählen –' }, ...W.options(store, taken)];
    },
  },
  methods: {
    setStatus(s) {
      W.setStatus(store, this.id, s);
    },
    addItem() {
      const { data, errors } = parseForm(W.checklistSchema, this.list);
      this.listErrors = errors || {};
      if (errors) return;
      W.addChecklistItem(store, this.id, data);
      this.list.text = '';
    },
    addDep() {
      if (!this.dep) return;
      const res = W.addDependency(store, this.id, Number(this.dep));
      this.depError = res.ok ? '' : res.error;
      if (res.ok) this.dep = '';
    },
    async removeDep(p) {
      if (await confirmAction(`Abhängigkeit von ${p.code} entfernen?`, { label: 'Entfernen' }))
        W.removeDependency(store, p.dep_id);
    },
    archive() {
      W.setArchived(store, this.id, true);
      toast('Arbeitspaket archiviert.');
      this.$router.push('/arbeitspakete');
    },
    restore() {
      W.setArchived(store, this.id, false);
      toast('Arbeitspaket wiederhergestellt.');
    },
  },
  template: /*html*/ `
    <not-found v-if="!row" />
    <template v-else>
    <ui-page-head :title="wp.title" :code="wp.code">
      <template #crumbs><router-link to="/arbeitspakete">Arbeitspakete</router-link><template v-if="parent"> › <router-link :to="'/arbeitspakete/' + parent.id">{{ parent.code }}</router-link></template> › {{ wp.code }}</template>
      <template #title><ui-badge v-if="wp.archived_at" tone="muted" icon="archive" label="archiviert" /></template>
      <detail-actions :archived="Boolean(wp.archived_at)" :edit-to="'/arbeitspakete/' + wp.id + '/bearbeiten'" :archive-text="'Arbeitspaket „' + wp.code + ' ' + wp.title + '“ archivieren? Es lässt sich jederzeit wiederherstellen.'" @archive="archive" @restore="restore">
        <router-link class="btn" :to="'/arbeitspakete/neu?parent=' + wp.id"><ui-icon name="plus" />Unterpaket</router-link>
      </detail-actions>
    </ui-page-head>
    <div v-if="wp.hints.length && !wp.archived_at" class="card">
      <h2>Noch offen</h2>
      <p class="muted small">Empfohlene Angaben, die noch fehlen. Speichern geht auch ohne sie.</p>
      <ui-hints :list="wp.hints" />
      <p><router-link class="btn btn-sm" :to="'/arbeitspakete/' + wp.id + '/bearbeiten'"><ui-icon name="edit" />Jetzt ergänzen</router-link> <router-link class="btn btn-sm btn-quiet" to="/raci">RACI-Matrix</router-link></p>
    </div>
    <div class="grid grid-2">
      <div class="card">
        <h2>Steckbrief</h2>
        <dl class="kv">
          <dt>Verantwortlich (A)</dt><dd>{{ wp.responsible.join(', ') || '–' }} <router-link class="small" to="/raci">in der RACI-Matrix ändern</router-link></dd>
          <dt>Ausführende (R)</dt><dd>{{ wp.executors.join(', ') || '–' }}</dd>
          <dt>Zeitraum</dt><dd>{{ $date(wp.start_date) || '?' }} – {{ $date(wp.end_date) || '?' }} <ui-overdue :flag="wp.overdue" /></dd>
          <dt>Aufwand PT<template v-if="wp.hasChildren"> (Σ)</template></dt><dd>geplant {{ $num(wp.effort_plan) || '–' }} · Ist {{ $num(wp.effort_actual) || '–' }} · Rest {{ $num(wp.effort_rest) || '–' }}</dd>
          <dt>Status</dt><dd><ui-status v-if="wp.hasChildren || wp.archived_at" :value="wp.status" /><ui-status-select v-else :value="wp.status" :options="statuses" @change="setStatus" /></dd>
          <dt>Fortschritt</dt><dd><ui-progress :value="wp.progress" /></dd>
          <dt>Ampel</dt><dd><ui-ampel :value="wp.ampel.value" :manual="wp.ampel.manual" /><div v-if="wp.ampel.reason" class="small muted">{{ wp.ampel.manual ? 'Begründung: ' : 'Grund: ' }}{{ wp.ampel.reason }}</div></dd>
        </dl>
      </div>
      <div class="card">
        <h2>Ziel / Ergebnis</h2>
        <ref-text v-if="wp.goal" :text="wp.goal" />
        <p v-else class="muted">Noch nicht erfasst. Was liegt vor, wenn dieses Paket fertig ist?</p>
        <template v-if="wp.inputs"><h3 class="card-sub">Eingaben / Voraussetzungen</h3><ref-text :text="wp.inputs" /></template>
        <template v-if="wp.risks_note"><h3 class="card-sub">Risiken / Hinweise</h3><ref-text :text="wp.risks_note" /></template>
        <template v-if="wp.open_points"><h3 class="card-sub">Offene Punkte</h3><ref-text :text="wp.open_points" /></template>
      </div>
    </div>
    <div class="card" id="checklisten-card">
      <h2>Lieferobjekte und Abnahmekriterien</h2>
      <div class="grid grid-2">
        <div><checklist :items="checklist.deliverables" title="Lieferobjekte" :readonly="Boolean(wp.archived_at)" /></div>
        <div><checklist :items="checklist.criteria" title="Abnahmekriterien („fertig, wenn …“)" :readonly="Boolean(wp.archived_at)" /></div>
      </div>
      <form v-if="!wp.archived_at" class="inline-add three" novalidate @submit.prevent="addItem">
        <ui-field name="kind" label="Liste" type="select" :options="kinds" v-model="list.kind" cls="" />
        <ui-field name="text" label="Eintrag" v-model="list.text" :error="listErrors.text" required cls="" />
        <span></span>
        <button class="btn" type="submit"><ui-icon name="plus" />Hinzufügen</button>
      </form>
    </div>
    <div v-if="children.length" class="card">
      <h2>Unterpakete</h2>
      <div class="table-wrap"><table class="table">
        <thead><tr><th>ID</th><th>Arbeitspaket</th><th>Status</th><th>Fortschritt</th><th>Ampel</th></tr></thead>
        <tbody><tr v-for="c in children" :key="c.id"><td class="code">{{ c.code }}</td><td><router-link :to="'/arbeitspakete/' + c.id">{{ c.title }}</router-link></td><td><ui-status :value="c.status" /></td><td class="nowrap"><ui-progress :value="c.progress" /></td><td><ui-ampel :value="c.ampel.value" :manual="c.ampel.manual" /></td></tr></tbody>
      </table></div>
    </div>
    <div class="card" id="abhaengigkeiten">
      <h2>Abhängigkeiten und Meilensteine</h2>
      <div class="grid grid-3">
        <div>
          <h3>Abhängig von</h3>
          <ul v-if="deps.predecessors.length" class="list-plain">
            <li v-for="p in deps.predecessors" :key="p.dep_id"><router-link :to="'/arbeitspakete/' + p.id"><span class="code">{{ p.code }}</span> {{ p.title }}</router-link>
              <span v-if="p.end_date && wp.start_date && p.end_date > wp.start_date" class="small"> <ui-badge tone="warn" icon="alert" :label="'Vorgänger endet ' + $date(p.end_date)" /></span>
              <button v-if="!wp.archived_at" class="btn btn-quiet btn-sm" type="button" @click="removeDep(p)"><ui-icon name="x" /><span>Entfernen</span></button></li>
          </ul>
          <p v-else class="muted small">Keine Vorgänger.</p>
        </div>
        <div>
          <h3>Voraussetzung für</h3>
          <ul v-if="deps.successors.length" class="list-plain"><li v-for="s in deps.successors" :key="s.dep_id"><router-link :to="'/arbeitspakete/' + s.id"><span class="code">{{ s.code }}</span> {{ s.title }}</router-link></li></ul>
          <p v-else class="muted small">Kein Paket hängt von diesem ab.</p>
        </div>
        <div>
          <h3>Meilensteine</h3>
          <ul v-if="milestones.length" class="list-plain"><li v-for="m in milestones" :key="m.id"><router-link :to="'/meilensteine/' + m.id"><span class="code">{{ m.code }}</span> {{ m.title }}</router-link></li></ul>
          <p v-else class="muted small">Mit keinem Meilenstein verknüpft. Die Verknüpfung legen Sie am <router-link to="/meilensteine">Meilenstein</router-link> an.</p>
        </div>
      </div>
      <form v-if="!wp.archived_at" class="inline-add simple" @submit.prevent="addDep">
        <ui-field name="depends_on_id" label="Neue Abhängigkeit: dieses Paket kann erst nach … fertig/gestartet werden" type="select" :options="depOptions" v-model="dep" :error="depError" cls="" />
        <button class="btn" type="submit"><ui-icon name="plus" />Hinzufügen</button>
      </form>
    </div>
    <refs-panel type="work_package" :id="wp.id" :readonly="Boolean(wp.archived_at)" />
    <history-panel type="work_package" :id="wp.id" />
    </template>`,
};

const NUMERIC_DEFAULTS = { status: 'offen', progress: '0', parent_id: '', ampel_override: '' };

export const WpForm = {
  data() {
    const id = this.$route.params.id ? Number(this.$route.params.id) : null;
    const item = id ? W.get(store, id) : null;
    const exclude = item
      ? new Set([item.id, ...W.descendantIds(W.allRows(store), item.id)])
      : new Set();
    const values = item
      ? toFormValues(item, W.FIELDS)
      : { ...toFormValues({}, W.FIELDS), ...NUMERIC_DEFAULTS };
    if (!item && this.$route.query.parent) values.parent_id = String(this.$route.query.parent);
    return {
      id,
      item,
      values,
      errors: {},
      groups: FORMS['arbeitspakete/form'],
      rec: flags(W.RECOMMENDED),
      options: {
        parentOptions: [{ value: '', label: '– oberste Ebene –' }, ...W.options(store, exclude)],
        statusOptions: toOptions(W.STATUSES),
        ampelOptions: AMPEL_OPTIONS,
      },
    };
  },
  methods: {
    save() {
      const { data, errors } = parseForm(W.workPackageSchema, this.values);
      let extra = data ? W.validate(data) : null;
      if (data) {
        const p = W.checkParent(store, data.parent_id, this.id);
        if (p) extra = { ...extra, parent_id: p };
      }
      this.errors = { ...errors, ...extra };
      if (errors || extra) return;
      if (this.item) {
        W.update(store, this.id, data);
        toast('Arbeitspaket gespeichert.');
        this.$router.push(`/arbeitspakete/${this.id}`);
      } else {
        const id = W.create(store, data);
        toast('Arbeitspaket angelegt.');
        this.$router.push(`/arbeitspakete/${id}`);
      }
    },
  },
  template: /*html*/ `
    <not-found v-if="id && !item" />
    <template v-else>
    <ui-page-head :title="item ? item.code + ' bearbeiten' : 'Neues Arbeitspaket'">
      <template #crumbs><router-link to="/arbeitspakete">Arbeitspakete</router-link> › <template v-if="item"><router-link :to="'/arbeitspakete/' + item.id">{{ item.code }}</router-link> › Bearbeiten</template><template v-else>Neu</template></template>
    </ui-page-head>
    <module-help topic="arbeitspakete" />
    <form-shell :errors="errors" :cancel-to="item ? '/arbeitspakete/' + item.id : '/arbeitspakete'" gap-module="arbeitspakete" @submit="save">
      <form-cards :groups="groups" :values="values" :errors="errors" :rec="rec" :options="options" />
    </form-shell>
    </template>`,
};

export const routes = [
  { path: '/arbeitspakete', component: WpList, meta: { title: 'Arbeitspakete' } },
  { path: '/arbeitspakete/neu', component: WpForm, meta: { title: 'Neues Arbeitspaket' } },
  { path: '/arbeitspakete/:id(\\d+)', component: WpShow, meta: { title: 'Arbeitspaket' } },
  {
    path: '/arbeitspakete/:id(\\d+)/bearbeiten',
    component: WpForm,
    meta: { title: 'Arbeitspaket bearbeiten' },
  },
];
