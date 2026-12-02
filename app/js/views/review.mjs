// Wöchentliche Review: Checkliste mit Kennzahlen, Durchläufe
import { store, readyPaths } from '../context.mjs';
import { toast } from '../ui/components.mjs';
import { weeklyReviewState } from '../logic/status.mjs';
import * as RV from '../logic/review.mjs';

readyPaths.add('/review');

const DIM_LABEL = {
  gesamt: 'Gesamt',
  termine: 'Termine',
  budget: 'Budget',
  umfang: 'Umfang/Qualität',
  ressourcen: 'Ressourcen/Team',
  zulieferer: 'Zulieferer',
};

export const Review = {
  computed: {
    state() {
      return weeklyReviewState(RV.lastCompletedOn(store), store.today());
    },
    run() {
      return RV.currentRun(store);
    },
    figures() {
      return RV.figures(store, store.today());
    },
    items() {
      return RV.ITEMS.map((i) => ({
        ...i,
        figure: this.figures[i.key],
        checked: Boolean(this.run?.checked.includes(i.key)),
      }));
    },
    runs() {
      return RV.listRuns(store).filter((r) => !r.open);
    },
    total: () => RV.ITEMS.length,
  },
  methods: {
    start() {
      RV.start(store, store.today());
    },
    toggle(key) {
      RV.toggle(store, this.run.id, key);
    },
    complete() {
      const run = RV.complete(store, this.run.id, store.today());
      toast('Review abgeschlossen. Der Wochenrückblick ist vorbereitet.');
      this.$router.push(`/tagebuch/neu?art=woche&review=${run.id}`);
    },
  },
  template: /*html*/ `
    <ui-page-head kicker="Überblick" title="Wöchentliche Review" sub="Einmal pro Woche, 45–60 Minuten: Die Checkliste führt Sie durch die Pflege des Projekts und zeigt Ihnen bei jedem Punkt die aktuellen Zahlen." />
    <div v-if="state.state !== 'ok'" class="callout callout-warn" role="status"><ui-icon name="clock" /><span>{{ state.text }}. Zeit für die nächste Review.</span></div>
    <div v-else class="callout callout-ok" role="status"><ui-icon name="check-circle" /><span>{{ state.text }}.</span></div>
    <ui-help title="Wozu die Review und wie gehe ich vor?">
      <p>Ein Projekt gerät selten an einem großen Problem außer Kontrolle, sondern durch viele kleine Dinge, die niemand nachgehalten hat. Die wöchentliche Review ist Ihre Routine dagegen: fester Termin, immer dieselben zehn Punkte.</p>
      <p>Gehen Sie die Punkte der Reihe nach durch. Jeder Punkt zeigt die aktuellen Zahlen und führt zur passenden Liste. Haken Sie ab, was Sie erledigt haben; was offen bleibt, ist kein Fehler, die App zwingt Sie zu nichts. Zum Schluss bereitet das Cockpit den <strong>Wochenrückblick für das Projekttagebuch</strong> vor, den Sie noch anpassen können.</p>
    </ui-help>
    <div class="card">
      <div class="card-head">
        <h2>{{ run ? 'Review vom ' + $date(run.started_on) : 'Aktuelle Zahlen' }}</h2>
        <span v-if="run" class="small muted">läuft</span>
        <button v-else class="btn btn-primary" type="button" @click="start"><ui-icon name="clipboard" /><span>Review starten</span></button>
      </div>
      <ol class="review-items">
        <li v-for="i in items" :key="i.key" class="review-item">
          <label v-if="run" class="review-check"><input type="checkbox" :checked="i.checked" @change="toggle(i.key)"><span class="visually-hidden">erledigt</span></label>
          <div class="review-body">
            <span :class="{ done: i.checked }">{{ i.label }}</span>
            <div class="review-figure">
              <ui-badge v-if="i.figure.level === 'ok'" tone="ok" icon="check-circle" label="in Ordnung" />
              <ui-badge v-else-if="i.figure.level === 'danger'" tone="danger" icon="alert" label="Handlungsbedarf" />
              <ui-badge v-else tone="warn" icon="alert" label="prüfen" />
              <span>{{ i.figure.text }}</span>
            </div>
          </div>
          <router-link class="btn btn-sm" :to="i.url">{{ i.linkLabel }}</router-link>
        </li>
      </ol>
      <div v-if="run" class="form-actions">
        <button class="btn btn-primary" type="button" @click="complete"><ui-icon name="check-circle" /><span>Review abschließen und Wochenrückblick vorbereiten</span></button>
        <span v-if="run.checked.length < total" class="small muted">Nicht abgehakte Punkte bleiben einfach offen.</span>
      </div>
      <p v-else class="muted small">Mit „Review starten“ können Sie die Punkte abhaken und die Review am Ende abschließen.</p>
    </div>
    <div class="card">
      <h2>Frühere Reviews</h2>
      <div v-if="runs.length" class="table-wrap"><table class="table compact">
        <thead><tr><th scope="col">Abgeschlossen am</th><th scope="col">Gestartet</th><th scope="col">Abgehakt</th><th scope="col">Gesamtampel</th><th scope="col"><span class="visually-hidden">Aktion</span></th></tr></thead>
        <tbody><tr v-for="r in runs" :key="r.id"><td class="nowrap">{{ $date(r.completed_on) }}</td><td class="nowrap">{{ $date(r.started_on) }}</td><td>{{ r.checked.length }} von {{ total }}</td>
          <td><ui-ampel :value="r.snapshot ? r.snapshot.gesamt : null" /></td><td><router-link :to="'/review/' + r.id">Ansehen</router-link></td></tr></tbody>
      </table></div>
      <p v-else class="muted">Noch keine abgeschlossene Review. Nach dem ersten Abschluss erscheint hier der Verlauf, und die Ampeln im Dashboard zeigen einen Trend gegenüber der letzten Woche.</p>
    </div>`,
};

export const ReviewRun = {
  data: () => ({ DIM_LABEL }),
  computed: {
    run() {
      return RV.getRun(store, Number(this.$route.params.id));
    },
    items() {
      return RV.ITEMS.map((i) => ({ ...i, checked: this.run.checked.includes(i.key) }));
    },
  },
  template: /*html*/ `
    <not-found v-if="!run" />
    <template v-else>
    <ui-page-head :title="'Review vom ' + $date(run.started_on)" :sub="run.open ? 'Dieser Durchlauf läuft noch.' : 'Abgeschlossen am ' + $date(run.completed_on) + '.'">
      <template #crumbs><router-link to="/review">Wöchentliche Review</router-link> › Durchlauf</template>
      <router-link v-if="run.open" class="btn btn-primary" to="/review">Zur Checkliste</router-link>
      <router-link v-else class="btn btn-primary" :to="'/tagebuch/neu?art=woche&review=' + run.id"><ui-icon name="book" /><span>Wochenrückblick vorbereiten</span></router-link>
    </ui-page-head>
    <div class="card">
      <h2>Abgehakt: {{ run.checked.length }} von {{ items.length }}</h2>
      <ul class="list-plain"><li v-for="i in items" :key="i.key"><ui-badge v-if="i.checked" tone="ok" icon="check-circle" label="erledigt" /><ui-badge v-else tone="muted" icon="circle" label="offen" /> {{ i.label }}</li></ul>
    </div>
    <div v-if="run.snapshot" class="card">
      <h2>Ampelstand bei Abschluss</h2>
      <p class="small muted">Dient als Vergleichsstand für den Trend im Dashboard.</p>
      <ul class="list-plain"><li v-for="(label, key) in DIM_LABEL" :key="key"><strong>{{ label }}:</strong> <ui-ampel :value="run.snapshot[key]" /></li></ul>
    </div>
    <history-panel type="review_run" :id="run.id" />
    </template>`,
};

export const routes = [
  { path: '/review', component: Review, meta: { title: 'Wöchentliche Review' } },
  { path: '/review/:id(\\d+)', component: ReviewRun, meta: { title: 'Review-Durchlauf' } },
];
