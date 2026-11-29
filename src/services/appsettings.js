// Einstellungen der Instanz in app.db (Bearbeitername, Instanz-ID). Kein HTTP, kein Projektbezug.
const { z } = require('zod');

const userSchema = z.object({
  user_name: z
    .string({ error: 'Ihr Name ist ein Pflichtfeld.' })
    .trim()
    .min(1, 'Ihr Name ist ein Pflichtfeld.')
    .max(100, 'Der Name ist zu lang (höchstens 100 Zeichen).'),
});

function get(reg, key) {
  return reg.prepare('SELECT value FROM app_settings WHERE key = ?').get(key)?.value ?? '';
}

function set(reg, key, value) {
  reg
    .prepare(
      `INSERT INTO app_settings (key, value) VALUES (?, ?)
       ON CONFLICT(key) DO UPDATE SET value = excluded.value, updated_at = datetime('now')`,
    )
    .run(key, value);
}

// Bearbeiter dieser Instanz: { name, instanceId }; name leer = noch nicht festgelegt
function currentUser(reg) {
  return { name: get(reg, 'user_name'), instanceId: get(reg, 'instance_id') };
}

function setUserName(reg, name) {
  set(reg, 'user_name', userSchema.parse({ user_name: name }).user_name);
}

module.exports = { userSchema, currentUser, setUserName };
