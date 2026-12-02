// Projektauftrag: Ansicht mit Kriterien, Rahmenbedingungen, Versionen; Bearbeiten
import { store, readyPaths } from '../context.mjs';
import { toast, confirmAction } from '../ui/components.mjs';
import { parseForm, toFormValues } from '../lib/validate.mjs';
import * as P from '../logic/projects.mjs';
import { FORMS } from '../forms.mjs';

readyPaths.add('/projekt');

const flags = (o) => Object.fromEntries(Object.keys(o).map((k) => [k, true]));

// Kleines Zeilenformular (Kriterium, Rahmenbedingung, Version)
function inlineForm(schema, initial, save) {
  return {
    values: { ...initial },
    errors: {},
    submit() {
      const { data, errors } = parseForm(schema, this.values);
      this.errors = errors || {};
      if (errors) return false;
      save(data);
      this.values = { ...initial };
      return true;
    },
  };
}

export const CharterShow = {
  data() {
    return {
      crit: inlineForm(
        P.criterionSchema,
        { criterion: '', metric: '', target: '', method: '' },
        (d) => P.addCriterion(store, d),
      ),
      cons: inlineForm(P.constraintSchema, { area: '', requirement: '' }, (d) =>
        P.addConstraint(store, d),
      ),
      ver: inlineForm(
        P.versionSchema,
        { version: '', version_date: store.today(), description: '', approved_by: '' },
        (d) => P.addVersion(store, d),
      ),
      recCrit: flags(P.CRITERION_RECOMMENDED),
      recCons: flags(P.CONSTRAINT_RECOMMENDED),
    };
  },
  computed: {
    p() {
      return P.get(store);
    },
    criteria() {
      return P.listCriteria(store);
    },
    constraints() {
      return P.listConstraints(store);
    },
    versions() {
      return P.listVersions(store);
    },
    hints() {
      return P.projectHints(store);
    },
  },
  methods: {
    add(form, msg) {
      if (form.submit()) toast(msg);
    },
    async removeCriterion(c) {
      if (
        await confirmAction(
          `Kriterium „${c.criterion}“ entfernen? Es bleibt im Änderungsverlauf sichtbar.`,
        )
      )
        P.archiveCriterion(store, c.id);
    },
    async removeConstraint(c) {
      if (await confirmAction(`Rahmenbedingung „${c.area}“ entfernen?`))
        P.archiveConstraint(store, c.id);
    },
  },
  template: /*html*/ `
    <ui-page-head kicker="Planung" title="Projektauftrag" :sub="p.name + ' · Version ' + (p.doc_version || '–') + ' · Stand ' + $date(p.updated_at)">
      <router-link class="btn btn-primary" to="/projekt/bearbeiten"><ui-icon name="edit" />Bearbeiten</router-link>
    </ui-page-head>
    <module-help topic="projekt" />
    <hints-card :hints="hints" edit-to="/projekt/bearbeiten" />

    <div class="card">
      <h2>1. Eckdaten</h2>
      <dl class="kv">
        <dt>Projektname</dt><dd>{{ p.name }}</dd>
        <dt>Auftraggeber</dt><dd>{{ p.client || '–' }}</dd>
        <dt>Projektleitung</dt><dd>{{ p.manager || '–' }}</dd>
        <dt>Vertretung</dt><dd>{{ p.deputy || '–' }}</dd>
        <dt>Projektstart / -ende</dt><dd>{{ $date(p.start_date) || '–' }} / {{ $date(p.end_date) || '–' }}</dd>
        <dt>Budgetrahmen</dt><dd>{{ $euro(p.budget_total) || '–' }}<template v-if="p.budget_external != null"> (davon extern: {{ $euro(p.budget_external) }})</template><template v-if="p.effort_internal_pt != null">, intern: {{ $num(p.effort_internal_pt) }} PT</template></dd>
        <dt>Freigabe</dt><dd><template v-if="p.approved_on">{{ $date(p.approved_on) }} durch {{ p.approved_by || '–' }}</template><ui-badge v-else tone="muted" icon="minus" label="noch nicht freigegeben" /></dd>
      </dl>
    </div>

    <div class="card">
      <h2>2. Ausgangslage und Anlass</h2>
      <ref-text v-if="p.background" :text="p.background" />
      <p v-else class="muted">Noch nicht erfasst. Warum gibt es dieses Projekt? 3–6 Sätze.</p>
    </div>

    <div class="card" id="kriterien">
      <h2>3. Projektziel und Erfolgskriterien</h2>
      <p><strong>Hauptziel:</strong> {{ p.main_goal || '–' }}</p>
      <div v-if="criteria.length" class="table-wrap"><table class="table">
        <thead><tr><th>#</th><th>Kriterium</th><th>Messgröße</th><th>Zielwert</th><th>Wie gemessen</th><th><span class="visually-hidden">Aktion</span></th></tr></thead>
        <tbody>
          <tr v-for="(c, i) in criteria" :key="c.id"><td>{{ i + 1 }}</td><td>{{ c.criterion }}</td><td>{{ c.metric }}</td><td>{{ c.target }}</td><td>{{ c.method }}</td>
            <td class="nowrap"><button class="btn btn-quiet btn-sm" type="button" @click="removeCriterion(c)"><ui-icon name="archive" /><span class="visually-hidden">Entfernen</span></button></td></tr>
        </tbody>
      </table></div>
      <ui-empty v-else icon="check-circle" title="Noch keine Erfolgskriterien"><p>Woran erkennen Sie am Ende, dass das Projekt erfolgreich war? Beispiel: „Betrieb stabil · Verfügbarkeit · mindestens 99,5 % · Monitoring“.</p></ui-empty>
      <form class="inline-add" novalidate @submit.prevent="add(crit, 'Erfolgskriterium hinzugefügt.')">
        <ui-field name="criterion" label="Kriterium" v-model="crit.values.criterion" :error="crit.errors.criterion" required cls="" placeholder="z. B. Auftragserfassung ist schneller" />
        <ui-field name="metric" label="Messgröße" v-model="crit.values.metric" cls="" :recommended="recCrit.metric" placeholder="z. B. Minuten je Auftrag" />
        <ui-field name="target" label="Zielwert" v-model="crit.values.target" cls="" :recommended="recCrit.target" placeholder="z. B. höchstens 4" />
        <ui-field name="method" label="Wie gemessen" v-model="crit.values.method" cls="" :recommended="recCrit.method" placeholder="z. B. Stichprobe von 50 Aufträgen" />
        <button class="btn" type="submit"><ui-icon name="plus" />Hinzufügen</button>
      </form>
    </div>

    <div class="grid grid-2">
      <div class="card">
        <h2>4. Im Umfang enthalten</h2>
        <ul v-if="$lines(p.scope_in).length" class="list-plain"><li v-for="(l, i) in $lines(p.scope_in)" :key="i">{{ l }}</li></ul>
        <p v-else class="muted">Noch nichts erfasst.</p>
      </div>
      <div class="card">
        <h2>Ausdrücklich nicht im Umfang</h2>
        <ul v-if="$lines(p.scope_out).length" class="list-plain"><li v-for="(l, i) in $lines(p.scope_out)" :key="i">{{ l }}</li></ul>
        <p v-else class="muted">Noch nichts erfasst. Das Ausgrenzen verhindert späteren Streit.</p>
      </div>
    </div>

    <div class="card" id="rahmen">
      <h2>5. Rahmenbedingungen und Vorgaben</h2>
      <div v-if="constraints.length" class="table-wrap"><table class="table">
        <thead><tr><th>Bereich</th><th>Vorgabe</th><th><span class="visually-hidden">Aktion</span></th></tr></thead>
        <tbody>
          <tr v-for="c in constraints" :key="c.id"><td>{{ c.area }}</td><td>{{ c.requirement }}</td>
            <td class="nowrap"><button class="btn btn-quiet btn-sm" type="button" @click="removeConstraint(c)"><ui-icon name="archive" /><span class="visually-hidden">Entfernen</span></button></td></tr>
        </tbody>
      </table></div>
      <ui-empty v-else icon="file" title="Noch keine Rahmenbedingungen"><p>Vorgaben, die Sie nicht selbst bestimmen, die das Projekt aber einhalten muss. Typische Bereiche: Technik, Sicherheit/Datenschutz, Betrieb, Organisation, Rechtliches. Beispiel: „Betrieb · Wartungsfenster nur sonntags 06–10 Uhr“.</p></ui-empty>
      <form class="inline-add two" novalidate @submit.prevent="add(cons, 'Rahmenbedingung hinzugefügt.')">
        <ui-field name="area" label="Bereich" v-model="cons.values.area" :error="cons.errors.area" required cls="" placeholder="z. B. Datenschutz" />
        <ui-field name="requirement" label="Vorgabe" v-model="cons.values.requirement" cls="" :recommended="recCons.requirement" placeholder="z. B. Personenbezogene Daten verlassen die EU nicht" />
        <button class="btn" type="submit"><ui-icon name="plus" />Hinzufügen</button>
      </form>
    </div>

    <div class="card">
      <h2>6. Organisation und Toleranzen</h2>
      <p class="muted small">Toleranzen der Projektleitung: Entscheidungen innerhalb dieser Grenzen treffen Sie ohne Rücksprache mit dem Auftraggeber.</p>
      <dl class="kv">
        <dt>Termin je Arbeitspaket</dt><dd><template v-if="p.tolerance_days != null">± {{ $num(p.tolerance_days) }} Tage (Gesamttermin nur durch Auftraggeber)</template><template v-else>–</template></dd>
        <dt>Budget je Teilposition</dt><dd><template v-if="p.tolerance_budget_pct != null">± {{ $num(p.tolerance_budget_pct) }} %</template><template v-else>–</template></dd>
        <dt>Umfang</dt><dd>keine Änderungen ohne Änderungsantrag</dd>
      </dl>
    </div>

    <div class="card" id="versionen">
      <h2>7. Änderungshistorie des Projektauftrags</h2>
      <p class="muted small">Ändert sich nach der Freigabe etwas Wesentliches (Ziel, Umfang, Termin, Budget), halten Sie hier eine neue Version mit Begründung fest.</p>
      <div class="table-wrap"><table class="table">
        <thead><tr><th>Version</th><th>Datum</th><th>Änderung</th><th>Genehmigt durch</th></tr></thead>
        <tbody><tr v-for="v in versions" :key="v.id"><td>{{ v.version }}</td><td class="nowrap">{{ $date(v.version_date) }}</td><td>{{ v.description }}</td><td>{{ v.approved_by }}</td></tr></tbody>
      </table></div>
      <form class="inline-add versions" novalidate @submit.prevent="add(ver, 'Version festgehalten.')">
        <ui-field name="version" label="Neue Version" v-model="ver.values.version" :error="ver.errors.version" required cls="" placeholder="z. B. 1.1" />
        <ui-field name="version_date" label="Datum" type="date" v-model="ver.values.version_date" :error="ver.errors.version_date" required cls="" />
        <ui-field name="description" label="Was hat sich geändert?" v-model="ver.values.description" :error="ver.errors.description" required cls="" placeholder="z. B. Projektende nach CR-002 um 4 Wochen verschoben" />
        <ui-field name="approved_by" label="Genehmigt durch" v-model="ver.values.approved_by" cls="" placeholder="z. B. Auftraggeber" />
        <button class="btn" type="submit"><ui-icon name="plus" />Version festhalten</button>
      </form>
    </div>

    <history-panel type="project" :id="1" />`,
};

export const CharterEdit = {
  data() {
    return {
      values: toFormValues(P.get(store), P.FIELDS),
      errors: {},
      groups: FORMS['projekt/edit'],
      rec: flags(P.RECOMMENDED),
    };
  },
  methods: {
    save() {
      const { data, errors } = parseForm(P.projectSchema, this.values);
      const extra = data ? P.validateProject(data) : null;
      this.errors = { ...errors, ...extra };
      if (errors || extra) return;
      P.update(store, data);
      toast('Projektauftrag gespeichert.');
      this.$router.push('/projekt');
    },
  },
  template: /*html*/ `
    <ui-page-head title="Projektauftrag bearbeiten"><template #crumbs><router-link to="/projekt">Projektauftrag</router-link> › Bearbeiten</template></ui-page-head>
    <module-help topic="projekt" />
    <form-shell :errors="errors" cancel-to="/projekt" gap-module="projekt" @submit="save">
      <form-cards :groups="groups" :values="values" :errors="errors" :rec="rec" />
    </form-shell>`,
};

export const routes = [
  { path: '/projekt', component: CharterShow, meta: { title: 'Projektauftrag' } },
  {
    path: '/projekt/bearbeiten',
    component: CharterEdit,
    meta: { title: 'Projektauftrag bearbeiten' },
  },
];
