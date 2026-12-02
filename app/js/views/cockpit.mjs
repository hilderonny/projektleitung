// Cockpit (Startseite), Ampel-Detail mit Überschreibung, Lücken & Hinweise
import { store, readyPaths } from '../context.mjs';
import { toast } from '../ui/components.mjs';
import { queryFilters } from '../ui/register.mjs';
import { parseForm } from '../lib/validate.mjs';
import { diffDays, formatNumber } from '../lib/format.mjs';
import * as CK from '../logic/cockpit.mjs';
import * as OV from '../logic/overrides.mjs';
import * as P from '../logic/projects.mjs';
import { collect, MODULES } from '../logic/gaps.mjs';
import { DIMENSIONS } from '../logic/status.mjs';
import { UiRisk } from './raid.mjs';

readyPaths.add('/');
readyPaths.add('/luecken');

const signed = (n, unit = '') =>
  n === null || n === undefined || n === ''
    ? '–'
    : n > 0
      ? `+${formatNumber(n)}${unit}`
      : n < 0
        ? `−${formatNumber(-n)}${unit}`
        : `0${unit}`;
const AMPEL_TEXT = { gruen: 'Im Plan', gelb: 'Gefahr', rot: 'Plan verfehlt' };

export const UiTrend = {
  props: { t: Object },
  template: /*html*/ `
    <span v-if="t" class="trend" :class="'trend-' + t.key"><span aria-hidden="true">{{ t.symbol }}</span><span class="visually-hidden">Trend: {{ t.label }}</span></span>
    <span v-else class="muted"><span aria-hidden="true">–</span><span class="visually-hidden">Trend: kein Vergleichsstand</span></span>`,
};

export const Cockpit = {
  components: { UiTrend, UiRisk },
  data: () => ({
    keys: ['gesamt', 'termine', 'budget', 'umfang', 'ressourcen', 'zulieferer'],
    AMPEL_TEXT,
  }),
  computed: {
    p() {
      return P.get(store);
    },
    dash() {
      void store.state.revision;
      return CK.build(store, store.today());
    },
    daysToEnd() {
      return this.p.end_date ? diffDays(store.today(), this.p.end_date) : null;
    },
    steps() {
      const p = this.p;
      return [
        {
          done: Boolean(p.client && p.manager && p.start_date && p.end_date),
          title: 'Eckdaten erfassen',
          text: 'Auftraggeber, Projektleitung, Start und Ende, Budgetrahmen.',
          href: '/projekt/bearbeiten',
        },
        {
          done: Boolean(p.main_goal) && P.listCriteria(store).length > 0,
          title: 'Ziel und Erfolgskriterien festhalten',
          text: 'Ein Satz Hauptziel und mindestens ein messbares Kriterium.',
          href: '/projekt/bearbeiten',
        },
        {
          done: Boolean(p.scope_in) && Boolean(p.scope_out),
          title: 'Umfang abgrenzen',
          text: 'Was ist enthalten, was ausdrücklich nicht?',
          href: '/projekt/bearbeiten',
        },
      ];
    },
  },
  methods: {
    signed,
    print() {
      window.print();
    },
  },
  template: /*html*/ `
    <ui-page-head :title="p.name" :sub="p.main_goal || 'Noch kein Hauptziel erfasst.'">
      <template #crumbs>Überblick · Stand {{ $date(dash.today) }}<template v-if="dash.lastReviewOn"> · zuletzt aktualisiert (Wochenreview) {{ $date(dash.lastReviewOn) }}</template></template>
      <button class="btn" type="button" @click="print"><ui-icon name="printer" /><span>Drucken</span></button>
      <router-link class="btn" to="/statusberichte/neu"><ui-icon name="file" /><span>Statusbericht erzeugen</span></router-link>
      <router-link class="btn" to="/projekt">Projektauftrag ansehen</router-link>
    </ui-page-head>
    <section class="card cockpit" aria-labelledby="cockpit-title">
      <div class="card-head">
        <h2 id="cockpit-title">Projektampel</h2>
        <span class="small muted"><template v-if="dash.baseline">Trend gegenüber {{ dash.baseline.label }} vom {{ $date(dash.baseline.date) }}</template><template v-else>Noch kein Vergleichsstand für den Trend (erscheint nach dem ersten Statusbericht oder der ersten abgeschlossenen Wochenreview)</template></span>
      </div>
      <div class="ampel-grid">
        <div v-for="key in keys" :key="key" class="ampel-tile" :class="[{ 'ampel-total': key === 'gesamt' }, 'ampel-' + (dash.ampeln[key].value || 'none')]">
          <div class="ampel-tile-head">
            <router-link class="ampel-name" :to="'/ampel/' + key">{{ dash.ampeln[key].label }}</router-link>
            <span class="ampel-trend"><ui-trend :t="dash.ampeln[key].trend" /></span>
          </div>
          <div><ui-ampel :value="dash.ampeln[key].value" /><span v-if="dash.ampeln[key].manual" class="badge badge-info"> <ui-icon name="edit" /><span>manuell</span></span></div>
          <p class="ampel-comment small">{{ dash.ampeln[key].comment }}</p>
          <p v-if="dash.ampeln[key].manual" class="ampel-override small"><strong>Begründung der Überschreibung:</strong> {{ dash.ampeln[key].overrideReason }}
            <span class="muted">(berechnet wäre: {{ AMPEL_TEXT[dash.ampeln[key].computed] || 'nicht bewertet' }})</span></p>
          <router-link class="small" :to="'/ampel/' + key">{{ dash.ampeln[key].manual ? 'Überschreibung ansehen oder aufheben' : 'Details oder manuell überschreiben' }}</router-link>
        </div>
      </div>
      <ui-help title="Wie entsteht die Ampel?">
        <p>Jede Dimension wird aus Ihren Daten <strong>berechnet</strong>: Termine aus den Meilensteinen und überfälligen Arbeitspaketen, Budget aus genehmigten Änderungen und Aufwandsprognose, Umfang/Qualität aus Änderungsanträgen, Abnahmen und Schnittstellen, Ressourcen aus Aufgaben und Arbeitspaketen, Zulieferer aus Lieferungen und Abhängigkeiten. Die <strong>Gesamtampel ist die schlechteste Dimension</strong>.</p>
        <p>Sie können jede Ampel mit einer <strong>Begründung</strong> überschreiben, etwa wenn Sie mehr wissen als die Daten. Die Begründung steht dann hier im Dashboard, und mit einem Klick gilt wieder der berechnete Wert. Der Trend (↑ besser · → gleich · ↓ schlechter) vergleicht mit dem letzten gespeicherten Statusbericht oder der letzten abgeschlossenen Wochenreview.</p>
      </ui-help>
    </section>
    <div class="grid grid-4">
      <router-link class="card stat stat-link" to="/projekt">
        <span class="stat-label">Projektzeitraum</span>
        <span class="stat-value">{{ $date(p.start_date) || '–' }}</span>
        <span class="stat-sub">bis {{ $date(p.end_date) || 'offen' }}<template v-if="daysToEnd !== null"> · {{ daysToEnd < 0 ? 'Ende überschritten' : 'noch ' + daysToEnd + ' Tage' }}</template></span>
      </router-link>
      <router-link class="card stat stat-link" to="/luecken">
        <span class="stat-label">Lücken &amp; Hinweise</span>
        <span class="stat-value">{{ dash.gaps.hints }}</span>
        <span class="stat-sub"><template v-if="dash.gaps.total">in {{ dash.gaps.total }} {{ dash.gaps.total === 1 ? 'Objekt' : 'Objekten' }}, alle ansehen</template><template v-else>nichts offen</template></span>
      </router-link>
      <router-link class="card stat stat-link" to="/review">
        <span class="stat-label">Wochenreview</span>
        <span class="stat-value"><ui-badge v-if="dash.review.state === 'ok'" tone="ok" icon="check-circle" label="aktuell" /><ui-badge v-else tone="warn" icon="clock" label="fällig" /></span>
        <span class="stat-sub">{{ dash.review.text }}</span>
      </router-link>
      <router-link class="card stat stat-link" to="/projekte">
        <span class="stat-label">Datensicherung (Export)</span>
        <span class="stat-value"><ui-badge v-if="dash.backup.state === 'ok'" tone="ok" icon="check-circle" label="aktuell" /><ui-badge v-else tone="warn" icon="alert" label="exportieren" /></span>
        <span class="stat-sub">{{ dash.backup.text }}</span>
      </router-link>
    </div>
    <div v-if="steps.some((s) => !s.done)" class="card" id="erste-schritte">
      <div class="card-head"><h2>Erste Schritte</h2></div>
      <p class="muted">Das Cockpit füllt sich, sobald Sie Daten erfassen. Beginnen Sie mit dem Projektauftrag, er ist die Referenz für alle weiteren Diskussionen.</p>
      <ul class="steps">
        <li v-for="s in steps" :key="s.title">
          <span :class="s.done ? 'done' : 'muted'"><ui-icon :name="s.done ? 'check-circle' : 'circle'" /></span>
          <div><strong><router-link :to="s.href">{{ s.title }}</router-link></strong><span v-if="s.done" class="visually-hidden">(erledigt)</span><div class="muted small">{{ s.text }}</div></div>
        </li>
      </ul>
    </div>
    <div class="grid grid-2 dash-grid">
      <section class="card" aria-labelledby="c-ms">
        <div class="card-head"><h2 id="c-ms"><router-link to="/meilensteine">Meilensteine</router-link></h2>
          <span class="small muted">{{ dash.milestones.open }} offen · {{ dash.milestones.done }} abgenommen<template v-if="dash.milestones.red"> · {{ dash.milestones.red }} rot</template><template v-if="dash.milestones.yellow"> · {{ dash.milestones.yellow }} gelb</template></span></div>
        <div v-if="dash.milestones.rows.length" class="table-wrap"><table class="table compact">
          <thead><tr><th scope="col">ID</th><th scope="col">Meilenstein</th><th scope="col">Plan</th><th scope="col">Prognose</th><th scope="col">Ampel</th></tr></thead>
          <tbody><tr v-for="m in dash.milestones.rows" :key="m.id"><td class="code"><router-link :to="'/meilensteine/' + m.id">{{ m.code }}</router-link></td><td>{{ m.title }}</td><td class="nowrap">{{ $date(m.plan_date) || '–' }}</td><td class="nowrap">{{ $date(m.forecast_date) || '–' }}</td><td><ui-ampel :value="m.ampel.value" :manual="m.ampel.manual" /></td></tr></tbody>
        </table></div>
        <ui-empty v-else icon="flag" title="Noch keine offenen Meilensteine"><p>Meilensteine sind die Zwischenziele, an denen Sie den Fortschritt messen, zum Beispiel „Testumgebung bereit“ oder „Pilotbetrieb gestartet“.</p><p><router-link class="btn" to="/meilensteine/neu">Meilenstein anlegen</router-link></p></ui-empty>
      </section>
      <section class="card" aria-labelledby="c-risk">
        <div class="card-head"><h2 id="c-risk"><router-link to="/raid">Top-Risiken und -Issues</router-link></h2>
          <span class="small muted">{{ dash.risks.openRisks }} offene Risiken · {{ dash.risks.openIssues }} offene Issues</span></div>
        <div v-if="dash.risks.escalate" class="callout callout-danger" role="status"><ui-icon name="alert" /><span><strong>Eskalation an Auftraggeber prüfen:</strong> {{ dash.risks.escalate }} {{ dash.risks.escalate === 1 ? 'Risiko hat' : 'Risiken haben' }} einen Risikowert ab 9.</span></div>
        <div v-if="dash.risks.top.length" class="table-wrap"><table class="table compact">
          <thead><tr><th scope="col">ID</th><th scope="col">Beschreibung</th><th scope="col">Bewertung</th><th scope="col">Verantw.</th></tr></thead>
          <tbody><tr v-for="r in dash.risks.top" :key="r.id" :class="{ 'row-escalate': r.cls && r.cls.escalate }">
            <td class="code"><router-link :to="'/raid/' + r.id">{{ r.code }}</router-link></td>
            <td>{{ r.title }}<div v-if="r.cls && r.cls.escalate" class="small"><strong>Eskalation an Auftraggeber prüfen</strong></div><div v-if="!r.measure" class="small muted">Keine Maßnahme</div></td>
            <td><ui-risk v-if="r.type === 'risk'" :r="r" /><ui-badge v-else tone="danger" icon="alert" :label="'Issue: ' + (r.priority || 'offen')" /></td>
            <td>{{ r.responsible || '–' }}</td></tr></tbody>
        </table></div>
        <ui-empty v-else icon="shield" title="Keine offenen Risiken oder Issues"><p>Ein Risiko ist etwas, das schiefgehen <em>könnte</em> (zum Beispiel „Schlüsselperson fällt aus“), ein Issue ist bereits eingetreten.</p><p><router-link class="btn" to="/raid/neu?typ=risk">Risiko erfassen</router-link></p></ui-empty>
      </section>
      <section class="card" aria-labelledby="c-dec">
        <div class="card-head"><h2 id="c-dec"><router-link to="/entscheidungen?faellig=1">Entscheidungsbedarf</router-link></h2>
          <span class="small muted">{{ dash.decisions.open }} offen · {{ dash.decisions.due }} mit Frist ≤ 7 Tage oder überfällig</span></div>
        <div v-if="dash.decisions.rows.length" class="table-wrap"><table class="table compact">
          <thead><tr><th scope="col">ID</th><th scope="col">Frage</th><th scope="col">Entscheider</th><th scope="col">Bis wann</th></tr></thead>
          <tbody><tr v-for="d in dash.decisions.rows" :key="d.id"><td class="code"><router-link :to="'/entscheidungen/' + d.id">{{ d.code }}</router-link></td><td>{{ d.title }}</td><td>{{ d.decider || '–' }}</td>
            <td class="nowrap">{{ $date(d.due_date) }} <ui-badge v-if="d.due.state === 'ueberfaellig'" tone="danger" icon="alert" :label="d.due.days + ' Tage überfällig'" /><ui-badge v-else tone="warn" icon="clock" :label="'in ' + d.due.days + ' Tagen'" /></td></tr></tbody>
        </table></div>
        <p v-else class="muted"><template v-if="dash.decisions.open">Keine Entscheidung mit Frist in den nächsten 7 Tagen oder überfällig.</template><template v-else>Keine offenen Entscheidungen. Offene Fragen, die jemand klären muss, gehören in den <router-link to="/entscheidungen/neu">Entscheidungslog</router-link>.</template></p>
      </section>
      <section class="card" aria-labelledby="c-cr">
        <div class="card-head"><h2 id="c-cr"><router-link to="/aenderungen?offen=1">Offene Änderungsanträge</router-link></h2><span class="small muted">{{ dash.changes.open }} offen</span></div>
        <div v-if="dash.changes.rows.length" class="table-wrap"><table class="table compact">
          <thead><tr><th scope="col">ID</th><th scope="col">Titel</th><th scope="col">Status</th><th scope="col">Auswirkung</th></tr></thead>
          <tbody><tr v-for="c in dash.changes.rows" :key="c.id"><td class="code"><router-link :to="'/aenderungen/' + c.id">{{ c.code }}</router-link></td><td>{{ c.title }}<div v-if="c.tolerance.exceeds" class="small"><strong>Über der Toleranz:</strong> Auftraggeber entscheidet</div></td><td><ui-status :value="c.status" /></td>
            <td class="small"><span v-if="c.effort_pt == null && c.cost_eur == null && c.shift_days == null" class="muted">noch nicht bewertet</span><template v-else>{{ signed(c.effort_pt, ' PT') }} · {{ signed(c.cost_eur, ' €') }} · {{ signed(c.shift_days, ' Tage') }}</template></td></tr></tbody>
        </table></div>
        <p v-else class="muted">Keine offenen Änderungsanträge. Wünscht jemand etwas, das nicht im Projektauftrag steht, wird daraus ein <router-link to="/aenderungen/neu">Änderungsantrag</router-link>.</p>
      </section>
      <section class="card" aria-labelledby="c-budget">
        <div class="card-head"><h2 id="c-budget">Budget und Aufwand</h2><span class="small muted">inkl. genehmigter Änderungen</span></div>
        <div class="table-wrap"><table class="table compact">
          <thead><tr><th scope="col"></th><th scope="col" class="num">Plan</th><th scope="col" class="num">Änderungen</th><th scope="col" class="num">Aktuell</th><th scope="col" class="num">Prognose</th><th scope="col" class="num">Abweichung</th></tr></thead>
          <tbody>
            <tr><th scope="row">Budget</th><td class="num">{{ $euro(dash.budget.plan) || '–' }}</td><td class="num"><router-link to="/aenderungen?status=genehmigt">{{ signed(dash.budget.approved, ' €') }}</router-link></td><td class="num">{{ $euro(dash.budget.current) || '–' }}</td>
              <td class="num">{{ dash.budget.pending ? signed(dash.budget.pending, ' €') + ' bewertet' : '–' }}</td><td class="num">{{ dash.budget.deviationPct != null ? signed(dash.budget.deviationPct, ' %') : '–' }}</td></tr>
            <tr><th scope="row">Personentage</th><td class="num">{{ dash.effort.plan != null ? $num(dash.effort.plan) + ' PT' : '–' }}</td><td class="num">{{ signed(dash.effort.approved, ' PT') }}</td><td class="num">{{ dash.effort.current != null ? $num(dash.effort.current) + ' PT' : '–' }}</td>
              <td class="num">{{ dash.effort.forecast != null ? $num(dash.effort.forecast) + ' PT' : '–' }}</td><td class="num">{{ dash.effort.deviationPct != null ? signed(dash.effort.deviationPct, ' %') : '–' }}</td></tr>
          </tbody>
        </table></div>
        <p class="small muted">Ist-Aufwand {{ $num(dash.effort.actual) || 0 }} PT, Rest {{ $num(dash.effort.rest) || 0 }} PT aus den Arbeitspaketen. Ist-Kosten in Euro werden nicht erfasst.</p>
      </section>
      <section class="card" aria-labelledby="c-sup">
        <div class="card-head"><h2 id="c-sup"><router-link to="/lieferanten">Zulieferer-Überblick</router-link></h2>
          <span class="small muted">{{ dash.suppliers.openDeliveries }} offene Lieferungen<template v-if="dash.suppliers.ask"> · <router-link to="/lieferungen?nachfragen=1">{{ dash.suppliers.ask }} jetzt nachfragen</router-link></template></span></div>
        <div v-if="dash.suppliers.deliveries.length" class="table-wrap"><table class="table compact">
          <thead><tr><th scope="col">Lieferant</th><th scope="col">Lieferung</th><th scope="col">Fällig</th><th scope="col">Status</th><th scope="col">Ampel</th></tr></thead>
          <tbody><tr v-for="d in dash.suppliers.deliveries" :key="d.id"><td>{{ d.supplierName }}</td><td><router-link :to="'/lieferungen/' + d.id"><span class="code">{{ d.code }}</span> {{ d.title }}</router-link></td><td class="nowrap">{{ $date(d.due_date) || '–' }}</td><td><ui-status :value="d.status" /></td><td><ui-ampel :value="d.ampel.value" :manual="d.ampel.manual" /></td></tr></tbody>
        </table></div>
        <p v-else-if="dash.suppliers.total" class="muted">Keine offenen Lieferungen.</p>
        <ui-empty v-else icon="truck" title="Noch keine Lieferanten"><p>Externe Firmen, die etwas liefern (Hardware, Software, Dienstleistung), pflegen Sie hier samt Lieferterminen.</p><p><router-link class="btn" to="/lieferanten/neu">Lieferant anlegen</router-link></p></ui-empty>
      </section>
      <section class="card" aria-labelledby="c-task">
        <div class="card-head"><h2 id="c-task"><router-link to="/aufgaben?sicht=heute">Fällige und überfällige Aufgaben</router-link></h2><span class="small muted">{{ dash.tasks.overdue }} überfällig · {{ dash.tasks.open }} offen</span></div>
        <div v-if="dash.tasks.rows.length" class="table-wrap"><table class="table compact">
          <thead><tr><th scope="col">ID</th><th scope="col">Aufgabe</th><th scope="col">Verantwortlich</th><th scope="col">Fällig</th></tr></thead>
          <tbody><tr v-for="t in dash.tasks.rows" :key="t.id"><td class="code"><router-link :to="'/aufgaben/' + t.id">{{ t.code }}</router-link></td><td>{{ t.title }}</td><td>{{ t.responsible || '–' }}</td><td class="nowrap">{{ $date(t.due_date) }} <ui-overdue :flag="t.overdue" /></td></tr></tbody>
        </table></div>
        <p v-else class="muted"><template v-if="dash.tasks.open">Nichts fällig in den nächsten 7 Tagen.</template><template v-else>Keine offenen Aufgaben. Eine Aufgabe hat <em>einen</em> Verantwortlichen, <em>ein</em> Datum und <em>ein</em> Ergebnis, <router-link to="/aufgaben/neu">neue Aufgabe anlegen</router-link>.</template></p>
      </section>
      <section class="card" aria-labelledby="c-pflege">
        <div class="card-head"><h2 id="c-pflege">Berichte und Pflege</h2></div>
        <ul class="list-plain pflege-list">
          <li v-if="dash.reports.length"><ui-badge tone="warn" icon="clock" :label="dash.reports.length + (dash.reports.length === 1 ? ' Bericht fällig' : ' Berichte fällig')" />
            <span><template v-for="(r, i) in dash.reports" :key="r.id"><router-link :to="'/kommunikation/berichte/' + r.id">{{ r.code }} {{ r.title }}</router-link> ({{ r.due.text.toLowerCase() }})<template v-if="i < dash.reports.length - 1">, </template></template></span></li>
          <li v-else><ui-badge tone="ok" icon="check-circle" label="Berichte im Plan" /> <span><router-link to="/kommunikation/berichte">Berichtswesen</router-link></span></li>
          <li v-if="dash.protocolsToSend"><ui-badge tone="warn" icon="clock" :label="dash.protocolsToSend + (dash.protocolsToSend === 1 ? ' Protokoll zu versenden' : ' Protokolle zu versenden')" /> <router-link to="/besprechungen?sicht=zu-versenden">ansehen</router-link></li>
          <li v-else><ui-badge tone="ok" icon="check-circle" label="Protokolle versendet" /> <router-link to="/besprechungen">Besprechungen</router-link></li>
          <li v-if="dash.contactsOverdue"><ui-badge tone="warn" icon="alert" :label="dash.contactsOverdue + ' Stakeholder ohne Kontakt'" /> <router-link to="/stakeholder?contact=1">ansehen</router-link></li>
          <li v-else><ui-badge tone="ok" icon="check-circle" label="Kontaktpflege im Plan" /> <router-link to="/stakeholder">Stakeholder</router-link></li>
          <li><ui-badge tone="info" icon="file" label="Statusbericht" /> <template v-if="dash.lastReport">zuletzt <router-link :to="'/statusberichte/' + dash.lastReport.id">{{ dash.lastReport.code }}</router-link> vom {{ $date(dash.lastReport.report_date) }} · </template><router-link to="/statusberichte">alle Berichte</router-link> · <router-link to="/statusberichte/neu">neuen Bericht erzeugen</router-link></li>
        </ul>
      </section>
    </div>
    <section class="card" aria-labelledby="c-heads">
      <div class="card-head"><h2 id="c-heads"><router-link to="/heads-up">Vorsicht / Heads-up</router-link></h2><router-link class="btn btn-sm" to="/heads-up"><ui-icon name="plus" /><span>Notiz hinzufügen</span></router-link></div>
      <ul v-if="dash.headsUp.length" class="list-plain heads-list">
        <li v-for="n in dash.headsUp" :key="n.id"><ui-icon name="alert" /><span>{{ n.text }}<span v-if="n.valid_until" class="small muted"> (bis {{ $date(n.valid_until) }})</span></span></li>
      </ul>
      <p v-else class="muted">Keine Notizen. Hier stehen Dinge, die in keine Tabelle passen, aber jeder kennen sollte: Urlaube im Kernteam, geplante Wartungsfenster, die politische Stimmung. <router-link to="/heads-up">Erste Notiz anlegen</router-link>.</p>
    </section>
    <ui-help title="Was ist das hier?">
      <p>Diese Seite fasst den Projektstand auf einer Seite zusammen, so wie die Datei <em>STATUS.md</em> im Handbuch: Sie muss in <strong>fünf Minuten</strong> lesbar sein. Alles hier kommt aus Ihren Daten, es gibt keine Doppelpflege. Jede Karte führt zur Liste, jede ID zum Objekt.</p>
      <p>Grundregel: <strong>Eine Aufgabe hat einen Verantwortlichen, ein Datum und ein Ergebnis.</strong> Wöchentlich gehen Sie die <router-link to="/review">Review-Checkliste</router-link> durch, und alle paar Wochen erzeugen Sie einen <router-link to="/statusberichte/neu">Statusbericht</router-link> für den Auftraggeber.</p>
    </ui-help>`,
};

export const AmpelDetail = {
  data: () => ({ values: { ampel: '', reason: '' }, errors: {}, note: '', AMPEL_TEXT }),
  computed: {
    key() {
      return this.$route.params.dim;
    },
    valid() {
      return OV.isDimension(this.key);
    },
    a() {
      return CK.ampeln(store, store.today()).ampeln[this.key];
    },
    history() {
      return OV.listHistory(store, this.key);
    },
    options() {
      return [
        { value: '', label: '– wählen –' },
        ...Object.entries(OV.AMPEL_LABEL).map(([value, label]) => ({ value, label })),
      ];
    },
  },
  methods: {
    save() {
      const { data, errors } = parseForm(OV.overrideSchema, this.values);
      this.errors = errors || {};
      if (errors) return;
      OV.setOverride(store, this.key, data, this.a.computed ?? this.a.value);
      toast('Ampel überschrieben.');
      this.values = { ampel: '', reason: '' };
    },
    lift() {
      OV.liftOverride(store, this.key, this.note.trim());
      this.note = '';
      toast('Es gilt wieder die berechnete Ampel.');
    },
  },
  template: /*html*/ `
    <not-found v-if="!valid" />
    <template v-else>
    <ui-page-head :title="'Ampel: ' + a.label">
      <template #crumbs><router-link to="/">Startseite</router-link> › Ampel</template>
    </ui-page-head>
    <div class="grid grid-2">
      <div class="card">
        <h2>Aktueller Stand</h2>
        <p><ui-ampel :value="a.value" :manual="a.manual" /></p>
        <h3 class="card-sub">Gründe (berechnet)</h3>
        <ul v-if="a.reasons.length" class="list-plain"><li v-for="(r, i) in a.reasons" :key="i">{{ r }}</li></ul>
        <p v-else class="muted">Keine.</p>
        <template v-if="a.manual">
          <h3 class="card-sub">Manuell überschrieben</h3>
          <p><strong>Begründung:</strong> {{ a.overrideReason }} <span class="muted">(berechnet wäre: {{ AMPEL_TEXT[a.computed] || 'nicht bewertet' }})</span></p>
          <form class="inline-add simple" @submit.prevent="lift">
            <ui-field name="note" label="Notiz zur Aufhebung (optional)" v-model="note" cls="" />
            <button class="btn" type="submit"><ui-icon name="undo" />Berechnete Ampel verwenden</button>
          </form>
        </template>
      </div>
      <div class="card">
        <h2>{{ a.manual ? 'Überschreibung ändern' : 'Manuell überschreiben' }}</h2>
        <p class="muted small">Nur wenn Sie mehr wissen als die Daten. Die Begründung erscheint im Dashboard und im Statusbericht.</p>
        <form novalidate @submit.prevent="save">
          <div class="form-grid">
            <ui-field name="ampel" label="Ampel" type="select" :options="options" v-model="values.ampel" :error="errors.ampel" required cls="col-4" />
            <ui-field name="reason" label="Begründung" type="textarea" :rows="3" v-model="values.reason" :error="errors.reason" required cls="col-12" placeholder="z. B. Lieferant hat Verzug mündlich angekündigt, Meilenstein M-04 wird rot" />
          </div>
          <div class="form-actions"><button class="btn btn-primary" type="submit">Überschreiben</button></div>
        </form>
      </div>
    </div>
    <div class="card">
      <h2>Verlauf der Überschreibungen</h2>
      <div v-if="history.length" class="table-wrap"><table class="table compact">
        <thead><tr><th scope="col">Gesetzt am</th><th scope="col">Ampel</th><th scope="col">Begründung</th><th scope="col">Berechnet war</th><th scope="col">Beendet</th></tr></thead>
        <tbody><tr v-for="h in history" :key="h.id"><td class="nowrap">{{ $dateTime(h.created_at) }}</td><td><ui-ampel :value="h.ampel" /></td><td>{{ h.reason }}</td><td>{{ AMPEL_TEXT[h.computed_ampel] || '–' }}</td><td>{{ h.ended_at ? $dateTime(h.ended_at) + ' (' + (h.end_note || 'aufgehoben') + ')' : 'aktiv' }}</td></tr></tbody>
      </table></div>
      <p v-else class="muted">Diese Ampel wurde noch nie überschrieben.</p>
    </div>
    </template>`,
};

export const Gaps = {
  mixins: [queryFilters(['q', 'modul'])],
  computed: {
    info() {
      return collect(store, store.today(), { modul: this.f.modul, q: this.f.q });
    },
    all() {
      return collect(store, store.today());
    },
  },
  template: /*html*/ `
    <ui-page-head kicker="Überblick" title="Lücken & Hinweise" sub="Was fehlt noch? Fehlende empfohlene Angaben und fällige Pflegeschritte aus allen Modulen an einer Stelle." />
    <ui-help title="Wozu diese Liste?">
      <p>Empfohlene Angaben dürfen beim Speichern leer bleiben, damit Sie nicht ausgebremst werden. Hier sehen Sie gesammelt, was noch fehlt, und gelangen mit einem Klick zum Objekt. Arbeiten Sie die Liste zum Beispiel bei der <router-link to="/review">Wochenreview</router-link> ab.</p>
    </ui-help>
    <div class="card">
      <div class="filters">
        <div class="field"><label for="f-q">Suche</label><input id="f-q" type="search" v-model="f.q" placeholder="ID, Titel, Hinweis …"></div>
        <div class="field"><label for="f-modul">Modul</label>
          <select id="f-modul" v-model="f.modul"><option value="">alle ({{ all.total }})</option><option v-for="c in all.counts" :key="c.key" :value="c.key">{{ c.label }} ({{ c.count }})</option></select></div>
        <button v-if="filtered" class="btn btn-quiet" type="button" @click="resetFilters">Zurücksetzen</button>
      </div>
      <template v-if="info.modules.length">
        <section v-for="m in info.modules" :key="m.key" class="gap-group section-gap">
          <h2 class="gap-title"><router-link :to="m.url">{{ m.label }}</router-link> <span class="small muted">({{ m.count }})</span></h2>
          <ul class="list-plain gap-list">
            <li v-for="(i, n) in m.items" :key="n"><router-link :to="i.url"><span class="code">{{ i.code }}</span> {{ i.title }}</router-link><ui-hints :list="i.hints" /></li>
          </ul>
        </section>
      </template>
      <ui-empty v-else icon="check-circle" title="Keine Lücken"><p>Für diese Auswahl ist nichts offen.</p></ui-empty>
    </div>`,
};

export const routes = [
  { path: '/', component: Cockpit, meta: { title: 'Startseite' } },
  { path: '/ampel/:dim', component: AmpelDetail, meta: { title: 'Ampel' } },
  { path: '/luecken', component: Gaps, meta: { title: 'Lücken & Hinweise' } },
];

export { DIMENSIONS, MODULES };
