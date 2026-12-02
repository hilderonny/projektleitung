// Einstellungen dieser Installation (nicht je Projekt): Bearbeitername, Speicherschutz
import { store } from '../context.mjs';
import { toast } from '../ui/components.mjs';

export const Settings = {
  data() {
    return { state: store.state, name: store.state.user.name, error: '', persisted: null };
  },
  async created() {
    if (navigator.storage?.persisted) this.persisted = await navigator.storage.persisted();
  },
  methods: {
    async save() {
      const name = this.name.trim();
      if (!name) {
        this.error = 'Bitte geben Sie Ihren Namen an.';
        return;
      }
      this.error = '';
      await store.setUserName(name);
      toast('Einstellungen gespeichert.');
    },
    async persist() {
      if (!navigator.storage?.persist) return;
      this.persisted = await navigator.storage.persist();
      toast(
        this.persisted
          ? 'Der Browser hält die Daten jetzt dauerhaft vor.'
          : 'Der Browser hat die dauerhafte Speicherung abgelehnt. Exportieren Sie Ihre Projekte regelmäßig.',
        this.persisted ? 'ok' : 'warn',
      );
    },
  },
  template: /*html*/ `
    <ui-page-head title="Einstellungen" sub="Diese Einstellungen gelten für diesen Browser auf diesem Rechner, nicht für ein einzelnes Projekt." />
    <ui-help title="Wozu dient der Bearbeitername?">
      <p><strong>Wozu?</strong> Ihr Name wird bei jeder Änderung im Änderungsverlauf vermerkt und erscheint auf Ausdrucken (z. B. Statusberichten) als erstellende Person. Wird ein Projekt exportiert und auf einem anderen Rechner weiterbearbeitet, bleibt so erkennbar, wer welche Änderung gemacht hat.</p>
      <p><strong>Wie mache ich es gut?</strong> Verwenden Sie Vor- und Nachnamen so, wie Sie in Berichten genannt werden möchten. Ändern Sie den Namen nur, wenn eine andere Person die Anwendung übernimmt; bereits gespeicherte Einträge behalten den Namen von damals.</p>
      <p><strong>Beispiel:</strong> gut „Erika Muster“, weniger gut „PL“ oder „ich“.</p>
      <p>Der Name ist eine Kennzeichnung, kein Login: Er schützt nicht vor Änderungen durch andere Personen am selben Rechner.</p>
    </ui-help>
    <form class="card" novalidate @submit.prevent="save">
      <h2>Bearbeiter</h2>
      <div class="form-grid">
        <ui-field name="user_name" label="Ihr Name" v-model="name" required placeholder="z. B. Erika Muster" hint="Erscheint im Änderungsverlauf und auf Ausdrucken." :error="error" />
      </div>
      <dl class="kv">
        <dt>Kennung dieser Installation</dt>
        <dd><code>{{ state.user.instanceId }}</code> <span class="small muted">(wird automatisch vergeben und unterscheidet gleichnamige Bearbeiter auf verschiedenen Rechnern)</span></dd>
      </dl>
      <div class="form-actions"><button class="btn btn-primary" type="submit">Speichern</button></div>
    </form>
    <div class="card">
      <h2>Datenspeicherung</h2>
      <p>Alle Projekte liegen nur in diesem Browser. Der Browser kann die Daten bei Speicherknappheit oder beim Löschen der Browserdaten entfernen. Sichern Sie Ihre Projekte deshalb regelmäßig unter „Projekte“ mit <strong>Exportieren</strong>.</p>
      <p v-if="persisted === true"><ui-badge tone="ok" icon="check-circle" label="dauerhaft gespeichert" /> Der Browser entfernt die Daten nicht von sich aus.</p>
      <p v-else-if="persisted === false"><ui-badge tone="warn" icon="alert" label="nicht dauerhaft" /> <button class="btn btn-sm" type="button" @click="persist">Dauerhafte Speicherung anfordern</button></p>
    </div>`,
};

export const routes = [
  { path: '/einstellungen', component: Settings, meta: { project: false, title: 'Einstellungen' } },
];
