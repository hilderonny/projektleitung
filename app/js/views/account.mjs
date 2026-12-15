// Konto: eigenes Passwort, Abmelden; für Administratoren die Benutzerverwaltung.
// Rollen: Administrator (verwaltet Benutzer) und Autor; beide bearbeiten alle Projekte.
import { store, backend, logout } from '../context.mjs';
import { toast, confirmAction } from '../ui/components.mjs';

const ROLE_LABEL = { admin: 'Administrator', author: 'Autor' };
const emptyUser = () => ({ id: '', name: '', display_name: '', role: 'author', password: '' });

export const Account = {
  data() {
    return {
      state: store.state,
      pw: { current: '', next: '', repeat: '' },
      pwError: '',
      users: [],
      edit: null, // Benutzer im Formular
      userError: '',
      roleOptions: Object.entries(ROLE_LABEL).map(([value, label]) => ({ value, label })),
    };
  },
  computed: {
    isAdmin() {
      return this.state.user.role === 'admin';
    },
  },
  async created() {
    if (this.isAdmin) await this.loadUsers();
  },
  methods: {
    roleLabel(r) {
      return ROLE_LABEL[r] || r;
    },
    logout,
    async changePassword() {
      this.pwError = '';
      if (this.pw.next !== this.pw.repeat) {
        this.pwError = 'Die beiden neuen Passwörter stimmen nicht überein.';
        return;
      }
      try {
        await backend.changePassword(this.pw.current, this.pw.next);
        this.pw = { current: '', next: '', repeat: '' };
        toast('Passwort geändert. Andere Anmeldungen wurden beendet.');
      } catch (err) {
        this.pwError = err.message;
      }
    },
    async loadUsers() {
      this.users = await backend.listUsers();
    },
    newUser() {
      this.userError = '';
      this.edit = emptyUser();
    },
    editUser(u) {
      this.userError = '';
      this.edit = { ...u, password: '' };
    },
    async saveUser() {
      this.userError = '';
      try {
        const saved = await backend.saveUser(this.edit);
        if (saved.id === this.state.user.id)
          Object.assign(this.state.user, { name: saved.display_name, role: saved.role });
        this.edit = null;
        await this.loadUsers();
        toast('Benutzer gespeichert.');
      } catch (err) {
        this.userError = err.message;
      }
    },
    async removeUser(u) {
      const ok = await confirmAction(
        `Benutzer „${u.display_name}“ (${u.name}) löschen? Einträge im Änderungsverlauf behalten den Namen.`,
        { label: 'Benutzer löschen' },
      );
      if (!ok) return;
      try {
        await backend.deleteUser(u.id);
        await this.loadUsers();
        toast('Benutzer gelöscht.');
      } catch (err) {
        toast(err.message, 'warn');
      }
    },
  },
  template: /*html*/ `
    <ui-page-head title="Konto" :sub="'Angemeldet als ' + state.user.name + ' (' + state.user.login + ', ' + roleLabel(state.user.role) + ')'">
      <button class="btn" type="button" @click="logout"><ui-icon name="arrow-right" /><span>Abmelden</span></button>
    </ui-page-head>
    <ui-help title="Wofür steht Ihr Name?">
      <p>Ihr Name wird bei jeder Änderung im Änderungsverlauf vermerkt und erscheint auf Ausdrucken (z. B. Statusberichten) als erstellende Person. Den Namen pflegt die Administration.</p>
      <p>Alle angemeldeten Personen sehen und bearbeiten alle Projekte. Speichern zwei Personen fast gleichzeitig im selben Projekt, wird die spätere Änderung abgelehnt und das Projekt neu geladen; wiederholen Sie die Änderung dann.</p>
    </ui-help>
    <form class="card" novalidate @submit.prevent="changePassword">
      <h2>Passwort ändern</h2>
      <div class="form-grid">
        <ui-field name="pw_current" label="Bisheriges Passwort" type="password" v-model="pw.current" required cls="col-4" />
        <ui-field name="pw_next" label="Neues Passwort" type="password" v-model="pw.next" required cls="col-4" hint="Mindestens 8 Zeichen." />
        <ui-field name="pw_repeat" label="Neues Passwort wiederholen" type="password" v-model="pw.repeat" required cls="col-4" />
      </div>
      <div v-if="pwError" class="callout callout-danger" role="alert">{{ pwError }}</div>
      <div class="form-actions"><button class="btn btn-primary" type="submit">Passwort ändern</button></div>
    </form>
    <div v-if="isAdmin" class="card">
      <h2>Benutzer</h2>
      <div class="table-wrap"><table class="table">
        <thead><tr><th>Benutzername</th><th>Name</th><th>Rolle</th><th></th></tr></thead>
        <tbody>
          <tr v-for="u in users" :key="u.id">
            <td><code>{{ u.name }}</code></td><td>{{ u.display_name }}</td><td>{{ roleLabel(u.role) }}</td>
            <td class="actions">
              <button class="btn btn-sm" type="button" @click="editUser(u)">Bearbeiten</button>
              <button class="btn btn-sm" type="button" @click="removeUser(u)" :disabled="u.id === state.user.id">Löschen</button>
            </td>
          </tr>
        </tbody>
      </table></div>
      <div class="form-actions" v-if="!edit"><button class="btn btn-primary" type="button" @click="newUser"><ui-icon name="plus" /><span>Benutzer anlegen</span></button></div>
      <form v-else novalidate @submit.prevent="saveUser">
        <h3>{{ edit.id ? 'Benutzer bearbeiten' : 'Neuer Benutzer' }}</h3>
        <div class="form-grid">
          <ui-field name="u_name" label="Benutzername" v-model="edit.name" required hint="Zum Anmelden; Buchstaben, Ziffern, Punkt, Bindestrich, Unterstrich." placeholder="z. B. emuster" />
          <ui-field name="u_display_name" label="Name" v-model="edit.display_name" required hint="Erscheint im Änderungsverlauf und auf Ausdrucken." placeholder="z. B. Erika Muster" />
          <ui-field name="u_role" label="Rolle" type="select" v-model="edit.role" :options="roleOptions" hint="Administratoren verwalten zusätzlich die Benutzer." />
          <ui-field name="u_password" :label="edit.id ? 'Neues Passwort (leer = unverändert)' : 'Passwort'" type="password" v-model="edit.password" :required="!edit.id" hint="Mindestens 8 Zeichen. Geben Sie es der Person auf sicherem Weg weiter." />
        </div>
        <div v-if="userError" class="callout callout-danger" role="alert">{{ userError }}</div>
        <div class="form-actions">
          <button class="btn btn-primary" type="submit">Speichern</button>
          <button class="btn" type="button" @click="edit = null">Abbrechen</button>
        </div>
      </form>
    </div>`,
};

export const routes = [
  { path: '/konto', component: Account, meta: { project: false, title: 'Konto' } },
];
