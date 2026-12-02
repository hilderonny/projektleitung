// Glossar: alphabetische Liste, Detail, Formular
import { store, readyPaths } from '../context.mjs';
import { toast } from '../ui/components.mjs';
import { queryFilters } from '../ui/register.mjs';
import { registerForm } from '../ui/registerform.mjs';
import { flags } from '../lib/options.mjs';
import * as G from '../logic/glossary.mjs';

readyPaths.add('/glossar');

const hintCount = (n) => `${n} ${n === 1 ? 'Hinweis' : 'Hinweise'}`;

export const GlossaryList = {
  mixins: [queryFilters(['q', 'buchstabe', 'archiv'])],
  computed: {
    rows() {
      return G.listItems(store, {
        q: this.f.q,
        letter: this.f.buchstabe,
        archived: this.f.archiv === '1',
      });
    },
    groups() {
      return G.groupByLetter(this.rows);
    },
    letters() {
      return G.letters(store);
    },
    total() {
      return store.active('glossary').length;
    },
  },
  methods: { hintCount },
  template: /*html*/ `
    <ui-page-head kicker="Verlauf" title="Glossar" sub="Fachbegriffe und Abkürzungen, damit alle Beteiligten (und die Vertretung) dasselbe meinen.">
      <router-link class="btn btn-primary" to="/glossar/neu"><ui-icon name="plus" />Neuer Begriff</router-link>
    </ui-page-head>
    <module-help topic="glossar" />
    <div class="card">
      <div class="filters">
        <div class="field"><label for="f-q">Suche in Begriff und Bedeutung</label><input id="f-q" type="search" v-model="f.q" placeholder="z. B. Staging"></div>
        <div class="field"><label for="f-archiv">Anzeige</label>
          <select id="f-archiv" v-model="f.archiv"><option value="">aktive</option><option value="1">Archiv</option></select></div>
        <button v-if="filtered" class="btn btn-quiet" type="button" @click="resetFilters">Zurücksetzen</button>
      </div>
      <nav v-if="letters.length > 1" class="letter-nav" aria-label="Nach Anfangsbuchstaben filtern">
        <a href="#" :aria-current="!f.buchstabe ? 'true' : null" @click.prevent="f.buchstabe = ''">Alle</a>
        <a v-for="l in letters" :key="l" href="#" :aria-current="f.buchstabe === l ? 'true' : null" @click.prevent="f.buchstabe = l">{{ l }}</a>
      </nav>
      <template v-if="rows.length">
        <section v-for="(g, i) in groups" :key="g.key" class="section-gap" :aria-labelledby="'l-' + i">
          <h2 :id="'l-' + i">{{ g.key }}</h2>
          <dl class="glossary-list">
            <template v-for="t in g.items" :key="t.id">
              <dt><router-link :to="'/glossar/' + t.id">{{ t.term }}</router-link> <span class="code">{{ t.code }}</span><span v-if="t.hints.length" class="small muted" :title="t.hints.join(' ')"> <ui-icon name="alert" />{{ hintCount(t.hints.length) }}</span></dt>
              <dd>{{ t.definition || '–' }}<div v-if="t.remark" class="small muted">{{ t.remark }}</div></dd>
            </template>
          </dl>
        </section>
      </template>
      <p v-else-if="f.archiv" class="muted">Keine archivierten Begriffe.</p>
      <ui-empty v-else-if="total === 0" icon="glossary" title="Noch keine Begriffe">
        <p>Tragen Sie Abkürzungen und Fachbegriffe ein, zum Beispiel „Staging: Testumgebung, die der Produktion möglichst ähnlich ist“ oder „SSO: Single Sign-On, eine Anmeldung für mehrere Systeme“.</p>
        <p><router-link class="btn btn-primary" to="/glossar/neu">Ersten Begriff anlegen</router-link></p>
      </ui-empty>
      <p v-else class="muted">Kein Begriff passt zur Auswahl.</p>
    </div>`,
};

export const GlossaryShow = {
  computed: {
    item() {
      return G.getDetail(store, Number(this.$route.params.id));
    },
  },
  methods: {
    archive() {
      G.register.setArchived(store, this.item.id, true);
      toast('Begriff archiviert.');
      this.$router.push('/glossar');
    },
    restore() {
      G.register.setArchived(store, this.item.id, false);
      toast('Begriff wiederhergestellt.');
    },
  },
  template: /*html*/ `
    <not-found v-if="!item" />
    <template v-else>
    <ui-page-head :title="item.term" :code="item.code">
      <template #crumbs><router-link to="/glossar">Glossar</router-link> › {{ item.code }}</template>
      <template #title><ui-badge v-if="item.archived_at" tone="muted" icon="archive" label="archiviert" /></template>
      <detail-actions :archived="Boolean(item.archived_at)" :edit-to="'/glossar/' + item.id + '/bearbeiten'" :archive-text="'Begriff „' + item.term + '“ archivieren? Er lässt sich jederzeit wiederherstellen.'" @archive="archive" @restore="restore" />
    </ui-page-head>
    <div v-if="item.hints.length && !item.archived_at" class="card">
      <h2>Noch offen</h2>
      <ui-hints :list="item.hints" />
      <p><router-link class="btn btn-sm" :to="'/glossar/' + item.id + '/bearbeiten'"><ui-icon name="edit" />Jetzt ergänzen</router-link></p>
    </div>
    <div class="card">
      <h2>Bedeutung</h2>
      <ref-text v-if="item.definition" :text="item.definition" />
      <p v-else class="muted">Noch keine Bedeutung eingetragen.</p>
      <template v-if="item.remark"><h3 class="card-sub">Bemerkung</h3><ref-text :text="item.remark" /></template>
    </div>
    <refs-panel type="glossary_term" :id="item.id" :readonly="Boolean(item.archived_at)" />
    <history-panel type="glossary_term" :id="item.id" />
    </template>`,
};

export const GlossaryForm = registerForm({
  base: '/glossar',
  crumb: 'Glossar',
  label: 'Begriff',
  newTitle: 'Neuer Begriff',
  form: 'glossar/form',
  help: 'glossar',
  gap: 'glossar',
  register: G.register,
  fields: G.FIELDS,
  schema: G.schema,
  rec: flags(G.RECOMMENDED),
  msg: { created: 'Begriff angelegt.', saved: 'Begriff gespeichert.' },
});

export const routes = [
  { path: '/glossar', component: GlossaryList, meta: { title: 'Glossar' } },
  { path: '/glossar/neu', component: GlossaryForm, meta: { title: 'Neuer Begriff' } },
  { path: '/glossar/:id(\\d+)', component: GlossaryShow, meta: { title: 'Glossarbegriff' } },
  {
    path: '/glossar/:id(\\d+)/bearbeiten',
    component: GlossaryForm,
    meta: { title: 'Begriff bearbeiten' },
  },
];
