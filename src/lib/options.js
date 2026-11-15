// Gemeinsame Auswahllisten für Formulare
const AMPEL_OPTIONS = [
  { value: '', label: 'automatisch berechnet' },
  { value: 'gruen', label: 'Grün – im Plan' },
  { value: 'gelb', label: 'Gelb – Gefahr' },
  { value: 'rot', label: 'Rot – Plan verfehlt' },
];

const toOptions = (values) => values.map((v) => ({ value: v, label: v }));

module.exports = { AMPEL_OPTIONS, toOptions };
