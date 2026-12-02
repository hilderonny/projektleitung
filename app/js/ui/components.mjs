// Wiederverwendbare UI-Bausteine (global registriert in main.mjs). Status nie nur per Farbe:
// Badges zeigen immer Symbol + Text.
import { formatDate, formatDateTime, formatNumber } from '../lib/format.mjs';

const { reactive } = Vue;

export const STATUS_STYLE = {
  offen: ['muted', 'circle'],
  'in Arbeit': ['info', 'clock'],
  blockiert: ['danger', 'x-octagon'],
  'in Abnahme': ['warn', 'search'],
  erledigt: ['ok', 'check-circle'],
  abgebrochen: ['muted', 'minus'],
  abgenommen: ['ok', 'check-circle'],
  'in Klärung': ['warn', 'clock'],
  erfüllt: ['ok', 'check-circle'],
  abgelehnt: ['muted', 'minus'],
  beobachtet: ['info', 'search'],
  eingetreten: ['danger', 'alert'],
  geschlossen: ['ok', 'check-circle'],
  ungeprüft: ['muted', 'circle'],
  bestätigt: ['ok', 'check-circle'],
  widerlegt: ['danger', 'x-octagon'],
  angefragt: ['info', 'clock'],
  zugesagt: ['info', 'check-circle'],
  vorgeschlagen: ['info', 'clock'],
  beschlossen: ['ok', 'check-circle'],
  verworfen: ['muted', 'x-octagon'],
  überholt: ['muted', 'minus'],
  beantragt: ['info', 'circle'],
  bewertet: ['info', 'search'],
  genehmigt: ['ok', 'check-circle'],
  zurückgestellt: ['warn', 'clock'],
  umgesetzt: ['ok', 'check-circle'],
  bestellt: ['muted', 'circle'],
  geliefert: ['ok', 'check-circle'],
  'in Prüfung': ['warn', 'search'],
  verspätet: ['danger', 'alert'],
  Mangel: ['danger', 'x-octagon'],
  'in Nachbesserung': ['warn', 'clock'],
  behoben: ['ok', 'check-circle'],
  beantwortet: ['ok', 'check-circle'],
  Entwurf: ['muted', 'edit'],
  abgestimmt: ['info', 'check-circle'],
  eingefroren: ['ok', 'shield'],
  getestet: ['ok', 'check-circle'],
  versendet: ['info', 'check-circle'],
  'mit Mängeln': ['warn', 'alert'],
  'nicht abgenommen': ['danger', 'x-octagon'],
  teilweise: ['warn', 'alert'],
  'nicht erfüllt': ['danger', 'x-octagon'],
};
export const statusStyle = (v) => STATUS_STYLE[v] || ['muted', 'circle'];

// ---------- Meldungen und Bestätigungen (global) ----------
export const ui = reactive({ toasts: [], confirm: null });
let toastId = 0;
export function toast(message, type = 'ok') {
  const id = ++toastId;
  ui.toasts.push({ id, message, type });
  if (ui.toasts.length > 3) ui.toasts.splice(0, ui.toasts.length - 3);
  setTimeout(() => {
    const i = ui.toasts.findIndex((t) => t.id === id);
    if (i >= 0) ui.toasts.splice(i, 1);
  }, 5000);
}
// Liefert Promise<boolean>
export function confirmAction(text, { label = 'Ja, ausführen', danger = true } = {}) {
  return new Promise((resolve) => {
    ui.confirm = { text, label, danger, resolve };
  });
}

// ---------- Bausteine ----------
export const UiIcon = {
  props: { name: String },
  template: /*html*/ `<svg class="icon" aria-hidden="true" focusable="false"><use :href="'icons.svg#' + name"></use></svg>`,
};

export const UiBadge = {
  props: {
    tone: { type: String, default: 'muted' },
    icon: { type: String, default: 'circle' },
    label: [String, Number],
  },
  template: /*html*/ `<span class="badge" :class="'badge-' + tone"><ui-icon :name="icon" /><span>{{ label }}</span></span>`,
};

export const UiStatus = {
  props: { value: String },
  computed: {
    st() {
      return statusStyle(this.value);
    },
  },
  template: /*html*/ `<ui-badge :tone="st[0]" :icon="st[1]" :label="value" />`,
};

export const UiAmpel = {
  props: { value: String, manual: Boolean },
  template: /*html*/ `
    <ui-badge v-if="value === 'gruen'" tone="ok" icon="check-circle" label="Im Plan" />
    <ui-badge v-else-if="value === 'gelb'" tone="warn" icon="alert" label="Gefahr" />
    <ui-badge v-else-if="value === 'rot'" tone="danger" icon="x-octagon" label="Plan verfehlt" />
    <ui-badge v-else tone="muted" icon="minus" label="nicht bewertet" />
    <span v-if="manual" class="small muted"> (manuell)</span>`,
};

export const UiOverdue = {
  props: { flag: Boolean },
  template: /*html*/ `<ui-badge v-if="flag" tone="danger" icon="alert" label="überfällig" />`,
};

export const UiLevel = {
  props: { value: String },
  template: /*html*/ `<span>{{ { H: 'hoch', M: 'mittel', N: 'niedrig' }[value] || '–' }}</span>`,
};

export const UiAttitude = {
  props: { value: String },
  template: /*html*/ `
    <ui-badge v-if="value === '+'" tone="ok" icon="plus" label="unterstützend" />
    <ui-badge v-else-if="value === '-'" tone="warn" icon="alert" label="skeptisch" />
    <ui-badge v-else tone="muted" icon="minus" label="neutral" />`,
};

// Kontaktzustand aus status.contactState
export const UiContact = {
  props: { c: Object },
  template: /*html*/ `
    <ui-badge v-if="c.state === 'ueberfaellig'" tone="danger" icon="alert" label="Kontakt überfällig" />
    <ui-badge v-else-if="c.state === 'bald'" tone="info" icon="clock" label="Kontakt bald" />
    <ui-badge v-else-if="c.state === 'ok'" tone="ok" icon="check-circle" label="Kontakt ok" />
    <ui-badge v-else tone="muted" icon="minus" label="kein Kontakt erfasst" />`,
};

// Statuswechsel direkt in Listen und Detailseiten
export const UiStatusSelect = {
  props: { value: String, options: Array, label: { type: String, default: 'Status ändern' } },
  emits: ['change'],
  computed: {
    st() {
      return statusStyle(this.value);
    },
  },
  template: /*html*/ `
    <span class="status-select" :class="'tone-' + st[0]"><ui-icon :name="st[1]" />
      <select :aria-label="label" :value="value" @change="$emit('change', $event.target.value)">
        <option v-for="o in options" :key="o" :value="o">{{ o }}</option>
      </select>
    </span>`,
};

// Formularfeld. type: text | date | number | textarea | select | email | tel | url
// required: Pflicht (Sternchen) · recommended: empfohlen (Speichern geht, fehlt es, meldet das
// Modul einen Hinweis) · placeholder: kurzes Beispiel · hint: bleibende Regel unter dem Feld.
export const UiField = {
  props: {
    name: String,
    label: String,
    modelValue: [String, Number, Boolean, null],
    type: { type: String, default: 'text' },
    required: Boolean,
    recommended: Boolean,
    hint: String,
    placeholder: String,
    options: Array, // [{ value, label }] oder Strings
    cls: { type: String, default: 'col-6' },
    rows: { type: Number, default: 4 },
    error: String,
    checkLabel: String, // nur type="checkbox": Text neben dem Kästchen
  },
  emits: ['update:modelValue'],
  computed: {
    id() {
      return 'f-' + this.name;
    },
    opts() {
      return (this.options || []).map((o) =>
        typeof o === 'object' && o !== null ? o : { value: o, label: o },
      );
    },
    val() {
      return this.modelValue ?? '';
    },
  },
  methods: {
    emit(e) {
      this.$emit('update:modelValue', e.target.value);
    },
  },
  template: /*html*/ `
    <div class="field" :class="[cls, { 'has-error': error }]" :data-recommended="recommended ? '' : null">
      <label :for="id">{{ label }}<template v-if="required"> <span class="req" aria-hidden="true">*</span><span class="visually-hidden">(Pflichtfeld)</span></template><template v-else-if="recommended"> <span class="rec">(empfohlen)</span></template></label>
      <textarea v-if="type === 'textarea'" :id="id" :name="name" :rows="rows" :placeholder="placeholder" :value="val" @input="emit" :aria-invalid="error ? 'true' : null" :aria-describedby="error ? 'e-' + name : null"></textarea>
      <label v-else-if="type === 'checkbox'" class="check-line"><input :id="id" type="checkbox" :name="name" :checked="val === '1' || val === 1 || val === true" @change="$emit('update:modelValue', $event.target.checked ? '1' : '')"> {{ checkLabel }}</label>
      <select v-else-if="type === 'select'" :id="id" :name="name" :value="val" @change="emit">
        <option v-for="o in opts" :key="String(o.value)" :value="o.value ?? ''">{{ o.label }}</option>
      </select>
      <input v-else :id="id" :type="type" :name="name" :value="val" @input="emit" :placeholder="type !== 'date' ? placeholder : null" :step="type === 'number' ? 'any' : null" :aria-invalid="error ? 'true' : null" :aria-describedby="error ? 'e-' + name : null">
      <div v-if="hint" class="hint">{{ hint }}</div>
      <div v-if="error" class="error-text" :id="'e-' + name" role="alert"><ui-icon name="alert" />{{ error }}</div>
    </div>`,
};

export const UiCheck = {
  props: { modelValue: Boolean, label: String },
  emits: ['update:modelValue'],
  template: /*html*/ `<label class="check-line"><input type="checkbox" :checked="modelValue" @change="$emit('update:modelValue', $event.target.checked)"> {{ label }}</label>`,
};

// Einklappbarer Hilfetext
export const UiHelp = {
  props: { title: String },
  template: /*html*/ `<details class="help"><summary><ui-icon name="info" />{{ title }}</summary><div class="help-body"><slot /></div></details>`,
};

export const UiEmpty = {
  props: { icon: { type: String, default: 'info' }, title: String },
  template: /*html*/ `<div class="empty"><ui-icon :name="icon" /><h3>{{ title }}</h3><slot /></div>`,
};

export const UiHints = {
  props: { list: Array },
  template: /*html*/ `<ul v-if="list && list.length" class="hint-list"><li v-for="(h, i) in list" :key="i"><ui-icon name="alert" /><span>{{ h }}</span></li></ul>`,
};

// Tabs: items = [{ to, label, key }]
export const UiTabs = {
  props: { items: Array, active: String },
  template: /*html*/ `<nav class="tabs" aria-label="Ansicht"><router-link v-for="t in items" :key="t.key" :to="t.to" :aria-current="t.key === active ? 'page' : null">{{ t.label }}</router-link></nav>`,
};

export const UiProgress = {
  props: { value: Number },
  template: /*html*/ `<progress max="100" :value="value || 0" aria-label="Fortschritt"></progress><span class="progress-text">{{ value || 0 }} %</span>`,
};

// Seitenkopf mit Brotkrumen, Titel, Unterzeile und Aktionen
export const UiPageHead = {
  props: { title: String, kicker: String, sub: String, code: String },
  template: /*html*/ `
    <div class="page-head">
      <div>
        <div v-if="$slots.crumbs" class="breadcrumb"><slot name="crumbs" /></div>
        <div v-else-if="kicker" class="breadcrumb">{{ kicker }}</div>
        <h1><span v-if="code" class="code">{{ code }}</span> {{ title }} <slot name="title" /></h1>
        <p v-if="sub">{{ sub }}</p>
        <slot name="sub" />
      </div>
      <div v-if="$slots.default" class="actions"><slot /></div>
    </div>`,
};

// Globale Hilfsfunktionen in Templates
export const formatting = {
  $date: (v) => formatDate(v),
  $dateTime: (v) => formatLocalIso(v),
  $num: (v, d) => formatNumber(v, d),
  $euro: (v) => (v === null || v === undefined || v === '' ? '' : `${formatNumber(v, 2)} €`),
  // Text in nicht leere Zeilen zerlegen (Listen aus Textfeldern)
  $lines: (v) =>
    String(v ?? '')
      .split('\n')
      .map((l) => l.trim())
      .filter(Boolean),
};

// ISO-Zeitpunkt (UTC) in Ortszeit TT.MM.JJJJ HH:MM
export function formatLocalIso(iso) {
  if (!iso) return '';
  if (!/T/.test(iso)) return formatDateTime(iso);
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return String(iso);
  const p = (n) => String(n).padStart(2, '0');
  return `${p(d.getDate())}.${p(d.getMonth() + 1)}.${d.getFullYear()} ${p(d.getHours())}:${p(d.getMinutes())}`;
}

// Dialog für Bestätigungen und Meldungen (einmal in der Shell)
export const UiOverlays = {
  setup() {
    return { ui };
  },
  watch: {
    'ui.confirm'(c) {
      this.$nextTick(() => {
        const d = this.$refs.dlg;
        if (c && d && !d.open) d.showModal();
      });
    },
  },
  methods: {
    answer(v) {
      const c = ui.confirm;
      ui.confirm = null;
      this.$refs.dlg?.close();
      c?.resolve(v);
    },
  },
  template: /*html*/ `
    <dialog ref="dlg" aria-labelledby="confirm-title" @cancel.prevent="answer(false)">
      <form method="dialog" v-if="ui.confirm" @submit.prevent="answer(true)">
        <h2 id="confirm-title">Bitte bestätigen</h2>
        <p>{{ ui.confirm.text }}</p>
        <div class="form-actions">
          <button class="btn" :class="ui.confirm.danger ? 'btn-danger' : 'btn-primary'" type="submit">{{ ui.confirm.label }}</button>
          <button class="btn" type="button" @click="answer(false)">Abbrechen</button>
        </div>
      </form>
    </dialog>
    <div class="toasts" role="status" aria-live="polite">
      <div v-for="t in ui.toasts" :key="t.id" class="toast" :class="{ 'toast-warn': t.type === 'warn' }"><ui-icon :name="t.type === 'warn' ? 'alert' : 'check-circle'" /><span>{{ t.message }}</span></div>
    </div>`,
};

export function registerComponents(app) {
  const all = {
    UiIcon,
    UiBadge,
    UiStatus,
    UiAmpel,
    UiOverdue,
    UiLevel,
    UiAttitude,
    UiContact,
    UiStatusSelect,
    UiField,
    UiCheck,
    UiHelp,
    UiEmpty,
    UiHints,
    UiTabs,
    UiProgress,
    UiPageHead,
    UiOverlays,
  };
  for (const [name, c] of Object.entries(all)) app.component(name, c);
  Object.assign(app.config.globalProperties, formatting);
}
