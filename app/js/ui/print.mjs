// Druckansicht: eigene Seite ohne Navigation, Kopfzeile wiederholt sich auf jeder gedruckten
// Seite (<thead>) mit Projekt, Dokument und „Gedruckt am … von <Bearbeiter>“.
import { store } from '../context.mjs';
import { formatLocalDateTime } from '../lib/format.mjs';

export const PrintPage = {
  props: { title: String, backTo: [String, Object] },
  data: () => ({ printedAt: formatLocalDateTime(new Date()) }),
  computed: {
    projectName() {
      return store.get('projects', 1)?.name || '';
    },
    user() {
      return store.state.user.name;
    },
  },
  mounted() {
    document.body.classList.add('print-view');
  },
  unmounted() {
    document.body.classList.remove('print-view');
  },
  methods: {
    print() {
      this.printedAt = formatLocalDateTime(new Date());
      this.$nextTick(() => window.print());
    },
  },
  template: /*html*/ `
    <div class="print-bar no-print">
      <router-link class="btn" :to="backTo || '/'">← Zurück</router-link>
      <button class="btn btn-primary" type="button" @click="print"><ui-icon name="printer" /><span>Drucken</span></button>
      <span class="small muted">Tipp: Im Druckdialog „Kopf- und Fußzeilen“ des Browsers ausschalten (die Anwendung druckt ihre eigene Kopfzeile), bei Bedarf „Hintergrundgrafiken“ einschalten. Als PDF speichern geht über das Druckziel „Als PDF speichern“.</span>
    </div>
    <main class="print-page">
      <table class="print-frame">
        <thead><tr><td>
          <div class="print-header">
            <span>{{ projectName }}<template v-if="title"> · {{ title }}</template></span>
            <span>Gedruckt am {{ printedAt }} von {{ user || 'Unbekannt (kein Bearbeitername festgelegt)' }}</span>
          </div>
        </td></tr></thead>
        <tbody><tr><td><slot /></td></tr></tbody>
      </table>
    </main>`,
};
