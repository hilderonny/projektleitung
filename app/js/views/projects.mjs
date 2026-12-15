// Projekte: Liste, Anlegen (mit Willkommensseite beim ersten Start), Export und Import.
import { store, switchProject, rememberProject, readyPaths } from '../context.mjs';
import { toast, confirmAction } from '../ui/components.mjs';
import { exportProject, exportFileName, parseImport, commitImport } from '../core/transfer.mjs';
import { downloadText } from '../lib/download.mjs';
import { initProject } from '../logic/projects.mjs';
import { createDemoProject } from '../logic/demo.mjs';

readyPaths.add('/projekte');

export async function downloadProject(uid) {
  if (store.uid !== uid) await store.openProject(uid);
  const data = await exportProject(store);
  const name = store.get('projects', 1)?.name;
  downloadText(exportFileName(name, new Date()), JSON.stringify(data), 'application/json');
  await store.patchMeta(uid, { last_export_at: store.now() });
}

// Demo-Projekt anlegen; ein vorhandenes Demo-Projekt wird nach Rückfrage ersetzt
async function startDemo(router) {
  const old = store.state.projects.find((p) => p.demo);
  if (old) {
    const ok = await confirmAction(
      `Es gibt bereits ein Demo-Projekt („${old.name}“). Ersetzen? Ihre Änderungen darin gehen verloren; andere Projekte bleiben unberührt.`,
      { label: 'Demo-Projekt ersetzen' },
    );
    if (!ok) return;
    await store.deleteProject(old.uid);
  }
  const uid = await createDemoProject(store);
  await switchProject(uid);
  toast('Demo-Projekt angelegt. Alle Termine sind relativ zu heute.');
  router.push('/');
}

const ImportFile = {
  emits: ['parsed'],
  data() {
    return { error: '', busy: false };
  },
  methods: {
    async check(e) {
      const file = this.$refs.file.files[0];
      this.error = '';
      if (!file) {
        this.error = 'Bitte wählen Sie eine Projektdatei aus.';
        return;
      }
      this.busy = true;
      try {
        const text = await file.text();
        this.$emit('parsed', parseImport(text));
      } catch (err) {
        this.error = err.importError ? err.message : 'Die Datei konnte nicht gelesen werden.';
      } finally {
        this.busy = false;
        e?.target?.reset?.();
      }
    },
  },
  template: /*html*/ `
    <form class="card" @submit.prevent="check">
      <div class="field">
        <label for="f-import-file">Projektdatei (*.plprojekt.json)</label>
        <input id="f-import-file" ref="file" type="file" accept=".json,application/json" required>
        <div class="hint">Die Datei wird zuerst nur geprüft. Was importiert wird, bestätigen Sie im nächsten Schritt.</div>
      </div>
      <div v-if="error" class="error-text" role="alert"><ui-icon name="alert" />{{ error }}</div>
      <div class="form-actions">
        <button class="btn btn-primary" type="submit" :disabled="busy"><ui-icon name="upload" />Datei prüfen</button>
        <slot />
      </div>
    </form>`,
};

// Vorschau und Bestätigung eines geprüften Imports
const ImportPreview = {
  props: { info: Object },
  emits: ['cancel'],
  computed: {
    existing() {
      return store.state.projects.find((p) => p.uid === this.info.uid) || null;
    },
    newer() {
      const a = this.existingChange;
      const b = this.info.last_change;
      if (!a || !b) return null;
      return a > b ? 'existing' : a < b ? 'import' : 'same';
    },
  },
  data() {
    return { existingChange: null };
  },
  async created() {
    if (this.existing) {
      const audit = await store.auditAll(this.info.uid);
      const at = audit.filter((a) => a.op !== 'event').at(-1)?.at;
      this.existingChange = at || this.existing.updated_at;
    }
  },
  methods: {
    async run(mode) {
      if (mode === 'ueberschreiben') {
        const ok = await confirmAction(
          `Vorhandenes Projekt „${this.existing.name}“ vollständig durch den Inhalt der Datei ersetzen? Exportieren Sie es vorher, wenn Sie den bisherigen Stand behalten möchten.`,
        );
        if (!ok) return;
      }
      try {
        const { uid } = await commitImport(store, this.info, mode);
        await switchProject(uid);
        toast('Projekt importiert.');
        this.$router.push('/');
      } catch (err) {
        toast(err.message, 'warn');
      }
    },
    async exportExisting() {
      await downloadProject(this.existing.uid);
    },
  },
  template: /*html*/ `
    <ui-page-head title="Projekt importieren" sub="Prüfen Sie den Inhalt der Datei und bestätigen Sie den Import. Bis dahin wurde nichts verändert." />
    <ui-help title="Was passiert beim Import?">
      <p>Die Datei enthält ein vollständiges Projekt mit allen Daten und dem Änderungsverlauf. Beim Import wird es als eigenes Projekt angelegt. Stammt die Datei aus einer älteren Programmversion, wird sie dabei automatisch auf den aktuellen Stand gebracht.</p>
      <p>Gibt es das Projekt hier bereits (gleiche Projektkennung), entscheiden Sie selbst: abbrechen, das vorhandene Projekt <strong>vollständig</strong> durch die Datei ersetzen oder die Datei als Kopie mit neuer Kennung importieren. Änderungen werden nicht zusammengeführt.</p>
    </ui-help>
    <div class="card">
      <h2>Inhalt der Datei</h2>
      <dl class="kv">
        <dt>Projekt</dt><dd><strong>{{ info.name }}</strong> <ui-badge v-if="info.meta.demo" tone="info" icon="info" label="Demo-Projekt" /> <ui-badge v-if="info.archived_at" tone="muted" icon="archive" label="archiviert" /></dd>
        <dt>Auftraggeber</dt><dd>{{ info.client || '–' }}</dd>
        <dt>Projektleitung</dt><dd>{{ info.manager || '–' }}</dd>
        <dt>Exportiert am</dt><dd>{{ $dateTime(info.exported_at) || 'unbekannt' }}</dd>
        <dt>Exportiert von</dt><dd>{{ info.exported_by || 'unbekannt' }}</dd>
        <dt>Zuletzt geändert</dt><dd>{{ $dateTime(info.last_change) || 'unbekannt' }}</dd>
      </dl>
    </div>
    <template v-if="existing">
      <div class="callout callout-flex callout-warn" role="alert">
        <ui-icon name="alert" />
        <div>
          <p><strong>Dieses Projekt gibt es hier bereits</strong> als „{{ existing.name }}“.</p>
          <p>Vorhandener Stand zuletzt geändert: {{ $dateTime(existingChange) || 'unbekannt' }} · Datei: {{ $dateTime(info.last_change) || 'unbekannt' }}</p>
          <p v-if="newer === 'existing'"><ui-badge tone="danger" icon="x-octagon" label="Achtung" /> <strong>Der vorhandene Stand ist neuer als die Datei.</strong> Beim Überschreiben gehen die neueren Änderungen verloren. <button class="btn btn-sm" type="button" @click="exportExisting"><ui-icon name="download" />Vorhandenes vorher exportieren</button></p>
          <p v-else-if="newer === 'import'">Die Datei ist neuer als der vorhandene Stand.</p>
          <p v-else-if="newer === 'same'">Beide Stände wurden zuletzt zur selben Zeit geändert.</p>
        </div>
      </div>
      <div class="card">
        <h2>Wie möchten Sie fortfahren?</h2>
        <div class="form-actions">
          <button class="btn" type="button" @click="$emit('cancel')">Abbrechen</button>
          <button class="btn btn-danger" type="button" @click="run('ueberschreiben')">Vorhandenes überschreiben</button>
          <button class="btn" type="button" @click="run('kopie')"><ui-icon name="plus" />Als Kopie importieren</button>
        </div>
        <p class="muted">„Als Kopie importieren“ legt ein zusätzliches Projekt „{{ info.name }} (Kopie)“ mit neuer Kennung an; das vorhandene bleibt unverändert.</p>
      </div>
    </template>
    <div v-else class="card">
      <div class="form-actions">
        <button class="btn btn-primary" type="button" @click="run('neu')"><ui-icon name="upload" />Importieren</button>
        <button class="btn" type="button" @click="$emit('cancel')">Abbrechen</button>
      </div>
    </div>`,
};

export const ProjectList = {
  components: { ImportFile, ImportPreview },
  data() {
    return { state: store.state, importing: false, parsed: null };
  },
  computed: {
    active() {
      return this.state.projects.filter((p) => !p.archived_at);
    },
    archived() {
      return this.state.projects.filter((p) => p.archived_at);
    },
  },
  methods: {
    demo() {
      return startDemo(this.$router);
    },
    async switchTo(uid) {
      await switchProject(uid);
      this.$router.push('/');
    },
    async exportP(uid) {
      const current = store.uid;
      await downloadProject(uid);
      if (current && current !== uid) await store.openProject(current);
      else if (!current) store.closeProject();
      toast('Projekt exportiert.');
    },
    async setArchived(p, archived) {
      if (archived) {
        const ok = await confirmAction(
          `Projekt „${p.name}“ archivieren? Es lässt sich jederzeit wiederherstellen.`,
          { label: 'Archivieren', danger: false },
        );
        if (!ok) return;
      }
      const current = store.uid;
      await store.openProject(p.uid);
      store.action(archived ? 'Projekt archivieren' : 'Projekt wiederherstellen', () =>
        store.archive('projects', 1, archived),
      );
      await store.flush();
      if (current && current !== p.uid) await store.openProject(current);
      else if (archived) {
        store.closeProject();
        rememberProject(null);
      }
      await store.loadRegistry();
    },
    async remove(p) {
      const ok = await confirmAction(
        `Projekt „${p.name}“ endgültig löschen? Alle Daten und der Verlauf gehen verloren. Exportieren Sie das Projekt vorher, wenn Sie es aufbewahren möchten.`,
        { label: 'Endgültig löschen' },
      );
      if (!ok) return;
      await store.deleteProject(p.uid);
      if (!store.uid) rememberProject(null);
      toast('Projekt gelöscht.');
    },
  },
  template: /*html*/ `
    <import-preview v-if="parsed" :info="parsed" @cancel="parsed = null; importing = false" />
    <template v-else>
    <ui-page-head title="Projekte" sub="Alle Daten gehören zu genau einem Projekt. Hier wechseln, archivieren, exportieren oder importieren Sie Projekte.">
      <button class="btn" type="button" @click="demo"><ui-icon name="bulb" />Demo-Projekt</button>
      <button class="btn" type="button" @click="importing = !importing"><ui-icon name="upload" />Importieren</button>
      <router-link class="btn btn-primary" to="/projekte/neu"><ui-icon name="plus" />Neues Projekt</router-link>
    </ui-page-head>
    <ui-help title="Was ist ein Projekt in dieser Anwendung?">
      <p>Alle Daten (Aufgaben, Risiken, Berichte …) gehören zu genau einem Projekt. Sie können mehrere Projekte nebeneinander führen und oben links zwischen ihnen wechseln. Archivierte Projekte bleiben erhalten und lassen sich wiederherstellen.</p>
      <p>Die Projekte liegen <strong>zentral auf dem Server</strong>; alle angemeldeten Personen sehen und bearbeiten sie. <strong>Exportieren</strong> speichert ein Projekt mit allen Daten und dem Verlauf als Datei (<code>*.plprojekt.json</code>), etwa zur Übergabe oder Archivierung. <strong>Importieren</strong> liest eine solche Datei ein, auch aus der früheren Browser-Version der Anwendung. Speichern zwei Personen gleichzeitig im selben Projekt, wird die spätere Änderung abgelehnt und muss wiederholt werden; nichts wird zusammengeführt.</p>
    </ui-help>
    <import-file v-if="importing" @parsed="parsed = $event"><button class="btn" type="button" @click="importing = false">Abbrechen</button></import-file>
    <div class="card">
      <h2>Aktiv</h2>
      <div v-if="active.length" class="table-wrap"><table class="table">
        <thead><tr><th>Projekt</th><th>Auftraggeber</th><th>Zeitraum</th><th>Letzter Export</th><th><span class="visually-hidden">Aktionen</span></th></tr></thead>
        <tbody>
          <tr v-for="p in active" :key="p.uid">
            <td><strong>{{ p.name }}</strong> <ui-badge v-if="state.project && p.uid === state.project.uid" tone="info" icon="check-circle" label="aktuell" /> <ui-badge v-if="p.demo" tone="info" icon="info" label="Demo" /></td>
            <td>{{ p.client }}</td>
            <td class="nowrap">{{ $date(p.start_date) }}<template v-if="p.end_date"> – {{ $date(p.end_date) }}</template></td>
            <td class="nowrap">{{ p.last_export_at ? $dateTime(p.last_export_at) : 'noch nie' }}</td>
            <td class="nowrap">
              <button v-if="!state.project || p.uid !== state.project.uid" class="btn btn-sm" type="button" @click="switchTo(p.uid)">Wechseln</button>
              <button class="btn btn-sm btn-quiet" type="button" @click="exportP(p.uid)"><ui-icon name="download" />Exportieren</button>
              <button class="btn btn-sm btn-quiet" type="button" @click="setArchived(p, true)"><ui-icon name="archive" />Archivieren</button>
            </td>
          </tr>
        </tbody>
      </table></div>
      <ui-empty v-else icon="folder" title="Kein aktives Projekt"><p><router-link to="/projekte/neu">Legen Sie ein Projekt an</router-link>, um zu beginnen.</p></ui-empty>
    </div>
    <div v-if="archived.length" class="card">
      <h2>Archiviert</h2>
      <div class="table-wrap"><table class="table"><tbody>
        <tr v-for="p in archived" :key="p.uid"><td>{{ p.name }}</td><td class="muted">archiviert am {{ $date(p.archived_at) }}</td>
          <td class="nowrap">
            <button class="btn btn-sm" type="button" @click="setArchived(p, false)"><ui-icon name="undo" />Wiederherstellen</button>
            <button class="btn btn-sm btn-quiet" type="button" @click="exportP(p.uid)"><ui-icon name="download" />Exportieren</button>
            <button class="btn btn-sm btn-quiet" type="button" @click="remove(p)"><ui-icon name="x-octagon" />Endgültig löschen</button>
          </td></tr>
      </tbody></table></div>
    </div>
    </template>`,
};

export const ProjectNew = {
  components: { ImportFile, ImportPreview },
  data() {
    return {
      state: store.state,
      step: this.$route.query.start || '',
      values: { name: '', client: '', manager: store.state.user.name || '' },
      errors: {},
      parsed: null,
    };
  },
  computed: {
    first() {
      return this.state.projects.length === 0;
    },
  },
  watch: {
    '$route.query.start'(v) {
      this.step = v || '';
    },
  },
  methods: {
    demo() {
      return startDemo(this.$router);
    },
    async create() {
      const name = this.values.name.trim();
      this.errors = name ? {} : { name: 'Bitte geben Sie einen Projektnamen an.' };
      if (!name) return;
      const uid = await store.createProject(
        {
          name,
          client: this.values.client.trim() || null,
          manager: this.values.manager.trim() || null,
        },
        { init: initProject },
      );
      await switchProject(uid);
      toast('Projekt angelegt.');
      this.$router.push(readyPaths.has('/projekt') ? '/projekt' : '/');
    },
  },
  template: /*html*/ `
    <template v-if="first && !step">
      <ui-page-head title="Willkommen! Wie möchten Sie beginnen?" sub="Legen Sie ein neues Projekt an oder übernehmen Sie ein bestehendes Projekt aus einer Projektdatei." />
      <div class="callout callout-flex" role="note"><ui-icon name="info" /><div>Die Projekte liegen <strong>zentral auf dem Server</strong> und sind für alle angemeldeten Personen sichtbar.</div></div>
      <div class="choice-grid">
        <router-link class="choice-card" :to="{ query: { start: 'neu' } }" @click="step = 'neu'">
          <span class="choice-icon"><ui-icon name="plus" /></span>
          <span class="choice-title">Neues Projekt anlegen</span>
          <span class="choice-text">Sie beginnen mit einem leeren Projekt. Der Name genügt, alles Weitere ergänzen Sie danach im Projektauftrag.</span>
        </router-link>
        <router-link class="choice-card" :to="{ query: { start: 'import' } }" @click="step = 'import'">
          <span class="choice-icon"><ui-icon name="upload" /></span>
          <span class="choice-title">Bestehendes Projekt importieren</span>
          <span class="choice-text">Sie haben eine Projektdatei (<code>*.plprojekt.json</code>) (z. B. aus der früheren Browser-Version der Anwendung). Alle Daten und der Verlauf werden übernommen.</span>
        </router-link>
        <button class="choice-card" type="button" @click="demo">
          <span class="choice-icon"><ui-icon name="bulb" /></span>
          <span class="choice-title">Erst einmal ausprobieren</span>
          <span class="choice-text">Ein ausgefülltes Beispielprojekt (Einführung einer Client-Server-Anwendung) zeigt, wie alle Bereiche zusammenspielen. Sie können es jederzeit löschen.</span>
        </button>
      </div>
    </template>
    <template v-else-if="step === 'import'">
      <import-preview v-if="parsed" :info="parsed" @cancel="parsed = null" />
      <template v-else>
        <ui-page-head title="Bestehendes Projekt importieren"><template #sub><p>Eine Projektdatei erzeugen Sie in der anderen Installation unter „Projekte“ mit <strong>Exportieren</strong>.</p></template></ui-page-head>
        <import-file @parsed="parsed = $event"><router-link class="btn" to="/projekte/neu" @click="step = ''">Zurück</router-link></import-file>
      </template>
    </template>
    <template v-else>
      <ui-page-head :title="first ? 'Neues Projekt anlegen' : 'Neues Projekt'" sub="Name genügt, alles Weitere ergänzen Sie im Projektauftrag." />
      <form class="card" novalidate @submit.prevent="create">
        <div class="form-grid">
          <ui-field name="name" label="Projektname" v-model="values.name" required cls="col-12" :error="errors.name" />
          <ui-field name="client" label="Auftraggeber" v-model="values.client" />
          <ui-field name="manager" label="Projektleitung" v-model="values.manager" />
        </div>
        <div class="form-actions">
          <button class="btn btn-primary" type="submit">Projekt anlegen</button>
          <router-link v-if="first" class="btn" to="/projekte/neu" @click="step = ''">Zurück</router-link>
          <router-link v-else class="btn" to="/projekte">Abbrechen</router-link>
        </div>
      </form>
    </template>`,
};

export const routes = [
  { path: '/projekte', component: ProjectList, meta: { project: false, title: 'Projekte' } },
  {
    path: '/projekte/neu',
    component: ProjectNew,
    meta: { project: false, title: 'Neues Projekt' },
  },
];
