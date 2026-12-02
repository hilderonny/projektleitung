// Heads-up: Notizen fürs Cockpit
import { store, readyPaths } from '../context.mjs';
import { toast, confirmAction } from '../ui/components.mjs';
import { queryFilters } from '../ui/register.mjs';
import { parseForm } from '../lib/validate.mjs';
import * as HU from '../logic/headsup.mjs';

readyPaths.add('/heads-up');

export const HeadsUp = {
  mixins: [queryFilters(['q', 'archiv'])],
  data: () => ({
    values: { text: '', valid_until: '' },
    errors: {},
    editing: null,
    edit: { text: '', valid_until: '' },
    editErrors: {},
  }),
  computed: {
    view() {
      return ['erledigt', 'abgelaufen', 'alle'].includes(this.$route.query.ansicht)
        ? this.$route.query.ansicht
        : 'aktiv';
    },
    rows() {
      return HU.list(store, store.today(), {
        view: this.view,
        archived: this.f.archiv === '1',
        q: this.f.q,
      });
    },
    counts() {
      return HU.counts(store, store.today());
    },
    tabs() {
      const c = this.counts;
      const to = (ansicht) => ({ path: '/heads-up', query: ansicht ? { ansicht } : {} });
      return [
        { to: to(''), label: `Aktiv (${c.aktiv})`, key: 'aktiv' },
        { to: to('erledigt'), label: `Erledigt (${c.erledigt})`, key: 'erledigt' },
        { to: to('abgelaufen'), label: `Abgelaufen (${c.abgelaufen})`, key: 'abgelaufen' },
        { to: to('alle'), label: `Alle (${c.alle})`, key: 'alle' },
      ];
    },
  },
  methods: {
    add() {
      const { data, errors } = parseForm(HU.schema, this.values);
      this.errors = errors || {};
      if (errors) return;
      HU.create(store, data);
      this.values = { text: '', valid_until: '' };
      toast('Notiz angelegt.');
    },
    startEdit(n) {
      this.editing = n.id;
      this.edit = { text: n.text, valid_until: n.valid_until || '' };
      this.editErrors = {};
    },
    saveEdit() {
      const { data, errors } = parseForm(HU.schema, this.edit);
      this.editErrors = errors || {};
      if (errors) return;
      HU.update(store, this.editing, data);
      this.editing = null;
      toast('Notiz gespeichert.');
    },
    done(n, v) {
      HU.setDone(store, n.id, v);
    },
    async archive(n) {
      if (await confirmAction('Notiz archivieren?', { label: 'Archivieren', danger: false }))
        HU.setArchived(store, n.id, true);
    },
    restore(n) {
      HU.setArchived(store, n.id, false);
    },
  },
  template: /*html*/ `
    <ui-page-head kicker="Überblick" title="Heads-up" sub="Kurze Notizen für das Dashboard: Dinge, die man wissen sollte, die aber in keine Tabelle passen." />
    <ui-help title="Was gehört hierher?">
      <p>Urlaube des Kernteams, geplante Wartungsfenster, die politische Stimmung. Setzen Sie ein <strong>Ablaufdatum</strong>, dann verschwindet die Notiz danach von selbst aus dem Dashboard. Erledigte Notizen bleiben hier als Verlauf erhalten.</p>
      <p>Keine Passwörter oder vertraulichen Zugangsdaten eintragen.</p>
    </ui-help>
    <div class="card">
      <h2>Neue Notiz</h2>
      <form novalidate @submit.prevent="add">
        <div class="form-grid">
          <ui-field name="text" label="Notiz" v-model="values.text" :error="errors.text" required cls="col-8" hint="Ein Satz genügt." />
          <ui-field name="valid_until" label="Gültig bis (optional)" type="date" v-model="values.valid_until" :error="errors.valid_until" cls="col-4" />
        </div>
        <div class="form-actions"><button class="btn btn-primary" type="submit">Notiz anlegen</button></div>
      </form>
    </div>
    <div class="card">
      <ui-tabs :items="tabs" :active="view" />
      <div class="filters">
        <div class="field"><label for="f-q">Suche</label><input id="f-q" type="search" v-model="f.q" placeholder="Text …"></div>
        <div class="field"><label for="f-archiv">Bestand</label>
          <select id="f-archiv" v-model="f.archiv"><option value="">aktive</option><option value="1">Archiv</option></select></div>
      </div>
      <div v-if="rows.length" class="table-wrap"><table class="table compact">
        <thead><tr><th scope="col">Notiz</th><th scope="col">Gültig bis</th><th scope="col">Zustand</th><th scope="col"><span class="visually-hidden">Aktionen</span></th></tr></thead>
        <tbody>
          <tr v-for="n in rows" :key="n.id" :class="{ 'row-archived': n.archived_at }">
            <template v-if="editing === n.id">
              <td colspan="4"><form class="inline-add" novalidate @submit.prevent="saveEdit">
                <ui-field name="edit_text" label="Notiz" v-model="edit.text" :error="editErrors.text" required cls="" />
                <ui-field name="edit_until" label="Gültig bis" type="date" v-model="edit.valid_until" cls="" />
                <button class="btn btn-primary btn-sm" type="submit">Speichern</button>
                <button class="btn btn-sm" type="button" @click="editing = null">Abbrechen</button>
              </form></td>
            </template>
            <template v-else>
              <td>{{ n.text }}</td>
              <td class="nowrap">{{ $date(n.valid_until) || 'unbefristet' }}</td>
              <td><ui-badge v-if="n.state === 'erledigt'" tone="ok" icon="check-circle" label="erledigt" /><ui-badge v-else-if="n.state === 'abgelaufen'" tone="muted" icon="clock" label="abgelaufen" /><ui-badge v-else tone="warn" icon="alert" label="aktiv im Dashboard" /></td>
              <td class="nowrap">
                <button v-if="n.archived_at" class="btn btn-sm" type="button" @click="restore(n)"><ui-icon name="undo" /><span>Wiederherstellen</span></button>
                <template v-else>
                  <button v-if="n.state === 'erledigt'" class="btn btn-quiet btn-sm" type="button" @click="done(n, false)"><ui-icon name="undo" /><span>Wieder öffnen</span></button>
                  <button v-else class="btn btn-quiet btn-sm" type="button" @click="done(n, true)"><ui-icon name="check-circle" /><span>Erledigt</span></button>
                  <button class="btn btn-quiet btn-sm" type="button" @click="startEdit(n)"><ui-icon name="edit" /><span>Bearbeiten</span></button>
                  <button class="btn btn-quiet btn-sm" type="button" @click="archive(n)"><ui-icon name="archive" /><span>Archivieren</span></button>
                </template>
              </td>
            </template>
          </tr>
        </tbody>
      </table></div>
      <p v-else-if="f.archiv" class="muted">Keine archivierten Notizen.</p>
      <ui-empty v-else-if="counts.alle === 0" icon="bell" title="Noch keine Heads-up-Notizen"><p>Hier stehen kurze Hinweise, die in keine Tabelle passen, aber jede Leserin des Dashboards kennen sollte, zum Beispiel „Urlaub im Kernteam vom 10. bis 21. Juli“, „Wartungsfenster Testumgebung am Samstag“ oder „Auftraggeber ist derzeit angespannt, Gespräche besser persönlich führen“.</p></ui-empty>
      <p v-else class="muted">Keine Notizen für diese Ansicht.</p>
    </div>`,
};

export const routes = [{ path: '/heads-up', component: HeadsUp, meta: { title: 'Heads-up' } }];
