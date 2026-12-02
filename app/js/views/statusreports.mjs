// Statusberichte: Liste, Erzeugen (neu oder Korrektur), Ansicht, Druck
import { store, readyPaths } from '../context.mjs';
import { toast } from '../ui/components.mjs';
import { queryFilters } from '../ui/register.mjs';
import { PrintPage } from '../ui/print.mjs';
import { parseForm } from '../lib/validate.mjs';
import { formatNumber } from '../lib/format.mjs';
import { createdBy } from '../logic/auditview.mjs';
import * as SB from '../logic/statusreports.mjs';
import * as CO from '../logic/comm.mjs';
import { UiTrend } from './cockpit.mjs';

readyPaths.add('/statusberichte');

const signed = (n, unit = '') =>
  n === null || n === undefined || n === ''
    ? '–'
    : n > 0
      ? `+${formatNumber(n)}${unit}`
      : n < 0
        ? `−${formatNumber(-n)}${unit}`
        : `0${unit}`;
const DIM_LABEL = {
  gesamt: 'Gesamt',
  termine: 'Termine',
  budget: 'Budget',
  umfang: 'Umfang/Qualität',
  ressourcen: 'Ressourcen/Team',
  zulieferer: 'Zulieferer',
};

const AmpelTable = {
  components: { UiTrend },
  props: { snap: Object, comments: Object, edit: Boolean },
  data: () => ({ keys: SB.DIM_KEYS, DIM_LABEL }),
  template: /*html*/ `
    <div class="table-wrap"><table class="table report-table">
      <thead><tr><th scope="col">Dimension</th><th scope="col">Ampel</th><th scope="col">Trend</th><th scope="col">Kommentar</th></tr></thead>
      <tbody>
        <tr v-for="key in keys" :key="key" :class="{ 'row-total': key === 'gesamt' }">
          <th scope="row">{{ DIM_LABEL[key] }}</th>
          <td><ui-ampel :value="snap.ampel[key].value" /><div v-if="snap.ampel[key].manual" class="small">manuell überschrieben: {{ snap.ampel[key].overrideReason }}</div></td>
          <td><ui-trend :t="snap.ampel[key].trend" /></td>
          <td><template v-if="edit">
            <label class="visually-hidden" :for="'f-comment_' + key">Kommentar {{ DIM_LABEL[key] }}</label>
            <textarea :id="'f-comment_' + key" rows="2" v-model="comments['comment_' + key]" :placeholder="key === 'gesamt' ? 'z. B. Im Plan bis auf den ERP-Testzugang, siehe Entscheidungsbedarf' : (['gelb', 'rot'].includes(snap.ampel[key].value) ? 'Warum? Und was tun Sie dagegen?' : null)"></textarea>
          </template><template v-else>{{ comments[key] || '–' }}</template></td>
        </tr>
      </tbody>
    </table></div>
    <p class="small muted">Trend: ↑ besser · → gleich · ↓ schlechter<template v-if="snap.baseline"> (gegenüber {{ snap.baseline.label }} vom {{ $date(snap.baseline.date) }})</template><template v-else>; noch kein Vergleichsstand</template></p>`,
};

const Lines = {
  props: { text: String },
  template: /*html*/ `<ul v-if="$lines(text).length"><li v-for="(l, i) in $lines(text)" :key="i">{{ l.startsWith('- ') ? l.slice(2) : l }}</li></ul><p v-else class="muted">–</p>`,
};

// Abschnitte 2 und 5–8 aus dem eingefrorenen Datenstand
const Section = {
  props: { snap: Object, part: String },
  methods: { signed },
  template: /*html*/ `
    <template v-if="part === 'decisions'">
      <div v-if="snap.decisions.length" class="table-wrap"><table class="table report-table">
        <thead><tr><th scope="col">ID</th><th scope="col">Thema</th><th scope="col">Entscheidung benötigt von</th><th scope="col">Bis</th><th scope="col">Empfehlung der Projektleitung</th><th scope="col">Folge bei Verzug</th></tr></thead>
        <tbody><tr v-for="d in snap.decisions" :key="d.code"><td class="code">{{ d.code }}</td><td>{{ d.title }}</td><td>{{ d.decider || '–' }}</td>
          <td class="nowrap">{{ $date(d.due) || '–' }} <ui-badge v-if="d.overdue" tone="danger" icon="alert" label="überfällig" /></td><td>{{ d.recommendation || '–' }}</td><td>{{ d.consequence || '–' }}</td></tr></tbody>
      </table></div>
      <p v-else>Kein Entscheidungsbedarf in diesem Zeitraum.</p>
    </template>
    <template v-else-if="part === 'milestones'">
      <div v-if="snap.milestones.length" class="table-wrap"><table class="table report-table">
        <thead><tr><th scope="col">ID</th><th scope="col">Meilenstein</th><th scope="col">Plan</th><th scope="col">Prognose</th><th scope="col">Status</th><th scope="col">Ampel</th></tr></thead>
        <tbody><tr v-for="m in snap.milestones" :key="m.code"><td class="code">{{ m.code }}</td><td>{{ m.title }}</td><td class="nowrap">{{ $date(m.plan) || '–' }}</td><td class="nowrap">{{ $date(m.forecast) || '–' }}</td><td>{{ m.status }}</td><td><ui-ampel :value="m.ampel.value" :manual="m.ampel.manual" /></td></tr></tbody>
      </table></div>
      <p v-else>Keine Meilensteine erfasst.</p>
    </template>
    <template v-else-if="part === 'risks'">
      <div v-if="snap.risks.length" class="table-wrap"><table class="table report-table">
        <thead><tr><th scope="col">ID</th><th scope="col">Thema</th><th scope="col">Bewertung</th><th scope="col">Maßnahme</th><th scope="col">Verantwortlich</th><th scope="col">Veränderung seit letztem Bericht</th></tr></thead>
        <tbody><tr v-for="r in snap.risks" :key="r.code"><td class="code">{{ r.code }}</td><td>{{ r.title }}<div v-if="r.escalate" class="small"><strong>Eskalation an Auftraggeber prüfen</strong></div></td>
          <td><template v-if="r.type === 'risk'">{{ r.rating }}<template v-if="r.value != null"> ({{ r.value }})</template></template><template v-else>Issue, Priorität {{ r.rating }}</template></td>
          <td>{{ r.measure || '–' }}</td><td>{{ r.responsible || '–' }}</td><td>{{ r.change ? r.change.label : '–' }}</td></tr></tbody>
      </table></div>
      <p v-else>Keine offenen Risiken oder Issues.</p>
    </template>
    <template v-else-if="part === 'budget'">
      <div class="table-wrap"><table class="table report-table">
        <thead><tr><th scope="col"></th><th scope="col" class="num">Plan</th><th scope="col" class="num">Genehmigte Änderungen</th><th scope="col" class="num">Plan inkl. Änderungen</th><th scope="col" class="num">Ist</th><th scope="col" class="num">Prognose bis Ende</th><th scope="col" class="num">Abweichung</th></tr></thead>
        <tbody>
          <tr><th scope="row">Budget</th><td class="num">{{ $euro(snap.budget.plan) || '–' }}</td><td class="num">{{ signed(snap.budget.approved, ' €') }}</td><td class="num">{{ $euro(snap.budget.current) || '–' }}</td><td class="num">nicht erfasst</td>
            <td class="num">{{ $euro(snap.budget.current) || '–' }}<div v-if="snap.budget.pending" class="small">+ {{ $euro(snap.budget.pending) }} bewertet, noch offen</div></td><td class="num">{{ snap.budget.deviationPct != null ? signed(snap.budget.deviationPct, ' %') : '–' }}</td></tr>
          <tr><th scope="row">Personentage</th><td class="num">{{ snap.effort.plan != null ? $num(snap.effort.plan) + ' PT' : '–' }}</td><td class="num">{{ signed(snap.effort.approved, ' PT') }}</td><td class="num">{{ snap.effort.current != null ? $num(snap.effort.current) + ' PT' : '–' }}</td>
            <td class="num">{{ $num(snap.effort.actual) || 0 }} PT</td><td class="num">{{ snap.effort.forecast != null ? $num(snap.effort.forecast) + ' PT' : '–' }}</td><td class="num">{{ snap.effort.deviationPct != null ? signed(snap.effort.deviationPct, ' %') : '–' }}</td></tr>
        </tbody>
      </table></div>
      <p class="small muted">Ist-Kosten in Euro werden im Cockpit nicht erfasst; die Prognose entspricht dem Plan inkl. genehmigter Änderungen. Aufwand (Ist, Prognose) kommt aus den Arbeitspaketen.</p>
    </template>
    <template v-else-if="part === 'changes'">
      <div v-if="snap.changes.length" class="table-wrap"><table class="table report-table">
        <thead><tr><th scope="col">CR-ID</th><th scope="col">Titel</th><th scope="col">Status</th><th scope="col">Auswirkung (Aufwand / Termin / Budget)</th></tr></thead>
        <tbody><tr v-for="c in snap.changes" :key="c.code"><td class="code">{{ c.code }}</td><td>{{ c.title }}<div v-if="c.overTolerance" class="small"><strong>Über der Toleranz:</strong> Auftraggeber entscheidet</div></td><td>{{ c.status }}</td><td>{{ c.impact }}</td></tr></tbody>
      </table></div>
      <p v-else>Keine Änderungsanträge seit dem letzten Bericht.</p>
    </template>`,
};

const ReportBody = {
  components: { AmpelTable, Lines, ReportSection: Section },
  props: { r: Object, savedBy: Object },
  template: /*html*/ `
    <article class="report">
      <header class="report-head">
        <h1>{{ r.title }}</h1>
        <p class="report-meta">
          {{ r.code }} · Version {{ r.version }}<template v-if="r.previousReport"> (Korrektur von {{ r.previousReport.code }})</template>
          · Berichtsdatum {{ $date(r.report_date) }}
          <template v-if="r.period_from || r.period_to">· Berichtszeitraum {{ $date(r.period_from) || '…' }} bis {{ $date(r.period_to) || '…' }}</template>
          <br>Verfasser: {{ r.author || '–' }} · Empfänger: {{ r.recipients || '–' }}
          <template v-if="savedBy"><br>Gespeichert von {{ savedBy.actor }} am {{ savedBy.at }}</template>
          <template v-if="r.sent_on"><br>Versendet am {{ $date(r.sent_on) }}</template>
        </p>
      </header>
      <h2>1. Auf einen Blick</h2>
      <ampel-table :snap="r.snapshot" :comments="r.comments || {}" />
      <p><strong>Gesamteinschätzung:</strong> {{ r.summary || '–' }}</p>
      <h2>2. Entscheidungsbedarf (zuerst lesen!)</h2>
      <report-section :snap="r.snapshot" part="decisions" />
      <h2>3. Erreicht im Berichtszeitraum</h2>
      <lines :text="r.achieved" />
      <h2>4. Geplant für den nächsten Zeitraum</h2>
      <lines :text="r.planned" />
      <h2>5. Meilensteine</h2>
      <report-section :snap="r.snapshot" part="milestones" />
      <h2>6. Risiken und Issues (Top 3–5)</h2>
      <report-section :snap="r.snapshot" part="risks" />
      <h2>7. Budget und Aufwand</h2>
      <report-section :snap="r.snapshot" part="budget" />
      <h2>8. Änderungen seit dem letzten Bericht</h2>
      <report-section :snap="r.snapshot" part="changes" />
      <h2>9. Sonstiges</h2>
      <lines :text="r.other" />
      <footer class="report-foot small muted">Datenstand vom {{ $date(r.snapshot.generatedOn) }}, eingefroren beim Speichern. Erzeugt aus dem Projektleitungs-Cockpit.</footer>
    </article>`,
};

export const ReportList = {
  mixins: [queryFilters(['q', 'ampel', 'aktuell', 'archiv'])],
  computed: {
    rows() {
      const q = this.$route.query;
      return SB.listItems(store, {
        q: this.f.q,
        ampel: this.f.ampel,
        aktuell: this.f.aktuell === '1',
        archived: this.f.archiv === '1',
        sort: q.sort,
        dir: q.dir,
      });
    },
    total() {
      return SB.countAll(store);
    },
  },
  template: /*html*/ `
    <ui-page-head kicker="Verlauf" title="Statusberichte" sub="Gespeicherte Berichte an Auftraggeber und Lenkungskreis. Jede Version ist eingefroren und bleibt als Nachweis erhalten.">
      <router-link class="btn btn-primary" to="/statusberichte/neu"><ui-icon name="plus" /><span>Statusbericht erzeugen</span></router-link>
    </ui-page-head>
    <module-help topic="statusberichte" />
    <div class="card">
      <div class="filters">
        <div class="field"><label for="f-q">Suche</label><input id="f-q" type="search" v-model="f.q" placeholder="ID, Titel, Verfasser, Empfänger …"></div>
        <div class="field"><label for="f-ampel">Gesamtampel</label>
          <select id="f-ampel" v-model="f.ampel"><option value="">alle</option><option value="gruen">Im Plan</option><option value="gelb">Gefahr</option><option value="rot">Plan verfehlt</option></select></div>
        <div class="field"><label for="f-aktuell">Versionen</label>
          <select id="f-aktuell" v-model="f.aktuell"><option value="">alle Versionen</option><option value="1">nur aktuelle</option></select></div>
        <div class="field"><label for="f-archiv">Bestand</label>
          <select id="f-archiv" v-model="f.archiv"><option value="">aktive</option><option value="1">Archiv</option></select></div>
        <button v-if="filtered" class="btn btn-quiet" type="button" @click="resetFilters">Zurücksetzen</button>
      </div>
      <div v-if="rows.length" class="table-wrap"><table class="table compact">
        <thead><tr><sort-th label="ID" k="code" def="date" /><sort-th label="Bericht" k="title" def="date" /><sort-th label="Datum" k="date" def="date" /><th scope="col">Zeitraum</th><sort-th label="Version" k="version" def="date" /><sort-th label="Gesamtampel" k="ampel" def="date" /><th scope="col">Verfasser</th><th scope="col">Versand</th></tr></thead>
        <tbody>
          <tr v-for="r in rows" :key="r.id" :class="{ 'row-archived': r.archived_at }">
            <td class="code"><router-link :to="'/statusberichte/' + r.id">{{ r.code }}</router-link></td>
            <td><router-link :to="'/statusberichte/' + r.id"><strong>{{ r.title }}</strong></router-link><div v-if="r.replaced" class="small muted">ersetzt durch eine neuere Version</div></td>
            <td class="nowrap">{{ $date(r.report_date) }}</td>
            <td class="nowrap"><template v-if="r.period_from || r.period_to">{{ $date(r.period_from) || '…' }} – {{ $date(r.period_to) || '…' }}</template><template v-else>–</template></td>
            <td>{{ r.version }}</td>
            <td><ui-ampel :value="r.gesamt.value" /></td>
            <td>{{ r.author || '–' }}</td>
            <td class="nowrap"><template v-if="r.sent_on">{{ $date(r.sent_on) }}</template><span v-else class="muted">nicht vermerkt</span></td>
          </tr>
        </tbody>
      </table></div>
      <p v-else-if="f.archiv" class="muted">Keine archivierten Berichte.</p>
      <ui-empty v-else-if="total === 0" icon="file" title="Noch keine Statusberichte">
        <p>Das Cockpit stellt den Bericht aus Ihren Daten zusammen: Ampeln, Meilensteine, Top-Risiken, Entscheidungsbedarf, Änderungen und Budget. Sie ergänzen zwei Sätze Gesamteinschätzung, das Erreichte und den Ausblick.</p>
        <p><router-link class="btn btn-primary" to="/statusberichte/neu">Ersten Statusbericht erzeugen</router-link></p>
      </ui-empty>
      <p v-else class="muted">Keine Berichte für diese Auswahl.</p>
    </div>`,
};

export const ReportNew = {
  components: { AmpelTable, ReportSection: Section },
  data() {
    const basisId = Number(this.$route.query.basis) || null;
    const draft = SB.draftFor(store, store.today(), { basisId, author: store.state.user.name });
    return { draft, values: draft.values, errors: {} };
  },
  computed: {
    snapshot() {
      return this.draft.snapshot;
    },
    basis() {
      return this.draft.basis;
    },
    commOptions() {
      return [
        { value: '', label: '– keiner –' },
        ...CO.reports
          .all(store)
          .map((r) => ({ value: String(r.id), label: `${r.code} ${r.title}` })),
      ];
    },
  },
  methods: {
    save() {
      const { data, errors } = parseForm(SB.schema, this.values);
      const extra = data ? SB.validate(data) : null;
      this.errors = { ...errors, ...extra };
      if (errors || extra) return;
      const id = SB.create(store, data, store.today());
      toast('Statusbericht gespeichert und eingefroren.');
      this.$router.push(`/statusberichte/${id}`);
    },
  },
  template: /*html*/ `
    <ui-page-head :title="basis ? 'Neue Version von ' + basis.code : 'Statusbericht erzeugen'" sub="Der Datenstand unten kommt aus Ihren aktuellen Daten. Ergänzen Sie die Texte und speichern Sie den Bericht als Version: Er wird dann eingefroren und nicht mehr umgeschrieben.">
      <template #crumbs><router-link to="/statusberichte">Statusberichte</router-link> › {{ basis ? 'Neue Version' : 'Neu' }}</template>
    </ui-page-head>
    <module-help topic="statusberichte" />
    <form-shell :errors="errors" cancel-to="/statusberichte" no-legend save-label="Als Version speichern" @submit="save">
      <div class="card">
        <h2>Kopf</h2>
        <div class="form-grid">
          <ui-field name="title" label="Titel" v-model="values.title" :error="errors.title" required cls="col-8" placeholder="z. B. Statusbericht November" hint="So, dass man ihn in der Liste wiederfindet." />
          <ui-field name="report_date" label="Berichtsdatum" type="date" v-model="values.report_date" :error="errors.report_date" required cls="col-4" />
          <ui-field name="period_from" label="Berichtszeitraum von" type="date" v-model="values.period_from" :error="errors.period_from" cls="col-4" hint="Meist der Tag nach dem letzten Bericht." />
          <ui-field name="period_to" label="bis" type="date" v-model="values.period_to" :error="errors.period_to" cls="col-4" />
          <ui-field name="author" label="Verfasser" v-model="values.author" cls="col-4" placeholder="z. B. Ihr Name" />
          <ui-field name="recipients" label="Empfänger" v-model="values.recipients" cls="col-12" placeholder="z. B. Dr. Marlene Vogt, Lenkungskreis" hint="Wer bekommt den Bericht? Steht im Kommunikationsplan." />
        </div>
      </div>
      <div class="card">
        <h2>1. Auf einen Blick</h2>
        <p class="muted small">Die Ampeln kommen aus Ihren Daten. Schreiben Sie zu jeder gelben oder roten Ampel einen Kommentar: warum, und was Sie dagegen tun.</p>
        <ampel-table :snap="snapshot" :comments="values" edit />
        <div class="form-grid">
          <ui-field name="summary" label="Gesamteinschätzung in zwei Sätzen" type="textarea" :rows="3" v-model="values.summary" cls="col-12" placeholder="z. B. Das Projekt liegt bis auf die ERP-Schnittstelle im Plan. Für die Eskalation beim Hersteller brauchen wir bis 05.12. Ihre Entscheidung (E-008)." hint="Wie steht es, und was ist das Wichtigste? Viele lesen nur diesen Teil." />
        </div>
      </div>
      <div class="card"><h2>2. Entscheidungsbedarf <span class="small muted">(aus dem Entscheidungslog)</span></h2><report-section :snap="snapshot" part="decisions" /></div>
      <div class="card">
        <h2>3. und 4. Erreicht und geplant</h2>
        <div class="form-grid">
          <ui-field name="achieved" label="Erreicht im Berichtszeitraum" type="textarea" :rows="7" v-model="values.achieved" cls="col-6" placeholder="z. B. Infrastruktur abgenommen (M-02)" hint="Vorschlag aus erledigten Aufgaben, abgenommenen Meilensteinen und Entscheidungen. Ein Punkt pro Zeile, als Ergebnis formuliert; kürzen Sie auf das Wichtige." />
          <ui-field name="planned" label="Geplant für den nächsten Zeitraum" type="textarea" :rows="7" v-model="values.planned" cls="col-6" placeholder="z. B. Client-Beta für den Abnahmetest bereitstellen (M-04)" hint="Vorschlag aus Meilensteinen und Aufgaben der nächsten 14 Tage." />
        </div>
      </div>
      <div class="card"><h2>5. Meilensteine</h2><report-section :snap="snapshot" part="milestones" /></div>
      <div class="card"><h2>6. Risiken und Issues</h2><report-section :snap="snapshot" part="risks" /></div>
      <div class="card"><h2>7. Budget und Aufwand</h2><report-section :snap="snapshot" part="budget" /></div>
      <div class="card"><h2>8. Änderungen seit dem letzten Bericht</h2><report-section :snap="snapshot" part="changes" /></div>
      <div class="card">
        <h2>9. Sonstiges und Versand</h2>
        <div class="form-grid">
          <ui-field name="other" label="Sonstiges" type="textarea" :rows="4" v-model="values.other" cls="col-12" placeholder="z. B. Urlaubszeit im Dezember: Kernteam vom 22.12. bis 02.01. nur eingeschränkt erreichbar" hint="Was die Empfänger sonst wissen sollten: Personal, Urlaube, Termine." />
          <ui-field name="comm_report_id" label="Bericht im Kommunikationsplan" type="select" :options="commOptions" v-model="values.comm_report_id" cls="col-6" hint="Optional: verknüpft den Statusbericht mit dem Eintrag im Berichtswesen." />
          <ui-field name="mark_sent" label="Versand" type="checkbox" check-label="Im Kommunikationsplan als heute versendet vermerken" v-model="values.mark_sent" cls="col-6" hint="Setzt „zuletzt versendet“ des gewählten Berichts auf heute. Die App versendet selbst nichts." />
        </div>
        <p class="small muted">Der Datenstand wird beim Speichern neu aus den aktuellen Daten erzeugt und eingefroren.</p>
      </div>
    </form-shell>`,
};

export const ReportShow = {
  components: { ReportBody },
  data: () => ({ savedBy: null }),
  computed: {
    r() {
      return SB.getDetail(store, Number(this.$route.params.id));
    },
  },
  async created() {
    if (this.r) this.savedBy = await createdBy(store, 'status_report', this.r.id);
  },
  methods: {
    archive() {
      SB.setArchived(store, this.r.id, true);
      toast('Statusbericht archiviert.');
    },
    restore() {
      SB.setArchived(store, this.r.id, false);
      toast('Statusbericht wiederhergestellt.');
    },
  },
  template: /*html*/ `
    <not-found v-if="!r" />
    <template v-else>
    <ui-page-head :title="r.code + ' · Version ' + r.version" :sub="'Gespeichert am ' + $dateTime(r.created_at) + '. Der Inhalt ist eingefroren und lässt sich nicht mehr ändern.'">
      <template #crumbs><router-link to="/statusberichte">Statusberichte</router-link> › {{ r.code }}</template>
      <detail-actions :archived="Boolean(r.archived_at)" :archive-text="'Statusbericht ' + r.code + ' archivieren? Er bleibt unverändert erhalten und lässt sich wiederherstellen.'" @archive="archive" @restore="restore">
        <router-link class="btn btn-primary" :to="'/statusberichte/' + r.id + '/druck'"><ui-icon name="printer" /><span>Druckansicht</span></router-link>
        <router-link class="btn" :to="'/statusberichte/neu?basis=' + r.id"><ui-icon name="repeat" /><span>Neue Version (Korrektur)</span></router-link>
      </detail-actions>
    </ui-page-head>
    <div v-if="r.archived_at" class="callout callout-warn"><ui-icon name="archive" /><span>Dieser Bericht ist archiviert.</span></div>
    <div v-if="r.newerVersions.length" class="callout callout-warn"><ui-icon name="info" /><span>Zu diesem Bericht gibt es eine neuere Version:
      <template v-for="(n, i) in r.newerVersions" :key="n.id"><router-link :to="'/statusberichte/' + n.id">{{ n.code }} (Version {{ n.version }})</router-link><template v-if="i < r.newerVersions.length - 1">, </template></template>.</span></div>
    <div v-if="r.previousReport" class="callout"><ui-icon name="info" /><span>Korrektur von <router-link :to="'/statusberichte/' + r.previousReport.id">{{ r.previousReport.code }} (Version {{ r.previousReport.version }})</router-link>.</span></div>
    <div v-if="r.commReport" class="callout"><ui-icon name="megaphone" /><span>Berichtswesen: <router-link :to="'/kommunikation/berichte/' + r.commReport.id">{{ r.commReport.code }} {{ r.commReport.title }}</router-link><template v-if="r.sent_on">, am {{ $date(r.sent_on) }} als versendet vermerkt</template>.</span></div>
    <div class="card report-card"><report-body :r="r" :saved-by="savedBy" /></div>
    <refs-panel type="status_report" :id="r.id" :readonly="Boolean(r.archived_at)" />
    <history-panel type="status_report" :id="r.id" />
    </template>`,
};

export const ReportPrint = {
  components: { ReportBody, PrintPage },
  data: () => ({ savedBy: null }),
  computed: {
    r() {
      return SB.getDetail(store, Number(this.$route.params.id));
    },
  },
  async created() {
    if (this.r) this.savedBy = await createdBy(store, 'status_report', this.r.id);
  },
  template: /*html*/ `
    <not-found v-if="!r" />
    <print-page v-else :title="'Statusbericht ' + r.code" :back-to="'/statusberichte/' + r.id"><report-body :r="r" :saved-by="savedBy" /></print-page>`,
};

export const routes = [
  { path: '/statusberichte', component: ReportList, meta: { title: 'Statusberichte' } },
  { path: '/statusberichte/neu', component: ReportNew, meta: { title: 'Statusbericht erzeugen' } },
  { path: '/statusberichte/:id(\\d+)', component: ReportShow, meta: { title: 'Statusbericht' } },
  {
    path: '/statusberichte/:id(\\d+)/druck',
    component: ReportPrint,
    meta: { title: 'Statusbericht drucken', print: true },
  },
];
