// Globale Suche (Parameter in der Adresse: q, typ, archiv)
import { store, readyPaths } from '../context.mjs';
import * as S from '../logic/search.mjs';

readyPaths.add('/suche');

const Marked = {
  props: { parts: Array },
  template: /*html*/ `<template v-for="(p, i) in parts" :key="i"><mark v-if="p.mark">{{ p.text }}</mark><template v-else>{{ p.text }}</template></template>`,
};

const Search = {
  components: { Marked },
  data() {
    return {
      q: this.$route.query.q || '',
      typ: this.$route.query.typ || '',
      archiv: this.$route.query.archiv === '1',
    };
  },
  computed: {
    query() {
      const r = this.$route.query;
      return { q: String(r.q || ''), typ: String(r.typ || ''), archiv: r.archiv === '1' };
    },
    result() {
      void store.state.revision;
      return S.search(store, this.query.q, { archived: this.query.archiv, type: this.query.typ });
    },
    types: () => S.typeOptions(),
  },
  watch: {
    '$route.query'(r) {
      this.q = r.q || '';
      this.typ = r.typ || '';
      this.archiv = r.archiv === '1';
    },
  },
  mounted() {
    if (!this.query.q) this.$refs.input?.focus();
  },
  methods: {
    submit() {
      const query = { q: this.q.trim() };
      if (this.typ) query.typ = this.typ;
      if (this.archiv) query.archiv = '1';
      this.$router.replace({ path: '/suche', query });
    },
  },
  template: /*html*/ `
    <ui-page-head kicker="Überblick" title="Suche" sub="Durchsucht alle Bereiche des Projekts: Aufgaben, Risiken, Entscheidungen, Protokolle, Tagebuch und mehr." />
    <div class="card">
      <form class="filters" role="search" @submit.prevent="submit">
        <div class="field"><label for="f-q">Suchbegriff oder ID</label><input id="f-q" ref="input" type="search" v-model="q" maxlength="200" placeholder="z. B. Schnittstelle oder R-007"></div>
        <div class="field"><label for="f-typ">Bereich</label>
          <select id="f-typ" v-model="typ"><option value="">alle</option><option v-for="t in types" :key="t.value" :value="t.value">{{ t.label }}</option></select></div>
        <div class="field"><label class="check-line"><input type="checkbox" v-model="archiv"> Archiv einbeziehen</label></div>
        <button class="btn btn-primary" type="submit"><ui-icon name="search" />Suchen</button>
      </form>
    </div>
    <ui-help title="So funktioniert die Suche">
      <p>Geben Sie ein oder mehrere Wörter ein. Gefunden wird alles, was <strong>alle</strong> Wörter enthält; Wortanfänge genügen („abnah“ findet „Abnahme“). Groß- und Kleinschreibung sowie Umlaute spielen keine Rolle („pruefung“ findet „Prüfung“). Wer eine ID wie <code>R-007</code> oder <code>AP-2.1</code> eingibt, bekommt das Objekt mit dieser ID zuerst. Archivierte Einträge werden nur mit „Archiv einbeziehen“ durchsucht.</p>
    </ui-help>
    <template v-if="result.empty">
      <ui-empty v-if="query.q" icon="search" title="Kein Suchbegriff erkannt"><p>Die Eingabe enthält keine Buchstaben oder Ziffern. Versuchen Sie es mit einem Wort oder einer ID.</p></ui-empty>
      <ui-empty v-else icon="search" title="Wonach suchen Sie?"><p>Tippen Sie oben einen Begriff oder eine ID ein. Tipp: Mit der Taste <kbd>/</kbd> springen Sie von jeder Seite ins Suchfeld.</p></ui-empty>
    </template>
    <ui-empty v-else-if="result.total === 0" icon="search" title="Nichts gefunden">
      <p>Zu „{{ query.q }}“ gibt es keinen Treffer<template v-if="!query.archiv"> bei den aktiven Einträgen</template>. Prüfen Sie die Schreibweise, nehmen Sie weniger Wörter oder suchen Sie mit Wortanfang.</p>
      <p v-if="!query.archiv"><router-link class="btn" :to="{ path: '/suche', query: { ...$route.query, archiv: '1' } }">Archiv einbeziehen</router-link></p>
    </ui-empty>
    <template v-else>
      <p class="muted" role="status">{{ result.total }} Treffer für „{{ query.q }}“<template v-if="result.truncated"> (Anzeige begrenzt, bitte genauer suchen)</template></p>
      <section v-if="result.exact" class="card search-exact" aria-labelledby="s-exact">
        <h2 id="s-exact">Genau diese ID</h2>
        <ul class="search-hits"><li><router-link class="search-title" :to="result.exact.url"><span class="code">{{ result.exact.code }}</span> {{ result.exact.title }}</router-link> <span class="muted small">{{ result.exact.label }}</span>
          <template v-if="result.exact.status"> <ui-status :value="result.exact.status" /></template><template v-if="result.exact.archived"> <ui-badge tone="muted" icon="archive" label="archiviert" /></template></li></ul>
      </section>
      <section v-for="g in result.groups" :key="g.type" class="card" :aria-labelledby="'s-' + g.type">
        <h2 :id="'s-' + g.type">{{ g.label }} <span class="muted small">({{ g.hits.length }})</span></h2>
        <ul class="search-hits">
          <li v-for="h in g.hits" :key="h.id">
            <router-link class="search-title" :to="h.url"><span v-if="h.code" class="code">{{ h.code }}</span> <marked :parts="h.titleParts" /></router-link>
            <template v-if="h.status"> <ui-status :value="h.status" /></template><template v-if="h.archived"> <ui-badge tone="muted" icon="archive" label="archiviert" /></template>
            <div v-if="h.snippetParts.length" class="search-snippet small"><marked :parts="h.snippetParts" /></div>
          </li>
        </ul>
      </section>
    </template>`,
};

export const routes = [{ path: '/suche', component: Search, meta: { title: 'Suche' } }];
