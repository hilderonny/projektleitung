// Manuelle Ampel-Überschreibungen je Dimension (mit Pflichtbegründung); aufgehobene bleiben als Verlauf
import { required, choice, text } from '../lib/validate.mjs';
import { DIMENSIONS } from './status.mjs';

export const DIMENSION_KEYS = Object.keys(DIMENSIONS);
export const AMPEL_LABEL = {
  gruen: 'Grün (im Plan)',
  gelb: 'Gelb (Gefahr)',
  rot: 'Rot (Plan verfehlt)',
};

export const overrideSchema = {
  ampel: choice(['gruen', 'gelb', 'rot'], undefined, 'Bitte eine Ampelfarbe wählen.'),
  reason: required('Die Begründung', 500),
};
export const liftSchema = { note: text(500) };

export const isDimension = (key) => DIMENSION_KEYS.includes(key);

export function listActive(store) {
  return new Map(store.where('status_overrides', (r) => !r.ended_at).map((r) => [r.dimension, r]));
}

export function listHistory(store, dimension) {
  return store
    .where('status_overrides', (r) => r.dimension === dimension)
    .sort((a, b) => b.id - a.id);
}

export function setOverride(store, dimension, data, computedAmpel = null) {
  if (!isDimension(dimension)) return false;
  return store.action(`Ampel ${DIMENSIONS[dimension].label} überschreiben`, () => {
    const cur = store.all('status_overrides').find((r) => r.dimension === dimension && !r.ended_at);
    if (cur)
      store.update('status_overrides', cur.id, { ended_at: store.now(), end_note: 'ersetzt' });
    return store.insert('status_overrides', {
      dimension,
      ampel: data.ampel,
      reason: data.reason,
      computed_ampel: computedAmpel,
    }).id;
  });
}

export function liftOverride(store, dimension, note = '') {
  const cur = store.all('status_overrides').find((r) => r.dimension === dimension && !r.ended_at);
  if (!cur) return false;
  store.action(`Ampel ${DIMENSIONS[dimension].label}: Überschreibung aufheben`, () =>
    store.update('status_overrides', cur.id, {
      ended_at: store.now(),
      end_note: note || 'aufgehoben',
    }),
  );
  return true;
}
