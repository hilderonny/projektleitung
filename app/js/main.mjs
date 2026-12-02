// Einstieg: Store laden, Router aufbauen, App einhängen.
import { store, openInitialProject } from './context.mjs';
import { registerComponents, toast } from './ui/components.mjs';
import { AppShell } from './shell.mjs';
import { Home, NotFound } from './views/basic.mjs';
import { registerRegisterComponents } from './ui/register.mjs';
import { moduleRoutes } from './modules.mjs';

const routes = [
  { path: '/', component: Home, meta: { title: 'Startseite' } },
  ...moduleRoutes,
  {
    path: '/:pathMatch(.*)*',
    component: NotFound,
    meta: { project: false, title: 'Nicht gefunden' },
  },
];

async function start() {
  try {
    await store.init();
  } catch (err) {
    document.getElementById('app').innerHTML =
      '<div class="error-page card"><h1>Die Daten können nicht geöffnet werden</h1><p>Der Browser erlaubt keinen Zugriff auf den lokalen Speicher (IndexedDB). Im privaten Modus mancher Browser ist er gesperrt.</p></div>';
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
  if ('serviceWorker' in navigator && location.protocol !== 'file:') {
    navigator.serviceWorker.register('./sw.js').catch(() => {});
  }
}

start();
