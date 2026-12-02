// Abnahmen: Liste, Detail mit Kriterienprüfung und Mängeln, Formular
import { store, readyPaths } from '../context.mjs';
import { toast, confirmAction } from '../ui/components.mjs';
import { queryFilters } from '../ui/register.mjs';
import { registerForm } from '../ui/registerform.mjs';
import { parseForm } from '../lib/validate.mjs';
import { toOptions, flags } from '../lib/options.mjs';
import * as AB from '../logic/acceptances.mjs';
import * as SH from '../logic/stakeholders.mjs';
import { FORMS } from '../forms.mjs';

readyPaths.add('/abnahmen');

const hintCount = (n) => `${n} ${n === 1 ? 'Hinweis' : 'Hinweise'}`;
const trunc = (s, n) => (s && s.length > n ? s.slice(0, n - 1) + '…' : s);
const changeMsg = (c) => (c ? ` Meilenstein ${c.code}: Status „${c.to}“.` : '');

export const AcceptanceList = {
  mixins: [queryFilters(['q', 'ergebnis', 'meilenstein', 'gruppe', 'archiv'])],
  data: () => ({ results: AB.RESULTS }),
  computed: {
    rows() {
      const q = this.$route.query;
      return AB.listItems(store, store.today(), {
        q: this.f.q,
        result: this.f.ergebnis,
        milestone: this.f.meilenstein,
        archived: this.f.archiv === '1',
        sort: q.sort,
        dir: q.dir,
      });
    },
    groups() {
      return this.f.gruppe === 'meilenstein'
        ? AB.groupByMilestone(this.rows)
        : [{ key: 'alle', label: null, items: this.rows }];
    },
    total() {
      return store.active('acceptances').length;
    },
    milestoneOptions() {
      return AB.milestoneOptions(store);
    },
  },
  methods: {
    hintCount,
    setResult(a, r) {
      const res = AB.update(store, a.id, { result: r });
      if (res.milestoneChange) toast(`Ergebnis gespeichert.${changeMsg(res.milestoneChange)}`);
    },
  },
  template: /*html*/ `
    <ui-page-head kicker="Verlauf" title="Abnahmen" sub="Prüfung der Abnahmekriterien je Meilenstein. Das Ergebnis setzt den Meilensteinstatus.">
      <router-link class="btn btn-primary" to="/abnahmen/neu"><ui-icon name="plus" />Neue Abnahme</router-link>
    </ui-page-head>
    <module-help topic="abnahmen" />
    <div class="card">
      <div class="filters">
        <div class="field"><label for="f-q">Suche</label><input id="f-q" type="search" v-model="f.q" placeholder="ID, Meilenstein, Abnehmender …"></div>
        <div class="field"><label for="f-ergebnis">Ergebnis</label>
          <select id="f-ergebnis" v-model="f.ergebnis"><option value="">alle</option><option v-for="r in results" :key="r" :value="r">{{ r }}</option></select></div>
        <div class="field"><label for="f-ms">Meilenstein</label>
          <select id="f-ms" v-model="f.meilenstein"><option value="">alle</option><option v-for="o in milestoneOptions" :key="o.value" :value="o.value">{{ o.label }}</option></select></div>
        <div class="field"><label for="f-gruppe">Gruppierung</label>
          <select id="f-gruppe" v-model="f.gruppe"><option value="">keine</option><option value="meilenstein">nach Meilenstein</option></select></div>
        <div class="field"><label for="f-archiv">Anzeige</label>
          <select id="f-archiv" v-model="f.archiv"><option value="">aktive</option><option value="1">Archiv</option></select></div>
        <button v-if="filtered" class="btn btn-quiet" type="button" @click="resetFilters">Zurücksetzen</button>
      </div>
      <div v-if="rows.length" class="table-wrap"><table class="table compact">
        <thead><tr><sort-th label="ID" k="code" def="date" /><sort-th label="Meilenstein" k="milestone" def="date" /><sort-th label="Datum" k="date" def="date" /><th scope="col">Kriterien</th><th scope="col">Mängel</th><sort-th label="Ergebnis" k="result" def="date" /></tr></thead>
        <tbody v-for="g in groups" :key="g.key">
          <tr v-if="g.label" class="group-row"><th colspan="6" scope="colgroup">{{ g.label }} <span class="small muted">({{ g.items.length }})</span></th></tr>
          <tr v-for="a in g.items" :key="a.id" :class="{ 'row-archived': a.archived_at }">
            <td class="code">{{ a.code }}</td>
            <td><router-link :to="'/abnahmen/' + a.id"><strong v-if="a.milestone">{{ a.milestone.code }} {{ a.milestone.title }}</strong><template v-else>–</template></router-link>
              <div v-if="a.hints.length" class="small muted" :title="a.hints.join(' ')"><ui-icon name="alert" /> {{ hintCount(a.hints.length) }}</div></td>
            <td class="nowrap">{{ $date(a.acceptance_date) || '–' }}</td>
            <td class="nowrap"><template v-if="a.stats.criteria">{{ a.stats.met }} von {{ a.stats.criteria }} erfüllt</template><template v-else>–</template></td>
            <td class="nowrap"><template v-if="a.stats.defects">{{ a.stats.defectsOpen }} offen von {{ a.stats.defects }}</template><template v-else>–</template></td>
            <td><ui-status v-if="a.archived_at" :value="a.result" /><ui-status-select v-else :value="a.result" :options="results" :label="'Ergebnis von ' + a.code" @change="setResult(a, $event)" /></td>
          </tr>
        </tbody>
      </table></div>
      <p v-else-if="f.archiv" class="muted">Keine archivierten Abnahmen.</p>
      <ui-empty v-else-if="total === 0" icon="stamp" title="Noch keine Abnahmen">
        <p>Eine Abnahme prüft einen Meilenstein gegen seine Abnahmekriterien, zum Beispiel „M-03 Pilot: 4 von 5 Kriterien erfüllt, 1 Mangel, abgenommen mit Mängeln bis 15.12.“.</p>
        <p><router-link class="btn btn-primary" to="/abnahmen/neu">Erste Abnahme anlegen</router-link> oder direkt am <router-link to="/meilensteine">Meilenstein</router-link> starten.</p>
      </ui-empty>
      <p v-else class="muted">Keine Abnahmen für diese Auswahl.</p>
    </div>`,
};

export const AcceptanceShow = {
  data: () => ({
    results: AB.RESULTS,
    criterionResults: AB.CRITERION_RESULTS,
    checks: [],
    newCriterion: '',
    defect: { text: '', severity: '', due_date: '', responsible_id: '' },
    defectErrors: {},
    severities: [{ value: '', label: '–' }, ...AB.SEVERITIES.map((s) => ({ value: s, label: s }))],
  }),
  computed: {
    item() {
      return AB.getDetail(store, Number(this.$route.params.id), store.today());
    },
    people() {
      return SH.options(store);
    },
  },
  watch: {
    'item.criteria': {
      immediate: true,
      handler(list) {
        this.checks = (list || []).map((c) => ({
          id: c.id,
          result: c.result || 'offen',
          evidence: c.evidence || '',
          remark: c.remark || '',
        }));
      },
    },
  },
  methods: {
    trunc,
    setResult(r) {
      const res = AB.update(store, this.item.id, { result: r });
      toast(`Ergebnis gespeichert.${changeMsg(res.milestoneChange)}`);
    },
    saveChecks() {
      const n = AB.saveCriteria(store, this.item.id, this.checks);
      toast(n ? `Prüfung gespeichert (${n} geändert).` : 'Keine Änderungen.');
    },
    addCriterion() {
      const { data, errors } = parseForm(AB.criterionSchema, { text: this.newCriterion });
      if (errors) return;
      AB.addCriterion(store, this.item.id, data);
      this.newCriterion = '';
    },
    addDefect() {
      const { data, errors } = parseForm(AB.defectSchema, this.defect);
      const extra =
        data && AB.checkPerson(store, data.responsible_id)
          ? { responsible_id: 'Diese Person gibt es nicht.' }
          : null;
      this.defectErrors = { ...errors, ...extra };
      if (errors || extra) return;
      AB.addDefect(store, this.item.id, data);
      this.defect = { text: '', severity: '', due_date: '', responsible_id: '' };
      toast('Mangel erfasst.');
    },
    toggle(d) {
      AB.toggleDefect(store, this.item.id, d.id);
    },
    async remove(i, what) {
      if (
        await confirmAction(`${what} „${trunc(i.text, 60)}“ endgültig entfernen?`, {
          label: 'Entfernen',
        })
      )
        AB.removeItem(store, this.item.id, i.id);
    },
    archive() {
      AB.register.setArchived(store, this.item.id, true);
      toast('Abnahme archiviert.');
      this.$router.push('/abnahmen');
    },
    restore() {
      AB.register.setArchived(store, this.item.id, false);
      toast('Abnahme wiederhergestellt.');
    },
  },
  template: /*html*/ `
    <not-found v-if="!item" />
    <template v-else>
    <ui-page-head :title="'Abnahme ' + (item.milestone ? item.milestone.code + ' ' + item.milestone.title : '')" :code="item.code">
      <template #crumbs><router-link to="/abnahmen">Abnahmen</router-link> › {{ item.code }}</template>
      <template #title><ui-badge v-if="item.archived_at" tone="muted" icon="archive" label="archiviert" /></template>
      <detail-actions :archived="Boolean(item.archived_at)" :edit-to="'/abnahmen/' + item.id + '/bearbeiten'" :archive-text="'Abnahme „' + item.code + '“ archivieren? Sie lässt sich jederzeit wiederherstellen.'" @archive="archive" @restore="restore">
        <router-link class="btn" :to="'/aufgaben/neu?von=acceptance:' + item.id"><ui-icon name="list-check" />Aufgabe dazu anlegen</router-link>
      </detail-actions>
    </ui-page-head>
    <div v-if="item.hints.length && !item.archived_at" class="card">
      <h2>Noch offen</h2>
      <p class="muted small">Empfohlene Angaben und offene Schritte. Speichern geht auch ohne sie.</p>
      <ui-hints :list="item.hints" />
      <p><router-link class="btn btn-sm" :to="'/abnahmen/' + item.id + '/bearbeiten'"><ui-icon name="edit" />Jetzt ergänzen</router-link></p>
    </div>
    <div v-if="item.needsRetro" class="callout callout-flex" role="note"><ui-icon name="info" /><div>Der Meilenstein ist abgenommen. <strong>Nächster Schritt:</strong> 30 Minuten Retro im Team und Lessons Learned festhalten.
      <router-link :to="'/lessons/neu?art=retro&meilenstein=' + item.milestone_id">Retro zu {{ item.milestone.code }} anlegen</router-link></div></div>
    <div class="grid grid-2">
      <div class="card">
        <h2>Abnahme</h2>
        <dl class="kv">
          <dt>Meilenstein</dt><dd><template v-if="item.milestone"><router-link :to="'/meilensteine/' + item.milestone.id">{{ item.milestone.code }} {{ item.milestone.title }}</router-link> <ui-status :value="item.milestone.status" /></template><template v-else>–</template></dd>
          <dt>Datum</dt><dd>{{ $date(item.acceptance_date) || '–' }}</dd>
          <dt>Ergebnis</dt><dd><ui-status v-if="item.archived_at" :value="item.result" /><ui-status-select v-else :value="item.result" :options="results" label="Ergebnis ändern" @change="setResult" /></dd>
          <dt>Auftragnehmer / Lieferer</dt><dd>{{ item.contractor || '–' }}</dd>
          <dt>Abnehmende Person(en)</dt><dd>{{ item.acceptor || '–' }}</dd>
          <dt>Teilnehmer</dt><dd class="prewrap">{{ item.participants || '–' }}</dd>
          <dt>Grundlage</dt><dd class="prewrap">{{ item.basis || '–' }}</dd>
        </dl>
      </div>
      <div class="card">
        <h2>Folgen des Ergebnisses</h2>
        <dl class="kv">
          <template v-if="item.result === 'mit Mängeln' || item.reservation_until"><dt>Nachbesserung bis</dt><dd>{{ $date(item.reservation_until) || '–' }}</dd></template>
          <template v-if="item.result === 'nicht abgenommen' || item.reject_reason || item.new_date"><dt>Begründung</dt><dd class="prewrap">{{ item.reject_reason || '–' }}</dd><dt>Neutermin</dt><dd>{{ $date(item.new_date) || '–' }}</dd></template>
          <dt>Kriterien</dt><dd><template v-if="item.stats.criteria">{{ item.stats.met }} von {{ item.stats.criteria }} erfüllt<template v-if="item.stats.partial">, {{ item.stats.partial }} teilweise</template><template v-if="item.stats.failed">, {{ item.stats.failed }} nicht erfüllt</template><template v-if="item.stats.open">, {{ item.stats.open }} offen</template></template><template v-else>keine</template></dd>
          <dt>Mängel</dt><dd><template v-if="item.stats.defects">{{ item.stats.defectsOpen }} offen von {{ item.stats.defects }}</template><template v-else>keine</template></dd>
        </dl>
        <template v-if="item.notes"><h3 class="card-sub">Notizen</h3><ref-text :text="item.notes" /></template>
      </div>
    </div>
    <div class="card" id="pruefung">
      <h2>Prüfung der Abnahmekriterien</h2>
      <form v-if="item.criteria.length" @submit.prevent="saveChecks">
        <div class="table-wrap"><table class="table compact criteria-table">
          <thead><tr><th scope="col">#</th><th scope="col">Kriterium</th><th scope="col">Ergebnis</th><th scope="col">Nachweis (Testprotokoll, Link)</th><th scope="col">Bemerkung</th><th scope="col"><span class="visually-hidden">Aktion</span></th></tr></thead>
          <tbody>
            <tr v-for="(c, i) in item.criteria" :key="c.id">
              <td>{{ i + 1 }}</td>
              <td>{{ c.text }}</td>
              <td><ui-status v-if="item.archived_at" :value="c.result" /><select v-else-if="checks[i]" v-model="checks[i].result" :aria-label="'Ergebnis Kriterium ' + (i + 1)"><option v-for="r in criterionResults" :key="r" :value="r">{{ r }}</option></select></td>
              <td><template v-if="item.archived_at">{{ c.evidence }}</template><input v-else-if="checks[i]" type="text" v-model="checks[i].evidence" maxlength="500" placeholder="z. B. Testprotokoll vom 12.11." :aria-label="'Nachweis Kriterium ' + (i + 1)"></td>
              <td><template v-if="item.archived_at">{{ c.remark }}</template><input v-else-if="checks[i]" type="text" v-model="checks[i].remark" maxlength="500" :aria-label="'Bemerkung Kriterium ' + (i + 1)"></td>
              <td class="nowrap"><button v-if="!item.archived_at" class="btn btn-quiet btn-sm" type="button" @click="remove(c, 'Kriterium')"><ui-icon name="x" /><span>Entfernen</span></button></td>
            </tr>
          </tbody>
        </table></div>
        <div v-if="!item.archived_at" class="form-actions"><button class="btn btn-primary" type="submit">Prüfung speichern</button></div>
      </form>
      <p v-else class="muted">Keine Kriterien vorhanden. Am <router-link :to="'/meilensteine/' + item.milestone_id">Meilenstein</router-link> lassen sich Abnahmekriterien hinterlegen; hier können Sie eigene ergänzen.</p>
      <form v-if="!item.archived_at" class="inline-add two" @submit.prevent="addCriterion">
        <ui-field name="criterion_text" label="Kriterium ergänzen" v-model="newCriterion" cls="" placeholder="z. B. Wiederherstellung aus dem Backup getestet" />
        <span></span>
        <button class="btn" type="submit"><ui-icon name="plus" />Ergänzen</button>
      </form>
    </div>
    <div class="card" id="maengel">
      <h2>Festgestellte Mängel</h2>
      <div v-if="item.defects.length" class="table-wrap"><table class="table compact">
        <thead><tr><th scope="col">Nr.</th><th scope="col">Beschreibung</th><th scope="col">Schweregrad</th><th scope="col">Frist</th><th scope="col">Verantwortlich</th><th scope="col">Stand</th><th scope="col"><span class="visually-hidden">Aktion</span></th></tr></thead>
        <tbody>
          <tr v-for="(d, i) in item.defects" :key="d.id">
            <td>{{ i + 1 }}</td><td>{{ d.text }}</td><td>{{ d.severity || '–' }}</td>
            <td class="nowrap">{{ $date(d.due_date) || '–' }}</td><td>{{ d.responsible || '–' }}</td>
            <td><ui-status :value="d.done ? 'behoben' : 'offen'" /></td>
            <td class="nowrap"><template v-if="!item.archived_at">
              <button class="btn btn-sm" type="button" @click="toggle(d)"><ui-icon :name="d.done ? 'undo' : 'check-circle'" /><span>{{ d.done ? 'Offen' : 'Behoben' }}</span></button>
              <button class="btn btn-quiet btn-sm" type="button" @click="remove(d, 'Mangel')"><ui-icon name="x" /><span>Entfernen</span></button></template></td>
          </tr>
        </tbody>
      </table></div>
      <p v-else class="muted">Keine Mängel erfasst.</p>
      <form v-if="!item.archived_at" class="inline-add" novalidate @submit.prevent="addDefect">
        <ui-field name="defect_text" label="Mangel" v-model="defect.text" :error="defectErrors.text" cls="" placeholder="z. B. Alarmierung bei Serverausfall fehlt" />
        <ui-field name="severity" label="Schweregrad" type="select" :options="severities" v-model="defect.severity" cls="" />
        <ui-field name="defect_due" label="Frist" type="date" v-model="defect.due_date" :error="defectErrors.due_date" cls="" />
        <ui-field name="defect_resp" label="Verantwortlich" type="select" :options="people" v-model="defect.responsible_id" :error="defectErrors.responsible_id" cls="" />
        <button class="btn" type="submit"><ui-icon name="plus" />Erfassen</button>
      </form>
    </div>
    <refs-panel type="acceptance" :id="item.id" :readonly="Boolean(item.archived_at)" />
    <history-panel type="acceptance" :id="item.id" />
    </template>`,
};

export const AcceptanceForm = registerForm({
  base: '/abnahmen',
  crumb: 'Abnahmen',
  label: 'Abnahme',
  newTitle: 'Neue Abnahme',
  // Meilenstein ist nach dem Anlegen fest
  form: (vm) => {
    const base = FORMS['abnahmen/form'];
    return vm.item
      ? base.map((g, i) =>
          i === 0 ? { ...g, fields: g.fields.filter((f) => f.name !== 'milestone_id') } : g,
        )
      : base;
  },
  help: 'abnahmen',
  gap: 'abnahmen',
  register: AB.register,
  fields: AB.FIELDS,
  schema: AB.schema,
  rec: (values) => flags(AB.recommendedFor(values.result)),
  defaults: (vm) => ({
    result: 'offen',
    acceptance_date: store.today(),
    milestone_id: String(vm.$route.query.meilenstein || ''),
  }),
  options: () => ({
    milestoneOptions: [
      { value: '', label: '– Meilenstein wählen –' },
      ...AB.milestoneOptions(store),
    ],
    resultOptions: toOptions(AB.RESULTS),
  }),
  validate: (d, item) => {
    if (item) return null;
    const e = AB.checkMilestone(store, d.milestone_id);
    return e ? { milestone_id: e } : null;
  },
  save: (data, item) => {
    if (item) {
      const res = AB.update(store, item.id, data);
      if (res.milestoneChange)
        toast(`Meilenstein ${res.milestoneChange.code}: Status „${res.milestoneChange.to}“.`);
      return item.id;
    }
    const res = AB.create(store, data);
    if (res.milestoneChange)
      toast(`Meilenstein ${res.milestoneChange.code}: Status „${res.milestoneChange.to}“.`);
    return res.id;
  },
  msg: {
    created: 'Abnahme angelegt, Kriterien aus dem Meilenstein übernommen.',
    saved: 'Abnahme gespeichert.',
  },
});

export const routes = [
  { path: '/abnahmen', component: AcceptanceList, meta: { title: 'Abnahmen' } },
  { path: '/abnahmen/neu', component: AcceptanceForm, meta: { title: 'Neue Abnahme' } },
  { path: '/abnahmen/:id(\\d+)', component: AcceptanceShow, meta: { title: 'Abnahme' } },
  {
    path: '/abnahmen/:id(\\d+)/bearbeiten',
    component: AcceptanceForm,
    meta: { title: 'Abnahme bearbeiten' },
  },
];
