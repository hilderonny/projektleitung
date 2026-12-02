// Gemeinsame Grundlage für Register-Objekte (Aufgaben, RAID, Entscheidungen, …):
// Anlegen mit fachlicher ID, Teiländerung, Status, Archivieren. Verlauf entsteht im Store.
const WIDTH = { S: 2, L: 2, IF: 2, M: 2, RT: 2, BR: 2 };

export function formatCode(prefix, n) {
  return `${prefix}-${String(n).padStart(WIDTH[prefix] ?? 3, '0')}`;
}

// Nächste fachliche ID (innerhalb einer Aktion)
export function nextCode(store, prefix) {
  return formatCode(prefix, store.nextNumber(prefix));
}

// spec: { table, type, label, prefix, fields, statuses? }
export function createRegister(spec) {
  const { table, label, prefix, fields } = spec;
  const pick = (data) =>
    Object.fromEntries(fields.filter((f) => f in data).map((f) => [f, data[f] ?? null]));
  return {
    ...spec,
    get: (store, id) => store.get(table, id),
    all: (store, { archived = false } = {}) =>
      archived ? store.archived(table) : store.active(table),
    // Innerhalb einer laufenden Aktion nutzbar (z. B. Übernahme aus Protokollen)
    insert(store, data, { code } = {}) {
      return store.insert(table, { ...pick(data), code: code || nextCode(store, prefix) });
    },
    create(store, data, opts) {
      return store.action(`${label} anlegen`, () => this.insert(store, data, opts).id);
    },
    update(store, id, data) {
      return store.action(`${label} bearbeiten`, () => store.update(table, id, pick(data)));
    },
    patch(store, id, changes, origin = `${label} ändern`) {
      return store.action(origin, () => store.update(table, id, changes));
    },
    setStatus(store, id, status) {
      if (spec.statuses && !spec.statuses.includes(status)) return false;
      if (!store.get(table, id)) return false;
      store.action(`${label}: Status ändern`, () => store.update(table, id, { status }));
      return true;
    },
    setArchived(store, id, archived) {
      store.action(archived ? `${label} archivieren` : `${label} wiederherstellen`, () =>
        store.archive(table, id, archived),
      );
    },
  };
}
