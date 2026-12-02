// Formularseite (Neu/Bearbeiten) für Register-Module aus einer Beschreibung:
// c = {
//   base: '/aufgaben', label: 'Aufgabe', newTitle: 'Neue Aufgabe', crumb: 'Aufgaben',
//   form: FORMS-Schlüssel oder Funktion (vm) -> Gruppen, help: Hilfethema, helpVariant?(vm),
//   gap: Modulschlüssel für „Lücken & Hinweise“, register (createRegister), fields, schema,
//   rec?: { feld: true } oder Funktion (values) -> Objekt, options?(vm) -> { schlüssel: [...] },
//   defaults?(vm) -> Startwerte, toValues?(item) -> Formularwerte, validate?(data, item) -> Fehler,
//   save?(data, item, vm) -> id (statt register.create/update), msg: { created, saved },
//   sourceLabel?: 'Die Aufgabe', only?(item) -> Gruppenindizes, sub?: Text unter dem Titel
// }
import { store } from '../context.mjs';
import { toast } from './components.mjs';
import { parseForm, toFormValues } from '../lib/validate.mjs';
import { linkByCode } from '../logic/references.mjs';
import { sourceFromQuery } from './register.mjs';
import { FORMS } from '../forms.mjs';

export function registerForm(c) {
  return {
    data() {
      const id = this.$route.params.id ? Number(this.$route.params.id) : null;
      const item = id ? c.register.get(store, id) : null;
      const values = item
        ? c.toValues
          ? c.toValues(item)
          : toFormValues(item, c.fields)
        : { ...toFormValues({}, c.fields), ...(c.defaults ? c.defaults(this) : {}) };
      return {
        id,
        item,
        values,
        errors: {},
        source: item ? null : sourceFromQuery(this.$route.query.von),
      };
    },
    computed: {
      groups() {
        return typeof c.form === 'function' ? c.form(this) : FORMS[c.form];
      },
      rec() {
        return typeof c.rec === 'function' ? c.rec(this.values, this.item) : c.rec || {};
      },
      options() {
        return c.options ? c.options(this) : {};
      },
      only() {
        return c.only ? c.only(this.item, this.values) : null;
      },
      helpVariant() {
        return c.helpVariant ? c.helpVariant(this) : 'default';
      },
      title() {
        return this.item
          ? `${this.item.code} bearbeiten`
          : typeof c.newTitle === 'function'
            ? c.newTitle(this)
            : c.newTitle;
      },
      subText() {
        return typeof c.sub === 'function' ? c.sub(this) : c.sub;
      },
      cfg: () => c,
    },
    methods: {
      save() {
        const { data, errors } = parseForm(
          typeof c.schema === 'function' ? c.schema(this.values, this.item) : c.schema,
          this.values,
        );
        const extra = data && c.validate ? c.validate(data, this.item, this) : null;
        this.errors = { ...errors, ...extra };
        if (errors || extra) return;
        let id;
        if (c.save) {
          id = c.save(data, this.item, this);
          if (id === false) return;
        } else if (this.item) {
          c.register.update(store, this.item.id, data);
          id = this.item.id;
        } else {
          id = c.register.create(store, data);
        }
        if (!this.item && this.source) linkByCode(store, c.register.type, id, this.source.code);
        const msg = this.item ? c.msg.saved : c.msg.created;
        toast(typeof msg === 'function' ? msg(data) : msg);
        this.$router.push(`${c.base}/${id}`);
      },
    },
    template: /*html*/ `
      <not-found v-if="id && !item" />
      <template v-else>
      <ui-page-head :title="title" :sub="!item && subText ? subText : ''">
        <template #crumbs><router-link :to="cfg.base">{{ cfg.crumb }}</router-link> › <template v-if="item"><router-link :to="cfg.base + '/' + item.id">{{ item.code }}</router-link> › Bearbeiten</template><template v-else>Neu</template></template>
      </ui-page-head>
      <module-help v-if="cfg.help" :topic="cfg.help" :variant="helpVariant" />
      <form-shell :errors="errors" :cancel-to="item ? cfg.base + '/' + item.id : cfg.base" :gap-module="cfg.gap" :source="source" :source-label="cfg.sourceLabel" @submit="save">
        <form-cards :groups="groups" :values="values" :errors="errors" :rec="rec" :options="options" :only="only" />
      </form-shell>
      </template>`,
  };
}
