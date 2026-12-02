// Startseite (vorläufig, bis das Cockpit fertig ist) und „Seite nicht gefunden“
import { store } from '../context.mjs';

export const Home = {
  computed: {
    project() {
      return store.get('projects', 1);
    },
  },
  template: /*html*/ `
    <ui-page-head kicker="Überblick" :title="project ? project.name : 'Startseite'" />
    <div class="card"><p>Willkommen im Projektleitungs-Cockpit.</p></div>`,
};

export const NotFound = {
  template: /*html*/ `
    <div class="error-page card">
      <h1>Seite nicht gefunden</h1>
      <p>Diese Seite gibt es nicht (mehr). Vielleicht wurde der Eintrag archiviert oder der Link ist veraltet.</p>
      <div class="error-actions"><router-link class="btn btn-primary" to="/">Zur Startseite</router-link></div>
    </div>`,
};
