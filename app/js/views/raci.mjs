// RACI-Matrix: Zellen werden sofort gespeichert und geprüft
import { store, readyPaths } from '../context.mjs';
import { toast, confirmAction } from '../ui/components.mjs';
import * as R from '../logic/raci.mjs';
import * as SH from '../logic/stakeholders.mjs';

readyPaths.add('/raci');

export const Raci = {
  data() {
    return {
      cellOptions: [{ value: '', label: '–' }, ...R.VALUES.map((v) => ({ value: v, label: v }))],
      col: { stakeholder_id: '', label: '' },
      colErrors: {},
    };
  },
  computed: {
    m() {
      return R.getMatrix(store);
    },
    stakeholderOptions() {
      return SH.options(store, { empty: '– freie Rolle –' });
    },
  },
  methods: {
    set(r, c, v) {
      const res = R.setCell(store, r.wp.id, c.id, v);
      if (!res.ok) toast(res.error, 'warn');
    },
    async removeCol(c) {
      if (
        await confirmAction(`Spalte „${c.display}“ aus der Matrix entfernen?`, {
          label: 'Entfernen',
        })
      )
        R.archiveColumn(store, c.id);
    },
    addCol() {
      const sid = this.col.stakeholder_id ? Number(this.col.stakeholder_id) : null;
      const label = this.col.label.trim();
      if (!sid && !label) {
        this.colErrors = { label: 'Bitte einen Stakeholder wählen oder eine Rolle angeben.' };
        return;
      }
      if (label.length > 100) {
        this.colErrors = { label: 'Der Text ist zu lang.' };
        return;
      }
      this.colErrors = {};
      R.addColumn(store, { stakeholder_id: sid, label });
      this.col = { stakeholder_id: '', label: '' };
      toast('Spalte hinzugefügt.');
    },
  },
  template: /*html*/ `
    <ui-page-head kicker="Planung" title="RACI-Matrix" sub="Wer ist für welches Arbeitspaket verantwortlich, wer führt aus, wer wird einbezogen? Änderungen werden sofort gespeichert und geprüft.">
      <router-link class="btn" to="/arbeitspakete"><ui-icon name="tree" />Arbeitspakete</router-link>
    </ui-page-head>
    <ui-help title="Wie funktioniert RACI?">
      <p>Jede Zeile (Arbeitspaket) braucht <strong>genau ein A</strong> (Accountable: trägt die Verantwortung, entscheidet, nimmt ab) und <strong>mindestens ein R</strong> (Responsible: führt aus). Wenn dieselbe Person beides ist, wählen Sie <strong>A/R</strong>.</p>
      <p><strong>C</strong> wird vorher befragt (Dialog), <strong>I</strong> wird nachher informiert. Die App prüft die Regeln automatisch und markiert Verstöße. Achten Sie außerdem darauf, dass IT-Sicherheit und Datenschutz bei relevanten Paketen mindestens C sind und Lieferanten nur dort R, wo es vertraglich geregelt ist.</p>
    </ui-help>
    <ul class="raci-legend">
      <li><strong>R</strong> Responsible – führt aus</li>
      <li><strong>A</strong> Accountable – verantwortet, entscheidet</li>
      <li><strong>C</strong> Consulted – wird vorher befragt</li>
      <li><strong>I</strong> Informed – wird nachher informiert</li>
    </ul>
    <div class="card">
      <ui-empty v-if="!m.rows.length" icon="grid" title="Noch keine Arbeitspakete"><p>Die Zeilen der Matrix sind Ihre <router-link to="/arbeitspakete">Arbeitspakete</router-link>. Legen Sie zuerst einige an.</p></ui-empty>
      <ui-empty v-else-if="!m.columns.length" icon="users" title="Noch keine Beteiligten"><p>Fügen Sie unten Spalten hinzu: entweder Stakeholder aus dem <router-link to="/stakeholder">Register</router-link> oder freie Rollen wie „Architekt“ oder „Entwicklung Server“.</p></ui-empty>
      <template v-else>
        <div v-if="m.invalidCount" class="callout callout-warn" role="status"><ui-icon name="alert" /> <strong>{{ m.invalidCount }} von {{ m.rows.length }} Zeilen</strong> verletzen die Prüfregeln (genau ein A, mindestens ein R). Sie sind rot markiert.</div>
        <div v-else class="callout callout-ok" role="status"><ui-icon name="check-circle" /> Alle {{ m.rows.length }} Zeilen erfüllen die Prüfregeln: genau ein A und mindestens ein R.</div>
        <div class="table-wrap"><table class="table raci-table">
          <thead><tr>
            <th class="raci-wp">Arbeitspaket</th>
            <th v-for="c in m.columns" :key="c.id" class="raci-col-head">{{ c.display }}
              <div><button class="btn btn-quiet btn-sm" type="button" @click="removeCol(c)"><ui-icon name="x" /><span>Entfernen</span></button></div></th>
            <th>Prüfung</th>
          </tr></thead>
          <tbody>
            <tr v-for="r in m.rows" :key="r.wp.id" :class="{ 'raci-bad': !r.check.ok }">
              <td class="raci-wp"><div :class="'lvl-' + r.indent"><router-link :to="'/arbeitspakete/' + r.wp.id"><span class="code">{{ r.wp.code }}</span> {{ r.wp.title }}</router-link></div></td>
              <td v-for="c in m.columns" :key="c.id">
                <select :id="'c-' + r.wp.id + '-' + c.id" :class="'v-' + (r.cells[c.id] || '').replace('/', '')" :value="r.cells[c.id]" :aria-label="r.wp.code + ' – ' + c.display" @change="set(r, c, $event.target.value)">
                  <option v-for="o in cellOptions" :key="o.value" :value="o.value">{{ o.label }}</option>
                </select>
              </td>
              <td class="nowrap">
                <ui-badge v-if="r.check.ok" tone="ok" icon="check-circle" label="ok" />
                <div v-else v-for="p in r.check.problems" :key="p"><ui-badge tone="danger" icon="alert" :label="p" /></div>
              </td>
            </tr>
          </tbody>
          <tfoot><tr>
            <td class="raci-wp">Zeilen mit A oder R je Beteiligtem</td>
            <td v-for="c in m.columns" :key="c.id">{{ m.loads[c.id] }}<div v-if="m.overloaded.includes(c.id)"><ui-badge tone="warn" icon="alert" label="viel" /></div></td>
            <td></td>
          </tr></tfoot>
        </table></div>
        <p v-if="m.overloaded.length" class="small muted">Hinweis: Ab {{ m.overloadThreshold }} Zeilen mit A oder R wird „viel“ angezeigt. Prüfen Sie, ob die Person überlastet ist oder Verantwortung delegiert werden kann.</p>
      </template>
      <form class="inline-add raci-col" novalidate @submit.prevent="addCol">
        <ui-field name="stakeholder_id" label="Spalte aus Stakeholder-Register" type="select" :options="stakeholderOptions" v-model="col.stakeholder_id" cls="" />
        <ui-field name="label" label="oder Rolle / Bezeichnung" v-model="col.label" :error="colErrors.label" cls="" hint="Optional bei Stakeholdern, Pflicht für freie Rollen." />
        <button class="btn" type="submit"><ui-icon name="plus" />Spalte hinzufügen</button>
      </form>
    </div>`,
};

export const routes = [{ path: '/raci', component: Raci, meta: { title: 'RACI-Matrix' } }];
