// Gemeinsame Auswahllisten für Formulare
export const AMPEL_OPTIONS = [
  { value: '', label: 'automatisch berechnet' },
  { value: 'gruen', label: 'Grün – im Plan' },
  { value: 'gelb', label: 'Gelb – Gefahr' },
  { value: 'rot', label: 'Rot – Plan verfehlt' },
];

export const toOptions = (values) => values.map((v) => ({ value: v, label: v }));

export const flags = (o) => Object.fromEntries(Object.keys(o).map((k) => [k, true]));
