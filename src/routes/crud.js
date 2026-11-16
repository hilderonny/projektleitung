// Gemeinsame Routen für Register-Module (Liste, Neu, Detail, Bearbeiten, Status, Archiv).
// Modulspezifische Routen hängen sich danach an denselben Router.
const { parseForm } = require('../lib/validate');
const { currentQuery } = require('../lib/url');
const { notFound, isHtmx } = require('../lib/http');
const references = require('../services/references');

// Quelle für "… dazu anlegen": ?von=raid_item:12 -> Objektbeschreibung oder null
function parseSource(req, raw) {
  const m = /^([a-z_]+):(\d+)$/.exec(String(raw || ''));
  return m ? references.describe(req.app.locals.db, req.project.id, m[1], Number(m[2])) : null;
}

// Formularwerte für die Quelle (Anzeige + verstecktes Feld)
function sourceModel(req) {
  const raw = String(req.body?.von ?? req.query.von ?? '');
  return { source: parseSource(req, raw), sourceRaw: raw };
}

// Nach dem Anlegen mit der Quelle verknüpfen
function linkSource(req, type, id) {
  const source = parseSource(req, req.body.von);
  if (source) references.linkByCode(req.app.locals.db, req.project.id, type, id, source.code);
}

// c: {
//   base, view, tableId, plural, newTitle, msg: {created, saved, archived, restored} (created/saved
//   auch als Funktion (req) -> Text),
//   svc: { get, setArchived }, schema,
//   listModel(req, query), formModel(req, extra), showModel(req, extra),
//   newValues(req), toFormValues(item), body?(req, item) -> Formular-Rohwerte,
//   validate?(req, data, item) -> {feld: meldung} | null,
//   create(req, data) -> id, update(req, item, data), setStatus(req, item, status) -> bool,
//   afterCreate?(req, id, data)
// }
function mountRegister(router, c) {
  const db = (req) => req.app.locals.db;
  const rawBody = (req, item) => (c.body ? c.body(req, item) : req.body);

  router.get(c.base, (req, res) => {
    res.render(`${c.view}/list`, { title: c.plural, ...c.listModel(req, req.query) });
  });

  // --- Anlegen ---
  const renderNew = (req, res, values, errors, status = 200) =>
    res
      .status(status)
      .render(
        `${c.view}/form`,
        c.formModel(req, { title: c.newTitle, values, errors, action: `${c.base}/neu` }),
      );

  router.get(`${c.base}/neu`, (req, res) => renderNew(req, res, c.newValues(req), {}));

  router.post(`${c.base}/neu`, (req, res) => {
    const { data, errors, values } = parseForm(c.schema, rawBody(req, null));
    const extra = data && c.validate ? c.validate(req, data, null) : null;
    if (errors || extra)
      return renderNew(req, res, values ?? req.body, { ...errors, ...extra }, 422);
    const id = c.create(req, data);
    c.afterCreate?.(req, id, data);
    res.flash(typeof c.msg.created === 'function' ? c.msg.created(req) : c.msg.created);
    res.redirect(`${c.base}/${id}`);
  });

  // --- Einzelnes Objekt ---
  router.param('id', (req, res, next, id) => {
    if (!/^\d+$/.test(id)) return next('route');
    const item = c.svc.get(db(req), req.project.id, Number(id));
    if (!item) return next(notFound(c.notFound));
    req.item = item;
    next();
  });

  router.get(`${c.base}/:id`, (req, res) => {
    res.render(`${c.view}/show`, c.showModel(req));
  });

  const renderEdit = (req, res, values, errors, status = 200) =>
    res.status(status).render(
      `${c.view}/form`,
      c.formModel(req, {
        title: `${req.item.code} bearbeiten`,
        item: req.item,
        values,
        errors,
        action: `${c.base}/${req.item.id}/bearbeiten`,
      }),
    );

  router.get(`${c.base}/:id/bearbeiten`, (req, res) =>
    renderEdit(req, res, c.toFormValues(req.item), {}),
  );

  router.post(`${c.base}/:id/bearbeiten`, (req, res) => {
    const { data, errors, values } = parseForm(c.schema, rawBody(req, req.item));
    const extra = data && c.validate ? c.validate(req, data, req.item) : null;
    if (errors || extra)
      return renderEdit(req, res, values ?? req.body, { ...errors, ...extra }, 422);
    c.update(req, req.item, data);
    res.flash(typeof c.msg.saved === 'function' ? c.msg.saved(req) : c.msg.saved);
    res.redirect(`${c.base}/${req.item.id}`);
  });

  // Inline-Statuswechsel: Liste rendert sich neu, die Detailseite lädt komplett neu (abgeleitete Werte)
  router.post(`${c.base}/:id/status`, (req, res) => {
    if (!c.setStatus(req, req.item, String(req.body.status || '')))
      throw notFound('Ungültiger Status.');
    if (!isHtmx(req)) return res.redirect(req.get('referer') || `${c.base}/${req.item.id}`);
    if (req.get('hx-target') === c.tableId) {
      return res.render(`${c.view}/_table`, c.listModel(req, currentQuery(req)));
    }
    res.set('HX-Refresh', 'true').status(204).end();
  });

  router.post(`${c.base}/:id/archivieren`, (req, res) => {
    c.svc.setArchived(db(req), req.project.id, req.item.id, true);
    res.flash(c.msg.archived);
    res.redirect(c.base);
  });

  router.post(`${c.base}/:id/wiederherstellen`, (req, res) => {
    c.svc.setArchived(db(req), req.project.id, req.item.id, false);
    res.flash(c.msg.restored);
    res.redirect(`${c.base}/${req.item.id}`);
  });
}

module.exports = { mountRegister, parseSource, sourceModel, linkSource };
