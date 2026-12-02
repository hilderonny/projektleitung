// „Seite nicht gefunden“
export const NotFound = {
  template: /*html*/ `
    <div class="error-page card">
      <h1>Seite nicht gefunden</h1>
      <p>Diese Seite gibt es nicht (mehr). Vielleicht wurde der Eintrag archiviert oder der Link ist veraltet.</p>
      <div class="error-actions"><router-link class="btn btn-primary" to="/">Zur Startseite</router-link></div>
    </div>`,
};
