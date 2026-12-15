// Rahmen der Anwendung: Seitenleiste mit Navigation, Kopfzeile (Projektwechsel, Suche, „Neu“),
// Inhalt (router-view), Meldungen. Tastenkürzel: „/“ Suche, „n“ Neu-Menü, Esc schließt Menüs.
import { buildNav, quickCreate } from './nav.mjs';
import { store, readyPaths, switchProject, logout } from './context.mjs';

const THEMES = ['system', 'light', 'dark'];
const THEME_LABEL = { system: 'System', light: 'Hell', dark: 'Dunkel' };

function readTheme() {
  try {
    const t = localStorage.getItem('theme');
    return t === 'light' || t === 'dark' ? t : 'system';
  } catch {
    return 'system';
  }
}

export const AppShell = {
  data() {
    return { state: store.state, theme: readTheme(), q: '' };
  },
  computed: {
    path() {
      return this.$route.path;
    },
    nav() {
      return buildNav(this.path, readyPaths);
    },
    quick() {
      return quickCreate.filter((q) => readyPaths.has(q.href.split('?')[0].replace(/\/neu$/, '')));
    },
    project() {
      return this.state.project ? this.state.project.tables.projects.find((p) => p.id === 1) : null;
    },
    projectList() {
      return this.state.projects.filter((p) => !p.archived_at);
    },
    themeLabel() {
      return THEME_LABEL[this.theme];
    },
    printing() {
      return this.$route.meta.print === true;
    },
  },
  mounted() {
    this._click = (e) => {
      document.querySelectorAll('details.menu[open]').forEach((m) => {
        if (!m.contains(e.target)) m.removeAttribute('open');
      });
    };
    this._key = (e) => {
      const tag = (e.target.tagName || '').toLowerCase();
      if (['input', 'textarea', 'select'].includes(tag) || e.target.isContentEditable) return;
      if (e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.key === '/' && this.$refs.search) {
        e.preventDefault();
        this.$refs.search.focus();
      } else if (e.key === 'n' && this.$refs.quick) {
        e.preventDefault();
        this.$refs.quick.setAttribute('open', '');
        this.$refs.quick.querySelector('a')?.focus();
      } else if (e.key === 'Escape') {
        this.closeMenus();
      }
    };
    document.addEventListener('click', this._click);
    document.addEventListener('keydown', this._key);
  },
  unmounted() {
    document.removeEventListener('click', this._click);
    document.removeEventListener('keydown', this._key);
  },
  watch: {
    path() {
      this.closeMenus();
    },
  },
  methods: {
    logout,
    closeMenus() {
      document.querySelectorAll('details.menu[open]').forEach((m) => m.removeAttribute('open'));
    },
    toggleTheme() {
      this.theme = THEMES[(THEMES.indexOf(this.theme) + 1) % THEMES.length];
      try {
        if (this.theme === 'system') localStorage.removeItem('theme');
        else localStorage.setItem('theme', this.theme);
      } catch {
        // localStorage nicht verfügbar
      }
      if (this.theme === 'system') document.documentElement.removeAttribute('data-theme');
      else document.documentElement.setAttribute('data-theme', this.theme);
    },
    async switchTo(uid) {
      this.closeMenus();
      await switchProject(uid);
      this.$router.push('/');
    },
    search() {
      const q = this.q.trim();
      if (q) this.$router.push({ path: '/suche', query: { q } });
    },
  },
  template: /*html*/ `
    <router-view v-if="printing" />
    <template v-else>
    <a class="skip-link" href="#inhalt">Zum Inhalt springen</a>
    <div class="app">
      <aside class="sidebar">
        <router-link class="brand" to="/">
          <span class="brand-mark"><ui-icon name="layers" /></span>
          <span>Projektleitung</span>
        </router-link>
        <nav class="nav" aria-label="Hauptnavigation" v-if="project">
          <template v-for="group in nav" :key="group.title">
            <div class="nav-group-title">{{ group.title }}</div>
            <router-link v-for="item in group.items" :key="item.href" :to="item.href" :aria-current="item.active ? 'page' : null"><ui-icon :name="item.icon" /><span>{{ item.label }}</span></router-link>
          </template>
        </nav>
        <div class="sidebar-foot muted">
          <router-link class="sidebar-user" to="/konto" title="Konto und Passwort">
            <ui-icon name="users" /><span>Angemeldet: {{ state.user.name }}</span>
          </router-link>
          <button class="btn btn-quiet btn-sm" type="button" @click="logout"><ui-icon name="arrow-right" /><span>Abmelden</span></button>
          <button class="btn btn-quiet btn-sm" type="button" title="Darstellung wechseln" @click="toggleTheme">
            <ui-icon name="sun" /><span>Darstellung: {{ themeLabel }}</span>
          </button>
        </div>
      </aside>

      <div class="main">
        <header class="topbar">
          <details class="menu" v-if="project">
            <summary class="btn" aria-label="Projekt wechseln"><ui-icon name="folder" /><span>{{ project.name }}</span><ui-icon name="chevron-down" /></summary>
            <div class="menu-panel">
              <div class="menu-label">Projekt wechseln</div>
              <button v-for="p in projectList" :key="p.uid" type="button" :aria-current="p.uid === state.project.uid ? 'true' : null" @click="switchTo(p.uid)">{{ p.name }}<template v-if="p.uid === state.project.uid"> ✓</template></button>
              <div class="sep"></div>
              <router-link to="/projekte">Alle Projekte verwalten</router-link>
              <router-link to="/projekte/neu">Neues Projekt …</router-link>
            </div>
          </details>
          <div class="spacer"></div>
          <template v-if="project">
            <form class="topbar-search" role="search" @submit.prevent="search">
              <label class="visually-hidden" for="global-search">Suche im Projekt</label>
              <input id="global-search" ref="search" type="search" v-model="q" placeholder="Suchen … ( / )" maxlength="200" autocomplete="off">
              <button class="btn btn-quiet" type="submit" aria-label="Suchen"><ui-icon name="search" /></button>
            </form>
            <details class="menu" id="quick-create" ref="quick" v-if="quick.length">
              <summary class="btn btn-primary" aria-label="Neu anlegen (Taste n)"><ui-icon name="plus" /><span>Neu</span></summary>
              <div class="menu-panel">
                <router-link v-for="item in quick" :key="item.href" :to="item.href">{{ item.label }}</router-link>
              </div>
            </details>
          </template>
        </header>

        <main id="inhalt" class="content" tabindex="-1">
          <div v-if="state.saveError" class="callout callout-flex callout-danger" role="alert">
            <ui-icon name="x-octagon" />
            <div><strong>Speichern fehlgeschlagen:</strong> {{ state.saveError }}</div>
            <button class="btn btn-sm" type="button" @click="state.saveError = null">Ausblenden</button>
          </div>
          <div v-if="state.conflict" class="callout callout-flex callout-warn" role="alert">
            <ui-icon name="alert" />
            <div><strong>Änderung nicht gespeichert:</strong> {{ state.conflict }}</div>
            <button class="btn btn-sm" type="button" @click="state.conflict = null">Verstanden</button>
          </div>
          <router-view :key="$route.path" />
        </main>
      </div>
    </div>
    </template>
    <ui-overlays />`,
};
