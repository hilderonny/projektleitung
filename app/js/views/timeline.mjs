// Zeitleiste: Meilensteinraster nach Monaten und Ereignisliste (Filter in der Adresse)
import { store, readyPaths } from '../context.mjs';
import { weekdayShort } from '../lib/format.mjs';
import * as TL from '../logic/timeline.mjs';

readyPaths.add('/zeitleiste');

const Timeline = {
  data() {
    const q = this.$route.query;
    const f = TL.normalizeFilter({ types: q.typ, from: q.von, to: q.bis });
    return { types: [...f.types], from: f.from, to: f.to };
  },
  computed: {
    tl() {
      const q = this.$route.query;
      return TL.build(store, store.today(), { types: q.typ, from: q.von, to: q.bis });
    },
  },
  watch: {
    '$route.query'(q) {
      const f = TL.normalizeFilter({ types: q.typ, from: q.von, to: q.bis });
      Object.assign(this, { types: [...f.types], from: f.from, to: f.to });
    },
  },
  methods: {
    apply() {
      const query = { typ: this.types };
      if (this.from) query.von = this.from;
      if (this.to) query.bis = this.to;
      this.$router.replace({ path: '/zeitleiste', query });
    },
    reset() {
      this.$router.replace('/zeitleiste');
    },
    weekday: (iso) => weekdayShort(iso),
  },
  template: /*html*/ `
    <ui-page-head kicker="Überblick" title="Zeitleiste" sub="Alles Wichtige im Projekt in zeitlicher Reihenfolge: Meilensteine, Verschiebungen, Abnahmen, Entscheidungen und Berichte." />
    <ui-help title="So lesen Sie die Zeitleiste">
      <p>Oben sehen Sie die <strong>Meilensteine nach Monaten</strong>: ◇ ist der Plantermin, ▲ die aktuelle Prognose (nur wenn sie abweicht), ● der Tag der Abnahme. Darunter steht die <strong>Ereignisliste</strong> in zeitlicher Reihenfolge; die Zeile „Heute“ trennt Vergangenes von Kommendem. Mit den Filtern grenzen Sie Ereignisarten und Zeitraum ein; der Filter steht in der Adresse und lässt sich als Lesezeichen speichern.</p>
    </ui-help>
    <div class="card">
      <form class="timeline-filter" @submit.prevent="apply">
        <fieldset>
          <legend>Ereignisarten</legend>
          <div class="check-row">
            <label v-for="t in tl.types" :key="t.key" class="check-line"><input type="checkbox" :value="t.key" v-model="types"> {{ t.label }} <span class="muted small">({{ tl.counts[t.key] }})</span></label>
          </div>
        </fieldset>
        <div class="filters">
          <div class="field"><label for="f-von">Von</label><input id="f-von" type="date" v-model="from"></div>
          <div class="field"><label for="f-bis">Bis</label><input id="f-bis" type="date" v-model="to"></div>
          <button class="btn btn-primary" type="submit">Filter anwenden</button>
          <button class="btn btn-quiet" type="button" @click="reset">Zurücksetzen</button>
        </div>
      </form>
    </div>
    <ui-empty v-if="tl.totalAll === 0" icon="calendar" title="Noch nichts auf der Zeitleiste">
      <p>Die Zeitleiste füllt sich von selbst, sobald Sie Meilensteine mit Terminen, Abnahmen, Entscheidungen oder Statusberichte anlegen. Beginnen Sie mit dem ersten Meilenstein.</p>
      <p><router-link class="btn btn-primary" to="/meilensteine/neu">Meilenstein anlegen</router-link></p>
    </ui-empty>
    <template v-else>
      <section class="card" aria-labelledby="tl-grid-h">
        <h2 id="tl-grid-h">Meilensteine nach Monaten</h2>
        <template v-if="tl.grid.rows.length">
          <div class="table-wrap"><table class="table tl-grid">
            <caption class="visually-hidden">Meilensteine mit Plan-, Prognose- und Ist-Terminen je Monat</caption>
            <thead><tr><th scope="col">Meilenstein</th>
              <th v-for="m in tl.grid.months" :key="m.key" scope="col" :class="{ 'is-today': m.isToday }" :aria-current="m.isToday ? 'date' : null">{{ m.label }}<span v-if="m.isToday" class="visually-hidden"> (aktueller Monat)</span></th>
            </tr></thead>
            <tbody><tr v-for="r in tl.grid.rows" :key="r.id">
              <th scope="row"><router-link :to="'/meilensteine/' + r.id"><span class="code">{{ r.code }}</span> {{ r.title }}</router-link>
                <div><ui-status :value="r.status" /> <ui-ampel v-if="r.status !== 'abgebrochen'" :value="r.ampel" /></div></th>
              <td v-for="(c, i) in r.cells" :key="i" :class="{ 'is-today': tl.grid.months[i].isToday }"><template v-for="mk in c" :key="mk.label"><span :class="'tl-mark tl-mark-' + mk.label.toLowerCase()" :title="mk.label + ' ' + mk.date"><span aria-hidden="true">{{ mk.symbol }}</span><span class="visually-hidden">{{ mk.label }} {{ mk.date }}</span></span> </template></td>
            </tr></tbody>
          </table></div>
          <p v-if="tl.grid.capped" class="small muted">Die Übersicht zeigt die ersten 24 Monate; grenzen Sie den Zeitraum ein, um spätere Monate zu sehen.</p>
          <p class="small muted">◇ Plan · ▲ Prognose · ● Ist (abgenommen)</p>
        </template>
        <p v-else class="muted">Keine Meilensteine mit Terminen im gewählten Zeitraum. Tragen Sie Plantermine an den Meilensteinen ein.</p>
      </section>
      <section class="card" aria-labelledby="tl-list-h">
        <h2 id="tl-list-h">Ereignisse <span class="muted small">({{ tl.total }})</span></h2>
        <p v-if="tl.total === 0 && !tl.groups.length" class="muted">Im gewählten Zeitraum gibt es keine Ereignisse der gewählten Arten.</p>
        <section v-for="g in tl.groups" :key="g.key" class="tl-month" :aria-labelledby="'m-' + g.key">
          <h3 :id="'m-' + g.key">{{ g.label }}</h3>
          <ol class="tl-list">
            <template v-for="(e, i) in g.items" :key="i">
              <li v-if="e.isToday" class="tl-today" :aria-label="'Heute, ' + $date(e.date)"><span class="tl-date">{{ $date(e.date) }}</span><span class="tl-today-label"><ui-icon name="clock" /> Heute</span></li>
              <li v-else class="tl-item" :class="{ 'tl-past': e.past }">
                <span class="tl-date">{{ $date(e.date) }}<span class="small muted"> {{ weekday(e.date) }}</span></span>
                <span class="tl-type"><ui-icon :name="e.icon" /><span>{{ e.typeLabel }}</span></span>
                <span class="tl-body">
                  <router-link :to="e.url"><template v-if="e.code"><span class="code">{{ e.code }}</span> </template>{{ e.title }}</router-link>
                  <template v-if="e.status"> <ui-status :value="e.status" /></template><template v-if="e.ampel"> <ui-ampel :value="e.ampel" /></template>
                  <div v-if="e.detail" class="small muted">{{ e.detail }}</div>
                </span>
              </li>
            </template>
          </ol>
        </section>
      </section>
    </template>`,
};

export const routes = [{ path: '/zeitleiste', component: Timeline, meta: { title: 'Zeitleiste' } }];
