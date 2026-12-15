// Anmeldung: wird statt der App gezeigt, solange niemand angemeldet ist.
import { backend } from '../context.mjs';

export const LoginPage = {
  data() {
    return { name: '', password: '', error: '', busy: false };
  },
  methods: {
    async submit() {
      this.error = '';
      this.busy = true;
      try {
        await backend.login(this.name.trim(), this.password);
        location.reload();
      } catch (err) {
        this.error = err.message;
        this.password = '';
        this.busy = false;
      }
    },
  },
  template: /*html*/ `
    <main class="login-page">
      <form class="card login-card" novalidate @submit.prevent="submit">
        <h1><ui-icon name="layers" /> Projektleitung</h1>
        <p class="muted">Bitte melden Sie sich an.</p>
        <div class="form-grid">
          <ui-field name="login_name" label="Benutzername" v-model="name" cls="col-12" />
          <ui-field name="login_password" label="Passwort" type="password" v-model="password" cls="col-12" />
        </div>
        <div v-if="error" class="callout callout-danger" role="alert">{{ error }}</div>
        <div class="form-actions"><button class="btn btn-primary" type="submit" :disabled="busy">Anmelden</button></div>
        <p class="small muted">Passwort vergessen? Wenden Sie sich an die Administration.</p>
      </form>
    </main>`,
};
