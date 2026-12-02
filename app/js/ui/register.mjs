// Bausteine für Register-Module (Aufgaben, RAID, …): Verknüpfungen, Änderungsverlauf,
// Hinweise, Aktionen der Detailseite, Formularrahmen, Text mit ID-Verweisen, sortierbare Spalten.
import { store } from '../context.mjs';
import { forEntity, linkByCode, unlink, linkifyParts, describe } from '../logic/references.mjs';
import { entityHistory } from '../logic/auditview.mjs';
import { toast, confirmAction } from './components.mjs';
import { HELP } from '../help/texts.mjs';

// Verknüpft mit / Erwähnt in
export const RefsPanel = {
  props: { type: String, id: Number, readonly: Boolean },
  data() {
    return { code: '', error: '' };
  },
  computed: {
    refs() {
      void store.state.revision;
      return forEntity(store, this.type, this.id);
    },
  },
  methods: {
    add() {
      const res = linkByCode(store, this.type, this.id, this.code);
      if (!res.ok) {
        this.error = res.error;
        return;
      }
      this.error = '';
      this.code = '';
      toast(`Mit ${res.target.code} verknüpft.`);
    },
    remove(r) {
      unlink(store, r.linkId);
      toast(`Verknüpfung mit ${r.code} entfernt.`);
    },
  },
  template: /*html*/ `
    <div class="card" id="verknuepfungen">
      <h2>Verknüpfungen</h2>
      <div class="grid grid-2">
        <div>
          <h3 class="card-sub">Verknüpft mit</h3>
          <ul v-if="refs.linked.length" class="list-plain ref-list">
            <li v-for="r in refs.linked" :key="r.linkId">
              <router-link :to="r.url"><span class="code">{{ r.code }}</span> {{ r.title }}</router-link> <span class="small muted">{{ r.label }}<template v-if="r.archived">, archiviert</template></span>
              <button v-if="!readonly" class="btn btn-quiet btn-sm" type="button" @click="remove(r)"><ui-icon name="x" /><span class="visually-hidden">Verknüpfung mit {{ r.code }} entfernen</span></button>
            </li>
          </ul>
          <p v-else class="muted">Noch nichts verknüpft.</p>
        </div>
        <div>
          <h3 class="card-sub">Erwähnt in</h3>
          <ul v-if="refs.mentioned.length" class="list-plain ref-list">
            <li v-for="r in refs.mentioned" :key="r.type + r.id"><router-link :to="r.url"><span class="code">{{ r.code }}</span> {{ r.title }}</router-link> <span class="small muted">{{ r.label }}</span></li>
          </ul>
          <p v-else class="muted">Keine Verweise auf diese ID. Taucht die ID im Text anderer Objekte auf, erscheinen sie hier automatisch.</p>
        </div>
      </div>
      <form v-if="!readonly" class="inline-add simple" @submit.prevent="add">
        <ui-field name="code" label="Verknüpfen mit (ID)" v-model="code" cls="" hint="z. B. R-007, AP-2.1, M-04, E-021" :error="error" />
        <button class="btn" type="submit"><ui-icon name="link" />Verknüpfen</button>
      </form>
    </div>`,
};

// Wert im Verlauf (lang: aufklappbar, alt: durchgestrichen)
const HistoryValue = {
  props: { v: Object, old: Boolean },
  template: /*html*/ `
    <details v-if="v.long" class="history-long" :class="{ 'history-old': old }"><summary>{{ v.text.length > 80 ? v.text.slice(0, 77) + '…' : v.text }}</summary><div class="prewrap">{{ v.text }}</div></details>
    <del v-else-if="old" class="history-old">{{ v.text }}</del>
    <span v-else :class="{ muted: v.empty }">{{ v.text }}</span>`,
};

// Änderungsverlauf aus dem Prüfprotokoll; lädt erst beim Aufklappen
export const HistoryPanel = {
  components: { HistoryValue },
  props: { type: String, id: Number },
  data() {
    return { loaded: false, groups: [], truncated: false };
  },
  watch: {
    'store.state.revision'() {
      if (this.loaded) this.load();
    },
  },
  computed: {
    store: () => store,
  },
  methods: {
    async load() {
      const res = await entityHistory(store, this.type, this.id);
      this.groups = res.groups;
      this.truncated = res.truncated;
      this.loaded = true;
    },
    toggle(e) {
      if (e.target.open && !this.loaded) this.load();
    },
  },
  template: /*html*/ `
    <details class="card history-card" @toggle="toggle">
      <summary><ui-icon name="clock" /><h2>Änderungsverlauf</h2><span class="small muted">Wer hat wann was geändert?</span><ui-icon name="chevron-down" /></summary>
      <div class="history-body">
        <p v-if="!loaded" class="muted">Wird geladen …</p>
        <template v-else-if="groups.length">
          <ol class="history-list">
            <li v-for="(g, gi) in groups" :key="gi" class="history-group">
              <div class="history-meta">
                <time>{{ g.at }}</time>
                <span class="history-actor" :class="{ muted: g.unknown }">{{ g.actor }}</span>
                <span v-if="g.origin" class="small muted">{{ g.origin }}</span>
              </div>
              <div v-for="(it, ii) in g.items" :key="ii" class="history-item">
                <div class="history-title">{{ it.title }}</div>
                <dl v-if="it.fields.length" class="history-fields">
                  <template v-for="(f, fi) in it.fields" :key="fi">
                    <dt>{{ f.label }}</dt>
                    <dd><template v-if="f.old"><history-value :v="f.old" old /> <span class="history-arrow" aria-label="geändert zu">→</span> </template><history-value :v="f.value" /></dd>
                  </template>
                </dl>
              </div>
            </li>
          </ol>
          <p v-if="truncated" class="small muted">Angezeigt werden die letzten 300 Einträge.</p>
        </template>
        <p v-else class="muted">Noch keine Änderungen.</p>
      </div>
    </details>`,
};

// „Noch offen“: fehlende empfohlene Angaben auf der Detailseite
export const HintsCard = {
  props: { hints: Array, editTo: [String, Object] },
  template: /*html*/ `
    <div v-if="hints && hints.length" class="card">
      <h2>Noch offen</h2>
      <p class="muted small">Empfohlene Angaben, die noch fehlen. Speichern geht auch ohne sie.</p>
      <ui-hints :list="hints" />
      <p v-if="editTo"><router-link class="btn btn-sm" :to="editTo"><ui-icon name="edit" />Jetzt ergänzen</router-link></p>
    </div>`,
};

// Aktionen der Detailseite: Archivieren/Wiederherstellen/Bearbeiten (+ eigene im Slot)
export const DetailActions = {
  props: {
    archived: Boolean,
    editTo: [String, Object],
    archiveText: String,
    noArchive: Boolean,
  },
  emits: ['archive', 'restore'],
  methods: {
    async archive() {
      if (await confirmAction(this.archiveText, { label: 'Archivieren', danger: false }))
        this.$emit('archive');
    },
  },
  template: /*html*/ `
    <template v-if="archived">
      <button class="btn btn-sm" type="button" @click="$emit('restore')"><ui-icon name="undo" /><span>Wiederherstellen</span></button>
    </template>
    <template v-else>
      <slot />
      <button v-if="!noArchive" class="btn btn-quiet btn-sm" type="button" @click="archive"><ui-icon name="archive" /><span>Archivieren</span></button>
      <router-link v-if="editTo" class="btn btn-primary" :to="editTo"><ui-icon name="edit" />Bearbeiten</router-link>
    </template>`,
};

// Formularrahmen: Fehlerhinweis, Legende, Quelle („… dazu anlegen“), Speichern/Abbrechen
export const FormShell = {
  props: {
    errors: Object,
    cancelTo: [String, Object],
    source: Object, // Verweis aus references.describe
    sourceLabel: { type: String, default: 'Der Eintrag' },
    gapModule: String, // Modulschlüssel für „Lücken & Hinweise“
    noLegend: Boolean,
    saveLabel: { type: String, default: 'Speichern' },
  },
  emits: ['submit'],
  computed: {
    hasErrors() {
      return this.errors && Object.keys(this.errors).length > 0;
    },
  },
  template: /*html*/ `
    <div v-if="hasErrors" class="callout callout-warn" role="alert"><ui-icon name="alert" /> Bitte die markierten Felder prüfen. Ihre Eingaben bleiben erhalten.</div>
    <div v-if="source" class="callout" role="note"><ui-icon name="link" /> {{ sourceLabel }} wird mit <router-link :to="source.url"><strong>{{ source.code }}</strong> {{ source.title }}</router-link> verknüpft.</div>
    <p v-if="!noLegend" class="form-legend"><span class="req" aria-hidden="true">*</span> Pflichtfeld · „empfohlen“: darf leer bleiben, erscheint dann aber unter <router-link :to="gapModule ? '/luecken?modul=' + gapModule : '/luecken'">Lücken &amp; Hinweise</router-link> · alle anderen Felder sind optional.</p>
    <form novalidate @submit.prevent="$emit('submit')">
      <slot />
      <div class="form-actions">
        <button class="btn btn-primary" type="submit">{{ saveLabel }}</button>
        <router-link class="btn" :to="cancelTo">Abbrechen</router-link>
      </div>
    </form>`,
};

// Freitext mit erkannten IDs als Links (Zeilenumbrüche bleiben)
export const RefText = {
  props: { text: String, tag: { type: String, default: 'p' } },
  computed: {
    parts() {
      void store.state.revision;
      return linkifyParts(store, this.text);
    },
  },
  template: /*html*/ `<component :is="tag" class="prewrap"><template v-for="(p, i) in parts" :key="i"><router-link v-if="p.ref" :to="p.ref.url" :title="p.ref.label + ': ' + p.ref.title">{{ p.text }}</router-link><template v-else>{{ p.text }}</template></template></component>`,
};

// Sortierbare Spaltenüberschrift (Query-Parameter sort/dir)
export const SortTh = {
  props: { label: String, k: String, def: String },
  computed: {
    sort() {
      return this.$route.query.sort || this.def;
    },
    dir() {
      return this.$route.query.dir || 'asc';
    },
    active() {
      return this.sort === this.k;
    },
    to() {
      const dir = this.active && this.dir === 'asc' ? 'desc' : 'asc';
      return { query: { ...this.$route.query, sort: this.k, dir } };
    },
  },
  template: /*html*/ `<th :aria-sort="active ? (dir === 'desc' ? 'descending' : 'ascending') : null"><router-link :to="to" replace>{{ label }}<template v-if="active"> {{ dir === 'desc' ? '↓' : '↑' }}</template></router-link></th>`,
};

// Hilfetext je Modul aus help/texts.mjs (v-html: feste, eigene Texte)
export const ModuleHelp = {
  props: { topic: String, variant: { type: String, default: 'default' } },
  computed: {
    blocks() {
      const t = HELP[this.topic];
      return t ? t[this.variant] || t.default || [] : [];
    },
  },
  template: /*html*/ `<details v-for="(b, i) in blocks" :key="i" class="help"><summary><ui-icon name="info" />{{ b.title }}</summary><div class="help-body" v-html="b.html"></div></details>`,
};

// Formularkarten aus Felddefinitionen (forms.mjs). rec: Objekt/Set der empfohlenen Felder,
// options: { schlüssel: [{ value, label }] }, showIf 'feld=wert' blendet abhängig vom Formular aus.
export const FormCards = {
  props: {
    groups: Array,
    values: Object,
    errors: Object,
    rec: [Object, Set],
    options: Object,
    only: Array, // nur diese Gruppen (Index)
  },
  methods: {
    visible(showIf) {
      if (!showIf) return true;
      const [f, v] = showIf.split('=');
      return String(this.values[f] ?? '') === v;
    },
    isRec(name) {
      const r = this.rec;
      if (!r) return false;
      return r instanceof Set ? r.has(name) : Boolean(r[name]);
    },
    opts(key) {
      return (this.options && this.options[key]) || [];
    },
  },
  template: /*html*/ `
    <template v-for="(g, gi) in groups" :key="gi">
      <div v-if="(!only || only.includes(gi)) && visible(g.showIf)" class="card" :id="g.id">
        <h2 v-if="g.title">{{ g.title }}</h2>
        <p v-if="g.intro" class="muted small">{{ g.intro }}</p>
        <slot :name="'before-' + gi" />
        <div class="form-grid">
          <template v-for="f in g.fields" :key="f.name">
            <ui-field v-if="visible(f.showIf)" :name="f.name" :label="f.label" v-model="values[f.name]" :type="f.type || 'text'" :cls="f.cls ?? 'col-6'" :rows="f.rows || 4" :required="Boolean(f.required)" :recommended="Boolean(f.rec) && isRec(f.name)" :placeholder="f.placeholder" :hint="f.hint" :options="f.options ? opts(f.options) : undefined" :error="errors && errors[f.name]" :check-label="f.checkLabel" />
          </template>
        </div>
      </div>
    </template>`,
};

// Listenfilter im Query-String (bleiben beim Zurückblättern erhalten). keys: Filternamen.
export function queryFilters(keys) {
  return {
    data() {
      return { f: Object.fromEntries(keys.map((k) => [k, String(this.$route.query[k] ?? '')])) };
    },
    computed: {
      filtered() {
        return keys.some((k) => this.f[k]);
      },
    },
    watch: {
      f: {
        deep: true,
        handler(v) {
          const query = { ...this.$route.query, ...v };
          for (const k of Object.keys(query)) if (query[k] === '') delete query[k];
          this.$router.replace({ query });
        },
      },
    },
    methods: {
      resetFilters() {
        for (const k of keys) this.f[k] = '';
      },
    },
  };
}

// Quelle für „… dazu anlegen“ (?von=typ:id) -> Verweis oder null
export function sourceFromQuery(raw) {
  const m = /^([a-z_]+):(\d+)$/.exec(String(raw || ''));
  return m ? describe(store, m[1], Number(m[2])) : null;
}

export function registerRegisterComponents(app) {
  for (const [name, c] of Object.entries({
    RefsPanel,
    HistoryPanel,
    FormCards,
    HintsCard,
    DetailActions,
    FormShell,
    RefText,
    SortTh,
    ModuleHelp,
  }))
    app.component(name, c);
}
