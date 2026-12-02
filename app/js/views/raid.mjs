// RAID-Log: Liste je Typ, Detail, Formular (Felder je Typ)
import { store, readyPaths } from '../context.mjs';
import { toast } from '../ui/components.mjs';
import { queryFilters } from '../ui/register.mjs';
import { registerForm } from '../ui/registerform.mjs';
import { AMPEL_OPTIONS, toOptions, flags } from '../lib/options.mjs';
import * as R from '../logic/raid.mjs';
import * as SH from '../logic/stakeholders.mjs';

readyPaths.add('/raid');

const typeOf = (route) => (R.TYPE_KEYS.includes(route.query.typ) ? route.query.typ : 'risk');
const hintCount = (n) => `${n} ${n === 1 ? 'Hinweis' : 'Hinweise'}`;
const trunc = (s, n) => (s && s.length > n ? s.slice(0, n - 1) + '…' : s);
const PRIO = {
  hoch: ['danger', 'x-octagon'],
  mittel: ['warn', 'alert'],
  niedrig: ['muted', 'minus'],
};

// Risikowert (W × A) als Badge
export const UiRisk = {
  props: { r: Object },
  computed: {
    tone() {
      return { hoch: 'danger', mittel: 'warn', niedrig: 'ok' }[this.r.cls?.key];
    },
    icon() {
      return { hoch: 'x-octagon', mittel: 'alert', niedrig: 'check-circle' }[this.r.cls?.key];
    },
  },
  template: /*html*/ `<ui-badge v-if="r.value == null" tone="muted" icon="minus" label="nicht bewertet" /><ui-badge v-else :tone="tone" :icon="icon" :label="r.cls.label + ' (' + r.value + ')'" />`,
};

const EMPTY_TEXT = {
  risk: 'Ein Risiko beschreiben Sie als Kette „Ursache → Ereignis → Folge“, zum Beispiel „Zulieferer X liefert die Schnittstellenspezifikation verspätet → Entwicklung Client verzögert sich → Meilenstein M-05 gefährdet“. Bewerten Sie Wahrscheinlichkeit und Auswirkung von 1 bis 4 und nennen Sie eine Maßnahme.',
  assumption:
    'Eine Annahme ist etwas, das Sie für wahr halten, aber nicht abgesichert haben, zum Beispiel „Testumgebung steht ab 01.12. bereit (Aussage IT-Betrieb)“. Legen Sie einen Termin fest, bis wann Sie sie prüfen.',
  issue:
    'Ein Issue ist ein Problem, das jetzt besteht. Meist entsteht es aus einem eingetretenen Risiko: Wandeln Sie das Risiko dann per Knopf um.',
  dependency:
    'Eine Abhängigkeit ist etwas, das Sie von jemand anderem brauchen, zum Beispiel „Netzwerkfreischaltung für die Testumgebung (Netzwerkteam → Projekt) bis 15.12.“.',
};

export const RaidList = {
  components: { UiRisk },
  mixins: [queryFilters(['q', 'status', 'klasse', 'kategorie', 'stale', 'archiv'])],
  data: () => ({ categories: R.CATEGORIES, PRIO }),
  computed: {
    typ() {
      return typeOf(this.$route);
    },
    cfg() {
      return R.TYPES[this.typ];
    },
    rows() {
      const q = this.$route.query;
      return R.listItems(store, store.today(), {
        type: this.typ,
        q: this.f.q,
        status: this.f.status,
        klasse: this.f.klasse,
        kategorie: this.f.kategorie,
        stale: this.f.stale === '1',
        archived: this.f.archiv === '1',
        sort: q.sort,
        dir: q.dir,
      });
    },
    counts() {
      return R.typeCounts(store, store.today());
    },
    tabs() {
      return R.TYPE_KEYS.map((t) => ({
        to: { path: '/raid', query: { typ: t } },
        label: `${R.TYPES[t].plural} (${this.counts[t].open})`,
        key: t,
      }));
    },
    highRisks() {
      return this.rows.filter((r) => r.cls?.escalate && !r.closed);
    },
    defSort() {
      return this.typ === 'risk' ? 'wert' : 'due';
    },
    emptyText() {
      return EMPTY_TEXT[this.typ];
    },
  },
  methods: {
    hintCount,
    trunc,
    setStatus(r, s) {
      R.setStatus(store, r.id, s, store.today());
    },
    reviewed(r) {
      R.markReviewed(store, r.id, store.today());
    },
    convert(r) {
      const res = R.convertToIssue(store, r.id, store.today());
      if (res.ok) {
        toast(`Issue ${res.code} angelegt.`);
        this.$router.push(`/raid/${res.issueId}`);
      } else toast(res.error, 'warn');
    },
  },
  template: /*html*/ `
    <ui-page-head kicker="Steuerung" title="RAID-Log" sub="Risiken, Annahmen, Issues und Abhängigkeiten: alles, was den Projekterfolg gefährden kann.">
      <router-link class="btn btn-primary" :to="'/raid/neu?typ=' + typ"><ui-icon name="plus" />Neu: {{ cfg.label }}</router-link>
    </ui-page-head>
    <ui-tabs :items="tabs" :active="typ" />
    <module-help topic="raid" :variant="typ" />
    <div v-if="highRisks.length && !f.archiv" class="callout callout-danger" role="note"><ui-icon name="x-octagon" /> {{ highRisks.length }} {{ highRisks.length === 1 ? 'Risiko' : 'Risiken' }} mit hohem Wert (ab 9): <strong>Eskalation an den Auftraggeber prüfen.</strong></div>
    <div class="card">
      <div class="filters">
        <div class="field"><label for="f-q">Suche</label><input id="f-q" type="search" v-model="f.q" placeholder="ID, Text, Maßnahme …"></div>
        <div class="field"><label for="f-status">Status</label>
          <select id="f-status" v-model="f.status"><option value="">offene</option><option value="alle">alle</option><option v-for="s in cfg.statuses" :key="s" :value="s">{{ s }}</option></select></div>
        <template v-if="typ === 'risk'">
          <div class="field"><label for="f-klasse">Einstufung</label>
            <select id="f-klasse" v-model="f.klasse"><option value="">alle</option><option v-for="k in ['hoch', 'mittel', 'niedrig']" :key="k" :value="k">{{ k }}</option></select></div>
          <div class="field"><label for="f-kategorie">Kategorie</label>
            <select id="f-kategorie" v-model="f.kategorie"><option value="">alle</option><option v-for="c in categories" :key="c" :value="c">{{ c }}</option></select></div>
        </template>
        <div class="field"><label for="f-stale">Pflege</label>
          <select id="f-stale" v-model="f.stale"><option value="">alle</option><option value="1">nur veraltet (über 14 Tage)</option></select></div>
        <div class="field"><label for="f-archiv">Anzeige</label>
          <select id="f-archiv" v-model="f.archiv"><option value="">aktive</option><option value="1">Archiv</option></select></div>
        <button v-if="filtered" class="btn btn-quiet" type="button" @click="resetFilters">Zurücksetzen</button>
      </div>
      <div v-if="rows.length" class="table-wrap"><table class="table compact">
        <thead><tr>
          <template v-if="typ === 'risk'"><sort-th label="ID" k="code" :def="defSort" /><sort-th label="Risiko" k="title" :def="defSort" /><th class="num">W</th><th class="num">A</th><sort-th label="Wert" k="wert" :def="defSort" /><th>Maßnahme</th><sort-th label="Verantwortlich" k="responsible" :def="defSort" /><sort-th label="Frist" k="due" :def="defSort" /><sort-th label="Status" k="status" :def="defSort" /><sort-th label="Geprüft" k="review" :def="defSort" /></template>
          <template v-else-if="typ === 'assumption'"><sort-th label="ID" k="code" :def="defSort" /><sort-th label="Annahme" k="title" :def="defSort" /><th>Grundlage</th><sort-th label="Prüfung bis" k="due" :def="defSort" /><sort-th label="Verantwortlich" k="responsible" :def="defSort" /><sort-th label="Status" k="status" :def="defSort" /><sort-th label="Geprüft" k="review" :def="defSort" /></template>
          <template v-else-if="typ === 'issue'"><sort-th label="ID" k="code" :def="defSort" /><sort-th label="Issue" k="title" :def="defSort" /><sort-th label="Priorität" k="priority" :def="defSort" /><th>Maßnahme</th><sort-th label="Verantwortlich" k="responsible" :def="defSort" /><sort-th label="Frist" k="due" :def="defSort" /><sort-th label="Status" k="status" :def="defSort" /><sort-th label="Geprüft" k="review" :def="defSort" /></template>
          <template v-else><sort-th label="ID" k="code" :def="defSort" /><sort-th label="Abhängigkeit" k="title" :def="defSort" /><th>Von → An</th><sort-th label="Benötigt bis" k="due" :def="defSort" /><th>Zugesagt bis</th><sort-th label="Verantwortlich" k="responsible" :def="defSort" /><sort-th label="Status" k="status" :def="defSort" /><th>Ampel</th><sort-th label="Geprüft" k="review" :def="defSort" /></template>
        </tr></thead>
        <tbody>
          <tr v-for="r in rows" :key="r.id" :class="{ 'row-archived': r.archived_at }">
            <td class="code">{{ r.code }}</td>
            <td class="col-title">
              <router-link :to="'/raid/' + r.id"><strong>{{ trunc(r.title, 140) }}</strong></router-link>
              <div v-if="r.category" class="small muted">{{ r.category }}</div>
              <div v-if="r.type === 'risk' && r.cls.escalate && !r.closed" class="small"><ui-icon name="alert" /> Eskalation an Auftraggeber prüfen</div>
              <div v-if="r.type === 'risk' && r.status === 'eingetreten' && !r.convertedCode && !r.archived_at"><button class="btn btn-sm" type="button" @click="convert(r)"><ui-icon name="arrow-right" /><span>In Issue umwandeln</span></button></div>
              <div v-if="r.convertedCode" class="small muted">Issue: {{ r.convertedCode }}</div>
              <div v-if="r.hints.length" class="small muted" :title="r.hints.join(' ')"><ui-icon name="alert" /> {{ hintCount(r.hints.length) }}</div>
            </td>
            <template v-if="typ === 'risk'">
              <td class="num">{{ r.probability || '–' }}</td><td class="num">{{ r.impact || '–' }}</td>
              <td class="risk-cell" :title="r.probability + ' × ' + r.impact"><ui-risk :r="r" /></td>
              <td>{{ trunc(r.measure, 70) || '–' }}</td>
              <td>{{ r.responsible || '–' }}</td>
              <td><span class="nowrap">{{ $date(r.due_date) || '–' }}</span><div v-if="r.overdue"><ui-overdue flag /></div></td>
            </template>
            <template v-else-if="typ === 'assumption'">
              <td>{{ trunc(r.basis, 80) || '–' }}</td>
              <td><span class="nowrap">{{ $date(r.due_date) || '–' }}</span><div v-if="r.overdue"><ui-overdue flag /></div></td>
              <td>{{ r.responsible || '–' }}</td>
            </template>
            <template v-else-if="typ === 'issue'">
              <td><ui-badge v-if="r.priority" :tone="PRIO[r.priority][0]" :icon="PRIO[r.priority][1]" :label="r.priority" /><template v-else>–</template>
                <div v-if="r.escalate"><ui-badge tone="danger" icon="alert" label="Eskalation nötig" /></div>
                <div v-if="r.originCode" class="small muted">aus {{ r.originCode }}</div></td>
              <td>{{ trunc(r.measure, 70) || '–' }}</td>
              <td>{{ r.responsible || '–' }}</td>
              <td><span class="nowrap">{{ $date(r.due_date) || '–' }}</span><div v-if="r.overdue"><ui-overdue flag /></div></td>
            </template>
            <template v-else>
              <td>{{ r.direction || '–' }}</td>
              <td><span class="nowrap">{{ $date(r.due_date) || '–' }}</span><div v-if="r.overdue"><ui-overdue flag /></div></td>
              <td class="nowrap">{{ $date(r.promised_date) || '–' }}</td>
              <td>{{ r.responsible || '–' }}</td>
            </template>
            <td><ui-status v-if="r.archived_at" :value="r.status" /><ui-status-select v-else :value="r.status" :options="cfg.statuses" :label="'Status von ' + r.code" @change="setStatus(r, $event)" /></td>
            <td v-if="typ === 'dependency'" :title="r.ampel.reason"><ui-ampel :value="r.ampel.value" :manual="r.ampel.manual" /></td>
            <td>
              <template v-if="r.closed">–</template>
              <template v-else>
                <span class="nowrap">{{ $date(r.last_reviewed) || 'nie' }}</span>
                <div v-if="r.review.stale"><ui-badge tone="warn" icon="clock" :label="'seit ' + r.review.days + ' Tagen ungeprüft'" /></div>
                <button v-if="!r.archived_at" class="btn btn-quiet btn-sm" type="button" title="Prüfdatum auf heute setzen" @click="reviewed(r)"><ui-icon name="check-circle" /><span>Geprüft</span></button>
              </template>
            </td>
          </tr>
        </tbody>
      </table></div>
      <p v-else-if="f.archiv" class="muted">Keine archivierten Einträge dieses Typs.</p>
      <ui-empty v-else-if="counts[typ].open === 0 && !f.q && !f.status && !f.stale" icon="shield" :title="'Noch keine ' + cfg.plural">
        <p>{{ emptyText }}</p>
        <p><router-link class="btn btn-primary" :to="'/raid/neu?typ=' + typ">Ersten Eintrag anlegen</router-link></p>
      </ui-empty>
      <p v-else class="muted">Keine Einträge für diese Auswahl.</p>
    </div>`,
};

export const RaidShow = {
  components: { UiRisk },
  computed: {
    item() {
      return R.getDetail(store, Number(this.$route.params.id), store.today());
    },
    cfg() {
      return R.TYPES[this.item.type];
    },
    originItem() {
      return this.item.origin_id ? store.get('raid_items', this.item.origin_id) : null;
    },
    convertedItem() {
      return store.all('raid_items').find((r) => r.origin_id === this.item.id) || null;
    },
  },
  methods: {
    setStatus(s) {
      R.setStatus(store, this.item.id, s, store.today());
    },
    reviewed() {
      R.markReviewed(store, this.item.id, store.today());
    },
    convert() {
      const res = R.convertToIssue(store, this.item.id, store.today());
      if (res.ok) {
        toast(res.existing ? `Bereits umgewandelt: ${res.code}.` : `Issue ${res.code} angelegt.`);
        this.$router.push(`/raid/${res.issueId}`);
      } else toast(res.error, 'warn');
    },
    archive() {
      const typ = this.item.type;
      R.register.setArchived(store, this.item.id, true);
      toast('Eintrag archiviert.');
      this.$router.push(`/raid?typ=${typ}`);
    },
    restore() {
      R.register.setArchived(store, this.item.id, false);
      toast('Eintrag wiederhergestellt.');
    },
  },
  template: /*html*/ `
    <not-found v-if="!item" />
    <template v-else>
    <ui-page-head :title="item.title" :code="item.code">
      <template #crumbs><router-link :to="'/raid?typ=' + item.type">RAID-Log</router-link> › {{ cfg.plural }} › {{ item.code }}</template>
      <template #title><ui-badge v-if="item.archived_at" tone="muted" icon="archive" label="archiviert" /></template>
      <detail-actions :archived="Boolean(item.archived_at)" :edit-to="'/raid/' + item.id + '/bearbeiten'" :archive-text="'Eintrag „' + item.code + '“ archivieren? Er lässt sich jederzeit wiederherstellen.'" @archive="archive" @restore="restore">
        <router-link class="btn" :to="'/aufgaben/neu?von=raid_item:' + item.id"><ui-icon name="plus" />Aufgabe dazu anlegen</router-link>
        <button v-if="item.type === 'risk' && !item.convertedCode" class="btn btn-sm" type="button" @click="convert"><ui-icon name="arrow-right" /><span>In Issue umwandeln</span></button>
      </detail-actions>
    </ui-page-head>
    <hints-card v-if="!item.archived_at" :hints="item.hints" :edit-to="'/raid/' + item.id + '/bearbeiten'" />
    <div v-if="item.type === 'risk' && item.cls.escalate && !item.closed" class="callout callout-danger" role="note"><ui-icon name="x-octagon" /> Hoher Risikowert ({{ item.value }}): <strong>Eskalation an den Auftraggeber prüfen.</strong></div>
    <div class="grid grid-2">
      <div class="card">
        <h2>Stand</h2>
        <dl class="kv">
          <dt>Typ</dt><dd>{{ cfg.label }}</dd>
          <dt>Status</dt><dd><ui-status v-if="item.archived_at" :value="item.status" /><ui-status-select v-else :value="item.status" :options="cfg.statuses" @change="setStatus" /></dd>
          <template v-if="item.type === 'risk'">
            <dt>Risikowert</dt><dd><ui-risk :r="item" /><span v-if="item.value" class="formula"> W {{ item.probability }} × A {{ item.impact }}</span></dd>
            <dt>Kategorie</dt><dd>{{ item.category || '–' }}</dd>
          </template>
          <template v-if="item.type === 'issue'">
            <dt>Priorität</dt><dd>{{ item.priority || '–' }}</dd>
            <dt>Eskalation</dt><dd><ui-badge v-if="item.escalate" tone="danger" icon="alert" label="nötig" /><template v-else>nicht nötig</template></dd>
          </template>
          <template v-if="item.type === 'dependency'">
            <dt>Von → An</dt><dd>{{ item.direction || '–' }}</dd>
            <dt>Ampel</dt><dd><ui-ampel :value="item.ampel.value" :manual="item.ampel.manual" /><div v-if="item.ampel.reason" class="small muted">{{ item.ampel.manual ? 'Begründung: ' : 'Grund: ' }}{{ item.ampel.reason }}</div></dd>
            <dt>Kontaktperson</dt><dd>{{ item.contact || '–' }}</dd>
            <dt>Zugesagt bis</dt><dd>{{ $date(item.promised_date) || '–' }}</dd>
          </template>
          <dt>Verantwortlich</dt><dd>{{ item.responsible || '–' }}</dd>
          <dt>{{ cfg.dueLabel }}</dt><dd>{{ $date(item.due_date) || '–' }} <ui-overdue :flag="item.overdue" /></dd>
          <dt>Zuletzt geprüft</dt>
          <dd><template v-if="item.closed">–</template><template v-else>{{ $date(item.last_reviewed) || 'noch nie' }}
            <ui-badge v-if="item.review.stale" tone="warn" icon="clock" :label="'seit ' + item.review.days + ' Tagen ungeprüft'" />
            <button v-if="!item.archived_at" class="btn btn-sm" type="button" @click="reviewed"><ui-icon name="check-circle" /><span>Jetzt geprüft</span></button></template></dd>
          <template v-if="item.closed_on"><dt>Geschlossen am</dt><dd>{{ $date(item.closed_on) }}</dd></template>
        </dl>
      </div>
      <div class="card">
        <template v-if="item.type === 'risk' || item.type === 'issue'">
          <h2>Maßnahme</h2>
          <ref-text v-if="item.measure" :text="item.measure" />
          <p v-else class="muted">Noch keine Maßnahme. Was beugt vor, und was tun Sie, wenn es eintritt?</p>
        </template>
        <template v-if="item.type === 'assumption'">
          <h2>Grundlage</h2>
          <ref-text v-if="item.basis" :text="item.basis" />
          <p v-else class="muted">Woher stammt die Annahme?</p>
        </template>
        <template v-if="item.type === 'dependency'">
          <h2>Notizen</h2>
          <ref-text v-if="item.notes" :text="item.notes" />
          <p v-else class="muted">Keine Notizen.</p>
        </template>
        <template v-if="item.consequence"><h3 class="card-sub">{{ item.type === 'assumption' ? 'Konsequenz, wenn falsch' : 'Auswirkung' }}</h3><ref-text :text="item.consequence" /></template>
        <template v-if="item.notes && item.type !== 'dependency'"><h3 class="card-sub">Notizen</h3><ref-text :text="item.notes" /></template>
        <template v-if="item.result"><h3 class="card-sub">Ergebnis</h3><ref-text :text="item.result" /></template>
        <p v-if="originItem" class="small">Entstanden aus <router-link :to="'/raid/' + originItem.id">{{ originItem.code }}</router-link>.</p>
        <p v-if="convertedItem" class="small">Umgewandelt in Issue <router-link :to="'/raid/' + convertedItem.id">{{ convertedItem.code }}</router-link>.</p>
      </div>
    </div>
    <refs-panel type="raid_item" :id="item.id" :readonly="Boolean(item.archived_at)" />
    <history-panel type="raid_item" :id="item.id" />
    </template>`,
};

const TITLE_TEXT = {
  risk: [
    'Als Kette: Ursache → Ereignis → Folge.',
    'z. B. Zulieferer liefert Spezifikation verspätet → Client-Entwicklung verzögert sich → M-05 gefährdet',
  ],
  assumption: [
    'Was planen Sie fest ein, ohne dass es verbindlich zugesagt ist?',
    'z. B. Der ERP-Hersteller stellt bis Monatsende eine Test-API bereit',
  ],
  issue: [
    'Was ist jetzt ein Problem? Konkret, nicht „Probleme mit …“.',
    'z. B. ERP-Testumgebung ist nicht erreichbar',
  ],
  dependency: [
    'Was genau brauchen Sie (oder braucht jemand von Ihnen)?',
    'z. B. Netzwerkfreischaltung für die Testumgebung',
  ],
};
const SUB = {
  risk: 'Beschreiben Sie die Kette Ursache → Ereignis → Folge und bewerten Sie Wahrscheinlichkeit und Auswirkung.',
  assumption:
    'Was halten Sie für wahr, ohne es abgesichert zu haben? Und was passiert, wenn es falsch ist?',
  issue: 'Was ist jetzt ein Problem? Kein „könnte“, sondern „ist“.',
  dependency: 'Was brauchen Sie von jemand anderem (oder er von Ihnen), und bis wann?',
};

function raidGroups(type, editing) {
  const cfg = R.TYPES[type];
  const [titleHint, titlePh] = TITLE_TEXT[type];
  const f = [
    {
      name: 'title',
      label: 'Beschreibung',
      required: true,
      cls: 'col-12',
      placeholder: titlePh,
      hint: titleHint,
    },
  ];
  if (type === 'risk')
    f.push(
      {
        name: 'category',
        label: 'Kategorie',
        type: 'select',
        options: 'categoryOptions',
        cls: 'col-4',
        hint: 'Hilft beim Filtern und zeigt Häufungen, z. B. viele Risiken bei Zulieferern.',
      },
      {
        name: 'probability',
        label: 'Wahrscheinlichkeit (W)',
        type: 'select',
        options: 'scaleOptions',
        cls: 'col-4',
        rec: true,
        hint: '1: unter 20 % · 2: bis 50 % · 3: bis 80 % · 4: über 80 %',
      },
      {
        name: 'impact',
        label: 'Auswirkung (A)',
        type: 'select',
        options: 'scaleOptions',
        cls: 'col-4',
        rec: true,
        hint: '1: kaum spürbar · 2: einzelne Pakete · 3: Meilenstein · 4: Gesamttermin/Budget/Ziel',
      },
      {
        name: 'measure',
        label: 'Maßnahme (vorbeugend / Notfall)',
        type: 'textarea',
        rows: 3,
        cls: 'col-12',
        rec: true,
        placeholder:
          'z. B. Wöchentlich beim Lieferanten nachfragen; als Rückfallebene eine Mock-Schnittstelle bauen',
        hint: 'Vorbeugend senkt die Wahrscheinlichkeit, für den Notfall begrenzt die Auswirkung. Am besten beides.',
      },
    );
  if (type === 'assumption')
    f.push(
      {
        name: 'basis',
        label: 'Grundlage',
        cls: 'col-12',
        placeholder: 'z. B. Zusage im Kickoff',
        hint: 'Woher stammt die Annahme? z. B. „Aussage IT-Betrieb“.',
      },
      {
        name: 'consequence',
        label: 'Konsequenz, wenn falsch',
        type: 'textarea',
        rows: 2,
        cls: 'col-12',
        rec: true,
        placeholder: 'z. B. Meilenstein M-03 verschiebt sich',
        hint: 'Daran sehen Sie, wie dringend die Prüfung ist.',
      },
    );
  if (type === 'issue')
    f.push(
      {
        name: 'consequence',
        label: 'Auswirkung',
        type: 'textarea',
        rows: 2,
        cls: 'col-12',
        placeholder: 'z. B. Schnittstellentests stehen still',
        hint: 'Was steht still, welcher Termin oder welches Ergebnis ist betroffen?',
      },
      {
        name: 'measure',
        label: 'Maßnahme',
        type: 'textarea',
        rows: 3,
        cls: 'col-12',
        rec: true,
        placeholder: 'z. B. Eskalation an die Geschäftsführung des Herstellers',
        hint: 'Was wird getan, um das Problem zu lösen?',
      },
      {
        name: 'priority',
        label: 'Priorität',
        type: 'select',
        options: 'priorityOptions',
        cls: 'col-4',
      },
      {
        name: 'escalate',
        label: 'Eskalation',
        type: 'checkbox',
        checkLabel: 'Eskalation an den Auftraggeber nötig',
        cls: 'col-8',
        hint: 'Ankreuzen, wenn Sie es nicht im Rahmen Ihrer Toleranzen lösen können.',
      },
    );
  if (type === 'dependency')
    f.push(
      {
        name: 'direction',
        label: 'Von → An',
        cls: 'col-6',
        rec: true,
        placeholder: 'z. B. Netzwerkteam → Projekt',
        hint: 'Wer liefert, wer wartet? Auch mit IDs, z. B. „L-01 → AP-4“.',
      },
      {
        name: 'contact',
        label: 'Kontaktperson',
        cls: 'col-6',
        rec: true,
        placeholder: 'z. B. Petra Wendt',
        hint: 'Eine Person auf der anderen Seite, nicht nur die Abteilung.',
      },
      {
        name: 'promised_date',
        label: 'Zugesagt bis',
        type: 'date',
        cls: 'col-4',
        rec: true,
        hint: 'Die Zusage der anderen Seite. Liegt sie nach „Benötigt bis“, wird die Ampel gelb.',
      },
    );
  const dueHint =
    type === 'assumption'
      ? 'Bis wann wird die Annahme geprüft?'
      : type === 'dependency'
        ? 'Ihr Bedarfstermin.'
        : '';
  f.push(
    {
      name: 'responsible_id',
      label: 'Verantwortlich',
      type: 'select',
      options: 'personOptions',
      cls: 'col-4',
      rec: true,
      hint: 'Wer kümmert sich auf Ihrer Seite darum?',
    },
    { name: 'due_date', label: cfg.dueLabel, type: 'date', cls: 'col-4', rec: true, hint: dueHint },
    { name: 'status', label: 'Status', type: 'select', options: 'statusOptions', cls: 'col-4' },
    {
      name: 'notes',
      label: 'Notizen',
      type: 'textarea',
      rows: 3,
      cls: 'col-12',
      hint: 'Kennungen wie M-05 oder AP-2.1 werden als Verweise erkannt.',
    },
  );
  const groups = [{ title: cfg.label, fields: f }];
  if (editing)
    groups.push({
      title: 'Pflege',
      fields: [
        {
          name: 'last_reviewed',
          label: 'Zuletzt geprüft',
          type: 'date',
          cls: 'col-4',
          hint: 'Nach 14 Tagen ohne Prüfung erscheint eine Warnung.',
        },
        {
          name: 'result',
          label: 'Ergebnis / Abschluss',
          cls: 'col-8',
          placeholder: 'z. B. Spezifikation kam pünktlich, Mock nicht nötig',
          hint: 'Wird beim Schließen im Archiv angezeigt.',
        },
      ],
    });
  if (type === 'dependency')
    groups.push({
      title: 'Ampel',
      intro:
        'Die Ampel wird aus Bedarfstermin und Zusage berechnet. Sie können sie bewusst überschreiben, dann ist eine Begründung nötig.',
      fields: [
        {
          name: 'ampel_override',
          label: 'Ampel',
          type: 'select',
          options: 'ampelOptions',
          cls: 'col-4',
          hint: 'Nur überschreiben, wenn Sie mehr wissen als die Daten.',
        },
        {
          name: 'override_reason',
          label: 'Begründung der manuellen Ampel',
          cls: 'col-8',
          placeholder: 'z. B. Zusage mündlich erhalten, schriftlich folgt',
        },
      ],
    });
  return groups;
}

const typeOfVm = (vm) => vm.item?.type || typeOf(vm.$route);

export const RaidForm = registerForm({
  base: '/raid',
  crumb: 'RAID-Log',
  label: 'RAID-Eintrag',
  newTitle: (vm) => `Neu: ${R.TYPES[typeOfVm(vm)].label}`,
  form: (vm) => raidGroups(typeOfVm(vm), Boolean(vm.item)),
  help: 'raid',
  helpVariant: (vm) => typeOfVm(vm),
  gap: 'raid',
  register: R.register,
  fields: R.FORM_FIELDS,
  schema: R.schema,
  rec: (values, item) => flags(R.RECOMMENDED[item?.type || values.type] || {}),
  defaults: (vm) => {
    const t = typeOf(vm.$route);
    return { type: t, status: R.TYPES[t].statuses[0], last_reviewed: store.today() };
  },
  toValues: (item) => {
    const v = Object.fromEntries(
      R.FORM_FIELDS.map((k) => [k, item[k] == null ? '' : String(item[k])]),
    );
    return { ...v, type: item.type, escalate: item.escalate ? '1' : '' };
  },
  options: (vm) => ({
    personOptions: SH.options(store),
    statusOptions: toOptions(R.TYPES[typeOfVm(vm)].statuses),
    categoryOptions: [{ value: '', label: '– keine –' }, ...toOptions(R.CATEGORIES)],
    scaleOptions: [
      { value: '', label: '– nicht bewertet –' },
      ...R.SCALE.map((s) => ({ value: String(s.value), label: s.label })),
    ],
    priorityOptions: [{ value: '', label: '– keine –' }, ...toOptions(R.PRIORITIES)],
    ampelOptions: AMPEL_OPTIONS,
  }),
  validate: (data, item) => {
    if (item) data.type = item.type;
    return R.validate(data);
  },
  save: (data, item) => {
    if (item) {
      R.update(store, item.id, data, store.today());
      return item.id;
    }
    return R.create(store, data, store.today());
  },
  sub: (vm) => SUB[typeOfVm(vm)],
  sourceLabel: 'Der Eintrag',
  msg: { created: (d) => `${R.TYPES[d.type].label} angelegt.`, saved: 'Eintrag gespeichert.' },
});

export const routes = [
  { path: '/raid', component: RaidList, meta: { title: 'RAID-Log' } },
  { path: '/raid/neu', component: RaidForm, meta: { title: 'Neuer RAID-Eintrag' } },
  { path: '/raid/:id(\\d+)', component: RaidShow, meta: { title: 'RAID-Eintrag' } },
  {
    path: '/raid/:id(\\d+)/bearbeiten',
    component: RaidForm,
    meta: { title: 'RAID-Eintrag bearbeiten' },
  },
];
