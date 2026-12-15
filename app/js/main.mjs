// Einstieg: angemeldeten Benutzer und Projekte laden (sonst Anmeldung), Router aufbauen,
// App einhängen, Abgleich mit dem Server starten.
import { store, openInitialProject, startSync } from './context.mjs';
import { LoginPage } from './views/login.mjs';
import { registerComponents, toast } from './ui/components.mjs';
import { AppShell } from './shell.mjs';
import { NotFound } from './views/basic.mjs';
import { registerRegisterComponents } from './ui/register.mjs';
import { moduleRoutes } from './modules.mjs';

const routes = [
  ...moduleRoutes,
  {
    path: '/:pathMatch(.*)*',
    component: NotFound,
    meta: { project: false, title: 'Nicht gefunden' },
  },
];

function mountLogin() {
  const app = Vue.createApp(LoginPage);
  registerComponents(app);
  app.mount('#app');
}

async function start() {
  try {
    await store.init();
  } catch (err) {
    if (err.status === 401) return mountLogin();
    document.getElementById('app').innerHTML =
      '<div class="error-page card"><h1>Der Server ist nicht erreichbar</h1><p>Bitte prüfen Sie die Verbindung und laden Sie die Seite neu. Besteht das Problem weiter, wenden Sie sich an die Administration.</p></div>';
    console.error(err);
    return;
  }
  await openInitialProject();

  const router = VueRouter.createRouter({
    history: VueRouter.createWebHashHistory(),
    routes,
    scrollBehavior: () => ({ top: 0 }),
  });
  router.beforeEach((to) => {
    if (to.meta.project !== false && !store.project) {
      return store.state.projects.length ? '/projekte' : '/projekte/neu';
    }
    return true;
  });
  router.afterEach((to) => {
    const t = typeof to.meta.title === 'function' ? to.meta.title(to) : to.meta.title;
    document.title = t ? `${t} · Projektleitung` : 'Projektleitung';
  });

  const app = Vue.createApp(AppShell);
  registerComponents(app);
  registerRegisterComponents(app);
  app.component('NotFound', NotFound);
  app.config.errorHandler = (err) => {
    console.error(err);
    toast(err?.message || 'Unerwarteter Fehler', 'warn');
  };
  app.use(router);
  app.mount('#app');
  window.addEventListener('unhandledrejection', (e) => {
    console.error(e.reason);
    toast(e.reason?.message || 'Unerwarteter Fehler', 'warn');
  });
  startSync();
}

start();
