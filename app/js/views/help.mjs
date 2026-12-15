// Hilfe: Übersicht und Benutzerhandbuch (Markdown aus app/benutzerhandbuch.md)
import { store, readyPaths } from '../context.mjs';
import { buildNav } from '../nav.mjs';
import { renderMarkdown } from '../lib/markdown.mjs';
import { MODULE_PURPOSE, CONCEPTS } from '../help/overview.mjs';

readyPaths.add('/hilfe');

const Help = {
  computed: {
    nav() {
      void store.state.revision;
      return buildNav(this.$route.path, readyPaths).map((g) => ({
        ...g,
        items: g.items.filter((i) => i.href !== '/hilfe'),
      }));
    },
    concepts: () => CONCEPTS.filter((c) => c[0] !== 'Ampel'),
    purpose: () => MODULE_PURPOSE,
  },
  template: /*html*/ `
    <ui-page-head kicker="Überblick" title="Hilfe" sub="Hier finden Sie das Benutzerhandbuch, die wichtigsten Begriffe und eine Übersicht aller Bereiche." />
    <div class="card">
      <h2>Benutzerhandbuch</h2>
      <p>Einstieg in 10 Minuten, der Wochenablauf, Anleitungen für jeden Bereich, Datensicherung und häufige Fragen.</p>
      <p><router-link class="btn btn-primary" to="/hilfe/handbuch"><ui-icon name="book" />Benutzerhandbuch öffnen</router-link>
        <router-link class="btn" :to="{ path: '/hilfe/handbuch', query: { abschnitt: 'einstieg-in-10-minuten' } }">Einstieg in 10 Minuten</router-link>
        <router-link class="btn" :to="{ path: '/hilfe/handbuch', query: { abschnitt: 'haeufige-fragen' } }">Häufige Fragen</router-link></p>
    </div>
    <div class="card">
      <h2>Die wichtigsten Begriffe</h2>
      <dl class="kv">
        <dt>Ampel</dt><dd><ui-ampel value="gruen" /> im Plan · <ui-ampel value="gelb" /> Gefahr, Gegenmaßnahme läuft · <ui-ampel value="rot" /> Plan verfehlt, Entscheidung nötig. Status wird nie nur durch Farbe gezeigt, sondern immer mit Symbol und Text.</dd>
        <dt>IDs</dt><dd>Jedes Objekt hat eine feste ID (z. B. R-007, M-04). Sie wird nie wiederverwendet, damit Verweise in Protokollen und Mails eindeutig bleiben. Die Suche findet jede ID.</dd>
        <template v-for="c in concepts" :key="c[0]"><dt>{{ c[0] }}</dt><dd>{{ c[1] }}</dd></template>
      </dl>
      <p class="small muted">Weitere Fachbegriffe stehen im <router-link to="/glossar">Glossar</router-link> Ihres Projekts; dort können Sie eigene ergänzen.</p>
    </div>
    <div class="card">
      <h2>Alle Bereiche im Überblick</h2>
      <template v-for="g in nav" :key="g.title">
        <h3 class="card-sub">{{ g.title }}</h3>
        <ul class="plain-list"><li v-for="i in g.items" :key="i.href"><router-link :to="i.href">{{ i.label }}</router-link><span v-if="purpose[i.href]" class="muted"> – {{ purpose[i.href] }}</span></li></ul>
      </template>
    </div>
    <div class="card">
      <h2>Suche und Tastenkürzel</h2>
      <p>Oben steht das Suchfeld. Es durchsucht alle Bereiche und findet auch IDs wie <code>R-007</code> oder <code>AP-2.1</code> sowie Wörter mit Umlauten („pruefung“ findet „Prüfung“).</p>
      <dl class="kv"><dt><kbd>/</kbd></dt><dd>Suche öffnen</dd><dt><kbd>n</kbd></dt><dd>Menü „Neu“ öffnen</dd><dt><kbd>Esc</kbd></dt><dd>Menüs schließen</dd></dl>
    </div>
    <div class="card">
      <h2>Wo liegen meine Daten?</h2>
      <p>Alle Projekte liegen <strong>zentral auf dem Server</strong> Ihrer Organisation; jede angemeldete Person sieht und bearbeitet sie. Jede Änderung wird sofort gespeichert und im Änderungsverlauf mit Ihrem Namen vermerkt. Änderungen anderer Personen erscheinen nach spätestens etwa 15 Sekunden.</p>
      <p>Speichern zwei Personen fast gleichzeitig im selben Projekt, wird die spätere Änderung <strong>nicht</strong> gespeichert: Die Anwendung meldet das, lädt das Projekt neu, und Sie wiederholen Ihre Änderung. Es wird nichts zusammengeführt.</p>
      <p>Die Datensicherung des Servers übernimmt die Administration. Über <router-link to="/projekte">Projekte → Exportieren</router-link> erhalten Sie zusätzlich eine Projektdatei (<code>*.plprojekt.json</code>), etwa zur Übergabe oder Archivierung.</p>
    </div>
    <div class="card">
      <h2>Hinweis zu Zugangsdaten</h2>
      <p>Speichern Sie hier <strong>keine Passwörter</strong>. Tragen Sie nur ein, wo sie liegen (z. B. „Passwortmanager, Tresor Projekt X“) und wer Zugang vergibt. Die Anwendung warnt, wenn eine Eingabe nach einem Passwort aussieht.</p>
    </div>`,
};

const Manual = {
  data: () => ({ html: '', toc: [], error: '' }),
  async created() {
    try {
      const res = await fetch('benutzerhandbuch.md');
      if (!res.ok) throw new Error(String(res.status));
      Object.assign(this, renderMarkdown(await res.text()));
      await this.$nextTick();
      this.jump(this.$route.query.abschnitt);
    } catch {
      this.error = 'Das Benutzerhandbuch konnte nicht geladen werden.';
    }
  },
  watch: {
    '$route.query.abschnitt'(id) {
      this.jump(id);
    },
  },
  methods: {
    jump(id) {
      if (id) document.getElementById(String(id))?.scrollIntoView();
    },
    // Sprungmarken (#abschnitt) würden den Hash-Router umschalten: abfangen und scrollen
    onClick(e) {
      const a = e.target.closest('a[data-anchor]');
      if (!a) return;
      e.preventDefault();
      this.goto(a.getAttribute('href').slice(1));
    },
    goto(id) {
      this.$router.replace({ query: { abschnitt: id } });
      this.jump(id);
    },
    print: () => window.print(),
  },
  template: /*html*/ `
    <ui-page-head title="Benutzerhandbuch">
      <template #crumbs><router-link to="/hilfe">Hilfe</router-link> › Benutzerhandbuch</template>
      <button class="btn" type="button" @click="print"><ui-icon name="printer" />Drucken</button>
    </ui-page-head>
    <div v-if="error" class="callout callout-warn" role="alert"><ui-icon name="alert" /><span>{{ error }}</span></div>
    <div v-else class="manual">
      <nav v-if="toc.length" class="manual-toc card" aria-label="Inhaltsverzeichnis">
        <h2>Inhalt</h2>
        <ol class="plain-list"><li v-for="t in toc.filter((t) => t.level === 2)" :key="t.id"><a :href="'#' + t.id" @click.prevent="goto(t.id)">{{ t.text }}</a></li></ol>
      </nav>
      <article class="manual-body card" @click="onClick" v-html="html"></article>
    </div>`,
};

export const routes = [
  { path: '/hilfe', component: Help, meta: { title: 'Hilfe' } },
  { path: '/hilfe/handbuch', component: Manual, meta: { title: 'Benutzerhandbuch' } },
];
