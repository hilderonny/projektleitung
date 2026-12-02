// Einarbeitung und Vertretung: Übersicht, Übergabeprotokoll, Fundorte von Zugängen
import { store, readyPaths } from '../context.mjs';
import { toast, confirmAction } from '../ui/components.mjs';
import { parseForm, toFormValues } from '../lib/validate.mjs';
import { warningText } from '../lib/secrets.mjs';
import * as H from '../logic/handover.mjs';

readyPaths.add('/einarbeitung');

const KEY_HINT = /*html*/ `<div class="callout callout-warn"><ui-icon name="key" /><span><strong>Keine Passwörter, Zugangsdaten oder Tokens speichern.</strong> Hier stehen nur Hinweise, wo Zugänge liegen und wer sie vergibt.</span></div>`;

const Handover = {
  data: () => ({ showArchive: false }),
  computed: {
    o() {
      return H.overview(store, store.today());
    },
    weeks() {
      return Math.floor(this.o.daysRange / 7);
    },
    archivedAccess: () => H.listAccess(store, { archived: true }),
    archivedHandovers: () => H.listHandovers(store, { archived: true }),
  },
  methods: {
    print: () => window.print(),
    async archiveHandover(h) {
      if (
        await confirmAction('Übergabeprotokoll archivieren? Es lässt sich wiederherstellen.', {
          label: 'Archivieren',
          danger: false,
        })
      ) {
        H.setHandoverArchived(store, h.id, true);
        toast('Übergabeprotokoll archiviert.');
      }
    },
    async archiveAccess(a) {
      if (
        await confirmAction(`Fundort „${a.system}“ archivieren?`, {
          label: 'Archivieren',
          danger: false,
        })
      ) {
        H.setAccessArchived(store, a.id, true);
        toast('Fundort archiviert.');
      }
    },
    restoreHandover(h) {
      H.setHandoverArchived(store, h.id, false);
      toast('Übergabeprotokoll wiederhergestellt.');
    },
    restoreAccess(a) {
      H.setAccessArchived(store, a.id, false);
      toast('Fundort wiederhergestellt.');
    },
    due: (m) => m.forecast_date || m.plan_date,
  },
  template: /*html*/ `
    <ui-page-head :kicker="'Überblick · Stand ' + $date(o.today)" title="Einarbeitung und Vertretung" :sub="'Eine Vertretung soll sich in ca. ' + o.totalMinutes + ' Minuten einarbeiten und das Projekt danach einige Tage oder Wochen handlungsfähig führen können. Diese Seite stellt dafür alles aus den aktuellen Daten zusammen.'">
      <button class="btn" type="button" @click="print"><ui-icon name="printer" /><span>Drucken</span></button>
      <router-link class="btn btn-primary" to="/einarbeitung/uebergabe/neu"><ui-icon name="plus" /><span>Übergabeprotokoll anlegen</span></router-link>
    </ui-page-head>
    ${KEY_HINT}
    <ui-help title="Wie nutze ich diese Seite?">
      <p><strong>Für die Vertretung:</strong> Lesen Sie die Punkte von oben nach unten. Der Abschnitt „Das Wichtigste in drei Sätzen“ genügt für den ersten Überblick, die Tabelle „Fällig in den nächsten 4 Wochen“ sagt Ihnen, was in Ihrer Zeit ansteht.</p>
      <p><strong>Für die Projektleitung vor der Abwesenheit:</strong> Legen Sie ein Übergabeprotokoll an (Zeitraum, Erreichbarkeit, offene Zusagen) und pflegen Sie die Fundorte der Zugänge. Alles andere entsteht automatisch aus Ihren Daten.</p>
    </ui-help>
    <section class="card" aria-labelledby="e-start">
      <h2 id="e-start">1. Schnell-Einstieg: Lesereihenfolge</h2>
      <div class="table-wrap"><table class="table compact">
        <thead><tr><th scope="col">#</th><th scope="col">Seite</th><th scope="col">Zweck</th><th scope="col">Stand</th><th scope="col" class="num">Zeit</th></tr></thead>
        <tbody><tr v-for="r in o.reading" :key="r.n"><td>{{ r.n }}</td><td><router-link :to="r.url">{{ r.title }}</router-link></td><td>{{ r.purpose }}</td><td class="muted">{{ r.figure }}</td><td class="num">{{ r.min }} Min.</td></tr></tbody>
      </table></div>
      <p class="small muted">Danach bei Bedarf: <router-link to="/raci">RACI</router-link>, <router-link to="/arbeitspakete">Arbeitspakete</router-link>, <router-link to="/meilensteine">Meilensteine</router-link>, <router-link to="/schnittstellen">Schnittstellen</router-link>, <router-link to="/glossar">Glossar</router-link>.</p>
    </section>
    <section class="card" aria-labelledby="e-drei">
      <h2 id="e-drei">2. Das Wichtigste in drei Sätzen</h2>
      <ol>
        <li><strong>Ziel des Projekts:</strong> <template v-if="o.facts.goal">{{ o.facts.goal }}</template><template v-else>Noch kein Hauptziel erfasst (<router-link to="/projekt/bearbeiten">im Projektauftrag ergänzen</router-link>).</template></li>
        <li><strong>Größtes Risiko derzeit:</strong> <template v-if="o.facts.risk"><router-link :to="'/raid/' + o.facts.risk.id"><span class="code">{{ o.facts.risk.code }}</span> {{ o.facts.risk.title }}</router-link><template v-if="o.facts.risk.value"> (Risikowert {{ o.facts.risk.value }})</template></template><template v-else>Kein offenes Risiko erfasst.</template></li>
        <li><strong>Nächster Meilenstein / wichtigste Entscheidung:</strong>
          <template v-if="o.facts.milestone"><router-link :to="'/meilensteine/' + o.facts.milestone.id"><span class="code">{{ o.facts.milestone.code }}</span> {{ o.facts.milestone.title }}</router-link> am {{ $date(due(o.facts.milestone)) }}</template><template v-else>kein offener Meilenstein</template>;
          <template v-if="o.facts.decision"><router-link :to="'/entscheidungen/' + o.facts.decision.id"><span class="code">{{ o.facts.decision.code }}</span> {{ o.facts.decision.title }}</router-link><template v-if="o.facts.decision.due_date"> (bis {{ $date(o.facts.decision.due_date) }})</template></template><template v-else>keine offene Entscheidung</template>.</li>
      </ol>
      <p>Gesamtampel: <ui-ampel :value="o.facts.gesamt.value" :manual="o.facts.gesamt.manual" /> <router-link class="small" to="/">zur Startseite</router-link></p>
    </section>
    <section class="card" aria-labelledby="e-termine">
      <h2 id="e-termine">3. Wiederkehrende Termine</h2>
      <div v-if="o.events.length" class="table-wrap"><table class="table compact">
        <thead><tr><th scope="col">ID</th><th scope="col">Termin</th><th scope="col">Rhythmus</th><th scope="col">Teilnehmer</th><th scope="col">Ziel</th><th scope="col">Protokoll</th></tr></thead>
        <tbody><tr v-for="e in o.events" :key="e.id"><td class="code"><router-link :to="'/kommunikation/termine/' + e.id">{{ e.code }}</router-link></td><td>{{ e.title }}</td><td>{{ e.rhythm || '–' }}</td><td>{{ e.participants || '–' }}</td><td>{{ e.purpose || '–' }}</td><td>{{ e.storage || '–' }}</td></tr></tbody>
      </table></div>
      <p v-else class="muted">Noch keine Regeltermine. Teambesprechung, Lenkungskreis oder Lieferanten-Jour-fixe legen Sie im <router-link to="/kommunikation/termine/neu">Kommunikationsplan</router-link> an, sie erscheinen dann hier.</p>
    </section>
    <section class="card" aria-labelledby="e-faellig">
      <h2 id="e-faellig">4. Fällig in den nächsten {{ weeks }} Wochen</h2>
      <p class="small muted">Aufgaben, Meilensteine, Entscheidungen, Lieferungen, Abhängigkeiten, Issues und Berichte, zuerst das Überfällige. Täglich: Projektpostfach prüfen, Blocker im Team klären. Wöchentlich: die <router-link to="/review">Review-Checkliste</router-link> abarbeiten.</p>
      <div v-if="o.upcoming.length" class="table-wrap"><table class="table compact">
        <thead><tr><th scope="col">Bis</th><th scope="col">Art</th><th scope="col">Was</th><th scope="col">Mit wem</th></tr></thead>
        <tbody><tr v-for="u in o.upcoming" :key="u.kind + u.code"><td class="nowrap">{{ $date(u.date) }} <ui-overdue :flag="u.overdue" /></td><td>{{ u.kind }}</td><td><router-link :to="u.url"><span class="code">{{ u.code }}</span> {{ u.title }}</router-link></td><td>{{ u.who || '–' }}</td></tr></tbody>
      </table></div>
      <p v-else class="muted">In den nächsten {{ weeks }} Wochen ist nichts mit Termin erfasst.</p>
    </section>
    <section class="card" aria-labelledby="e-befugnis">
      <h2 id="e-befugnis">5. Befugnisse der Vertretung</h2>
      <div class="table-wrap"><table class="table compact">
        <thead><tr><th scope="col">Darf selbst entscheiden</th><th scope="col">Nur nach Rücksprache mit der Projektleitung</th><th scope="col">Nur durch den Auftraggeber</th></tr></thead>
        <tbody><tr>
          <td><ul><li>Aufgaben priorisieren und zuweisen</li><li>Besprechungen einberufen</li><li>Protokolle und Berichte versenden</li></ul></td>
          <td><ul><li>Termine einzelner Arbeitspakete verschieben<template v-if="o.toleranceDays != null"> (bis zu {{ o.toleranceDays }} Tage, Toleranz aus dem Projektauftrag)</template></li><li>Zusagen an Lieferanten</li></ul></td>
          <td><ul><li>Änderungen an Budget, Gesamttermin und Umfang</li><li>Vertragliche Änderungen</li><li>Abnahme von Meilensteinen</li></ul></td>
        </tr></tbody>
      </table></div>
      <p class="small muted">Vorlage aus dem Handbuch. Abweichende Absprachen gehören ins Übergabeprotokoll.</p>
    </section>
    <section class="card" aria-labelledby="e-eskal">
      <h2 id="e-eskal">6. Eskalationswege</h2>
      <div class="table-wrap"><table class="table compact">
        <thead><tr><th scope="col">Situation</th><th scope="col">Erste Stelle</th><th scope="col">Zweite Stelle</th><th scope="col">Frist</th></tr></thead>
        <tbody><tr v-for="r in o.escalation.rows" :key="r.situation"><td>{{ r.situation }}</td><td>{{ r.first || '– (nicht hinterlegt, bitte im Übergabeprotokoll ergänzen)' }}</td><td>{{ r.second || '–' }}</td><td>{{ r.deadline }}</td></tr></tbody>
      </table></div>
      <template v-if="o.escalation.suppliers.length">
        <h3 class="card-sub">Lieferanten mit offenen Lieferungen</h3>
        <div class="table-wrap"><table class="table compact">
          <thead><tr><th scope="col">Lieferant</th><th scope="col">Ansprechpartner</th><th scope="col">Eskalationskontakt</th></tr></thead>
          <tbody><tr v-for="s in o.escalation.suppliers" :key="s.name"><td>{{ s.name }}</td><td>{{ s.first || '–' }}</td><td>{{ s.second || '–' }}</td></tr></tbody>
        </table></div>
      </template>
    </section>
    <section class="card" aria-labelledby="e-zusagen">
      <h2 id="e-zusagen">7. Offene Zusagen und Besonderheiten</h2>
      <template v-if="o.commitments.manual.length"><h3 class="card-sub">Aus dem Übergabeprotokoll</h3><ul><li v-for="(l, i) in o.commitments.manual" :key="i">{{ l }}</li></ul></template>
      <template v-if="o.commitments.derived.length"><h3 class="card-sub">Aus den Daten</h3><ul><li v-for="c in o.commitments.derived" :key="c.kind + c.code">{{ c.kind }} <router-link :to="c.url"><span class="code">{{ c.code }}</span> {{ c.title }}</router-link>: {{ c.note }}</li></ul></template>
      <p v-if="!o.commitments.manual.length && !o.commitments.derived.length" class="muted">Nichts erfasst. Hier gehört alles hin, was nirgends sonst dokumentiert ist, zum Beispiel „Herr X wurde Zugang zur Testumgebung bis Monatsende versprochen“. Tragen Sie es im Übergabeprotokoll unter „Offene Zusagen und Besonderheiten“ ein.</p>
    </section>
    <section class="card" id="uebergabe" aria-labelledby="e-uebergabe">
      <div class="card-head"><h2 id="e-uebergabe">8. Übergabeprotokoll</h2><router-link class="btn btn-sm" to="/einarbeitung/uebergabe/neu"><ui-icon name="plus" /><span>Neues Protokoll</span></router-link></div>
      <template v-if="o.latest">
        <div v-if="o.latest.secrets.length" class="callout callout-danger" role="alert"><ui-icon name="key" /><span>Das Protokoll enthält vermutlich ein Passwort oder Token (Felder: {{ o.latest.secrets.join(', ') }}). Bitte entfernen und nur den Fundort notieren.</span></div>
        <dl class="kv">
          <dt>Vertretungszeitraum</dt><dd>{{ $date(o.latest.period_from) || '–' }} bis {{ $date(o.latest.period_to) || '–' }}</dd>
          <dt>Vertretung</dt><dd>{{ o.latest.deputy || '–' }}</dd>
          <dt>Übergeben am</dt><dd>{{ $date(o.latest.handed_over_on) || '–' }}</dd>
          <dt>Stand des Projektstatus</dt><dd>{{ $date(o.latest.status_date) || '–' }}</dd>
          <dt>Erreichbarkeit im Notfall</dt><dd class="prewrap">{{ o.latest.emergency_contact || '–' }}</dd>
          <dt>Besonders beachten</dt><dd class="prewrap">{{ o.latest.special_notes || '–' }}</dd>
          <dt>Bestätigung Vertretung</dt><dd>{{ o.latest.confirmation || '–' }}</dd>
        </dl>
        <p class="no-print"><router-link class="btn btn-sm" :to="'/einarbeitung/uebergabe/' + o.latest.id + '/bearbeiten'"><ui-icon name="edit" /><span>Bearbeiten</span></router-link>
          <button class="btn btn-sm" type="button" @click="archiveHandover(o.latest)"><ui-icon name="archive" /><span>Archivieren</span></button></p>
        <template v-if="o.handovers.length > 1">
          <h3 class="card-sub">Frühere Protokolle</h3>
          <ul class="list-plain"><li v-for="p in o.handovers.slice(1)" :key="p.id">{{ $date(p.handed_over_on) || 'ohne Datum' }}, {{ $date(p.period_from) || '–' }} bis {{ $date(p.period_to) || '–' }}, {{ p.deputy || 'ohne Vertretung' }} · <router-link :to="'/einarbeitung/uebergabe/' + p.id + '/bearbeiten'">ansehen</router-link></li></ul>
        </template>
      </template>
      <ui-empty v-else icon="clipboard" title="Noch kein Übergabeprotokoll">
        <p>Bevor Sie sich vertreten lassen, halten Sie hier fest: Zeitraum, Erreichbarkeit im Notfall, was besonders zu beachten ist und welche informellen Zusagen laufen. Die Vertretung bestätigt es.</p>
        <p><router-link class="btn btn-primary" to="/einarbeitung/uebergabe/neu">Übergabeprotokoll anlegen</router-link></p>
      </ui-empty>
    </section>
    <section class="card" id="zugaenge" aria-labelledby="e-zugang">
      <div class="card-head"><h2 id="e-zugang">9. Wichtige Orte und Zugänge (nur Fundorte)</h2><router-link class="btn btn-sm" to="/einarbeitung/zugaenge/neu"><ui-icon name="plus" /><span>Fundort hinzufügen</span></router-link></div>
      <div v-if="o.access.length" class="table-wrap"><table class="table compact">
        <thead><tr><th scope="col">Ressource</th><th scope="col">Ort / Link</th><th scope="col">Zugang über</th><th scope="col">Hinweise</th><th scope="col" class="no-print"><span class="visually-hidden">Aktionen</span></th></tr></thead>
        <tbody><tr v-for="a in o.access" :key="a.id"><td><strong>{{ a.system }}</strong><div v-if="a.secrets.length" class="small"><ui-badge tone="danger" icon="key" label="sieht nach Passwort aus" /></div></td>
          <td>{{ a.location || '–' }}</td><td>{{ a.contact || '–' }}</td><td class="prewrap">{{ a.notes || '–' }}</td>
          <td class="nowrap no-print"><router-link class="btn btn-quiet btn-sm" :to="'/einarbeitung/zugaenge/' + a.id + '/bearbeiten'"><ui-icon name="edit" /><span>Bearbeiten</span></router-link>
            <button class="btn btn-quiet btn-sm" type="button" @click="archiveAccess(a)"><ui-icon name="archive" /><span>Archivieren</span></button></td></tr></tbody>
      </table></div>
      <ui-empty v-else icon="key" title="Noch keine Fundorte">
        <p>Tragen Sie ein, <em>wo</em> Zugänge liegen, nicht die Zugänge selbst, zum Beispiel „Ticket-System, Passwortmanager Tresor Projekt, vergeben durch IT-Betrieb“. Typisch sind Repository, Ticket-System, Projektpostfach, Dokumentenablage und die Testumgebungen.</p>
        <p><router-link class="btn btn-primary" to="/einarbeitung/zugaenge/neu">Ersten Fundort anlegen</router-link></p>
      </ui-empty>
      <p class="small no-print"><button class="btn btn-quiet btn-sm" type="button" @click="showArchive = !showArchive">{{ showArchive ? 'Archiv ausblenden' : 'Archivierte Einträge anzeigen' }}</button></p>
    </section>
    <section v-if="showArchive" class="card" id="archiv">
      <h2>Archiv</h2>
      <template v-if="archivedAccess.length"><h3 class="card-sub">Fundorte</h3>
        <ul class="list-plain"><li v-for="a in archivedAccess" :key="a.id">{{ a.system }} <button class="btn btn-sm" type="button" @click="restoreAccess(a)">Wiederherstellen</button></li></ul></template>
      <template v-if="archivedHandovers.length"><h3 class="card-sub">Übergabeprotokolle</h3>
        <ul class="list-plain"><li v-for="h in archivedHandovers" :key="h.id">{{ $date(h.handed_over_on) || 'ohne Datum' }}, {{ h.deputy || 'ohne Vertretung' }} <button class="btn btn-sm" type="button" @click="restoreHandover(h)">Wiederherstellen</button></li></ul></template>
      <p v-if="!archivedAccess.length && !archivedHandovers.length" class="muted">Nichts archiviert.</p>
    </section>`,
};

// Gemeinsames Formular für Übergabeprotokoll und Fundort
function simpleForm({
  get,
  fields,
  schema,
  validate,
  secrets,
  create,
  update,
  defaults,
  newTitle,
  editTitle,
  intro,
  savedMsg,
}) {
  return {
    data() {
      const item = this.$route.params.id ? get(store, Number(this.$route.params.id)) : null;
      return {
        item,
        values: item ? toFormValues(item, Object.keys(schema)) : defaults(),
        errors: {},
      };
    },
    computed: {
      title() {
        return this.item ? editTitle : newTitle;
      },
      fields: () => fields,
      intro: () => intro,
    },
    methods: {
      submit() {
        const r = parseForm(schema, this.values);
        const errors = r.errors || (validate && validate(r.data)) || {};
        this.errors = errors;
        if (Object.keys(errors).length) return;
        if (this.item) update(store, this.item.id, r.data);
        else create(store, r.data);
        const found = secrets(r.data);
        if (found.length) toast(warningText(found), 'warn');
        else toast(savedMsg);
        this.$router.push('/einarbeitung');
      },
    },
    template: /*html*/ `
      <ui-page-head :title="title">
        <template #crumbs><router-link to="/einarbeitung">Einarbeitung</router-link></template>
      </ui-page-head>
      <div class="callout callout-warn"><ui-icon name="key" /><span v-html="intro"></span></div>
      <form-shell :errors="errors" cancel-to="/einarbeitung" no-legend @submit="submit">
        <div class="card"><div class="form-grid">
          <ui-field v-for="f in fields" :key="f.name" v-model="values[f.name]" :name="f.name" :label="f.label" :type="f.type || 'text'" :required="f.required" :hint="f.hint" :rows="f.rows || 4" :cls="f.cls || 'col-6'" :error="errors[f.name]" />
        </div></div>
      </form-shell>`,
  };
}

const HandoverForm = simpleForm({
  get: H.getHandover,
  schema: H.handoverSchema,
  validate: H.validateHandover,
  secrets: H.handoverSecrets,
  create: H.createHandover,
  update: H.updateHandover,
  defaults: () => ({ status_date: store.today(), handed_over_on: store.today() }),
  newTitle: 'Übergabeprotokoll anlegen',
  editTitle: 'Übergabeprotokoll bearbeiten',
  savedMsg: 'Übergabeprotokoll gespeichert.',
  intro:
    '<strong>Keine Passwörter, Zugangsdaten oder Tokens eintragen.</strong> Notieren Sie nur, <em>wo</em> etwas liegt und <em>wer</em> Zugang vergibt. Texte, die wie ein Passwort aussehen, werden beim Speichern beanstandet.',
  fields: [
    { name: 'period_from', label: 'Vertretungszeitraum von', type: 'date', cls: 'col-4' },
    { name: 'period_to', label: 'bis', type: 'date', cls: 'col-4' },
    { name: 'handed_over_on', label: 'Übergeben am', type: 'date', cls: 'col-4' },
    { name: 'deputy', label: 'Vertretung (Name)' },
    {
      name: 'status_date',
      label: 'Stand des Projektstatus bei Übergabe',
      type: 'date',
      hint: 'Vorbelegt mit heute.',
    },
    {
      name: 'emergency_contact',
      label: 'Erreichbarkeit der Projektleitung im Notfall',
      type: 'textarea',
      rows: 2,
      cls: 'col-12',
    },
    {
      name: 'special_notes',
      label: 'Besonders beachten',
      type: 'textarea',
      rows: 4,
      cls: 'col-12',
    },
    {
      name: 'commitments',
      label: 'Offene Zusagen und Besonderheiten',
      type: 'textarea',
      rows: 5,
      cls: 'col-12',
      hint: 'Ein Punkt pro Zeile, z. B. „Herr X wurde Zugang zur Testumgebung bis Monatsende versprochen“.',
    },
    { name: 'confirmation', label: 'Bestätigung Vertretung (Name, Datum)', cls: 'col-12' },
  ],
});

const AccessForm = simpleForm({
  get: H.getAccess,
  schema: H.accessSchema,
  secrets: H.accessSecrets,
  create: H.createAccess,
  update: H.updateAccess,
  defaults: () => ({}),
  newTitle: 'Fundort hinzufügen',
  editTitle: 'Fundort bearbeiten',
  savedMsg: 'Fundort gespeichert.',
  intro:
    '<strong>Hier steht kein Passwort, nur der Fundort.</strong> Richtig: „Passwortmanager, Tresor Projekt, Eintrag Ticketsystem“. Falsch: das Passwort selbst. Die App warnt, wenn ein Text wie ein Passwort oder Token aussieht.',
  fields: [
    {
      name: 'system',
      label: 'System / Ressource',
      required: true,
      hint: 'z. B. Ticket-System, Projekt-Repository, Testumgebung',
    },
    {
      name: 'location',
      label: 'Ort / Link (Fundort)',
      hint: 'z. B. Link zum System oder „Passwortmanager, Tresor Projekt“',
    },
    { name: 'contact', label: 'Zugang über (Ansprechpartner)', hint: 'Wer vergibt den Zugang?' },
    { name: 'notes', label: 'Hinweise', type: 'textarea', rows: 3, cls: 'col-12' },
  ],
});

export const routes = [
  { path: '/einarbeitung', component: Handover, meta: { title: 'Einarbeitung' } },
  {
    path: '/einarbeitung/uebergabe/neu',
    component: HandoverForm,
    meta: { title: 'Übergabeprotokoll' },
  },
  {
    path: '/einarbeitung/uebergabe/:id/bearbeiten',
    component: HandoverForm,
    meta: { title: 'Übergabeprotokoll' },
  },
  { path: '/einarbeitung/zugaenge/neu', component: AccessForm, meta: { title: 'Fundort' } },
  {
    path: '/einarbeitung/zugaenge/:id/bearbeiten',
    component: AccessForm,
    meta: { title: 'Fundort' },
  },
];
