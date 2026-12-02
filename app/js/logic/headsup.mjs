// Heads-up: kurze Notizen fürs Cockpit, optional mit Ablaufdatum, erledigbar
import { required, isoDate } from '../lib/validate.mjs';

export const schema = { text: required('Die Notiz', 500), valid_until: isoDate };

function stateOf(n, today) {
  if (n.done_at) return 'erledigt';
  if (n.valid_until && n.valid_until < today) return 'abgelaufen';
  return 'aktiv';
}

export const get = (store, id) => store.get('heads_up', id);

export function list(store, today, { view = 'aktiv', archived = false, q = '' } = {}) {
  const needle = q.toLowerCase();
  return (archived ? store.archived('heads_up') : store.active('heads_up'))
    .slice()
    .sort(
      (a, b) =>
        (a.valid_until ? 0 : 1) - (b.valid_until ? 0 : 1) ||
        (a.valid_until || '').localeCompare(b.valid_until || '') ||
        b.id - a.id,
    )
    .map((n) => ({ ...n, state: stateOf(n, today) }))
    .filter((n) => (archived || view === 'alle' ? true : n.state === view))
    .filter((n) => !needle || n.text.toLowerCase().includes(needle));
}

export const listActive = (store, today) => list(store, today, { view: 'aktiv' });

export function counts(store, today) {
  const all = list(store, today, { view: 'alle' });
  return {
    aktiv: all.filter((n) => n.state === 'aktiv').length,
    erledigt: all.filter((n) => n.state === 'erledigt').length,
    abgelaufen: all.filter((n) => n.state === 'abgelaufen').length,
    alle: all.length,
  };
}

export function create(store, data) {
  return store.action(
    'Heads-up-Notiz anlegen',
    () => store.insert('heads_up', { text: data.text, valid_until: data.valid_until ?? null }).id,
  );
}

export function update(store, id, data) {
  if (!get(store, id)) return false;
  store.action('Heads-up-Notiz bearbeiten', () =>
    store.update('heads_up', id, { text: data.text, valid_until: data.valid_until ?? null }),
  );
  return true;
}

export function setDone(store, id, done) {
  if (!get(store, id)) return false;
  store.action(done ? 'Heads-up erledigt' : 'Heads-up wieder aktiv', () =>
    store.update('heads_up', id, { done_at: done ? store.now() : null }),
  );
  return true;
}

export function setArchived(store, id, archived) {
  store.action(archived ? 'Heads-up archivieren' : 'Heads-up wiederherstellen', () =>
    store.archive('heads_up', id, archived),
  );
}
