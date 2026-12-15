// Benutzer, Passwörter und Anmeldungen.
//   - Passwort-Hash mit scrypt (node:crypto), zufälliges Salz je Benutzer
//   - Anmeldung: zufälliges Sitzungs-Token in einem HttpOnly-Cookie (SameSite=Strict)
//   - Rollen: 'admin' (verwaltet Benutzer) und 'author'; beide bearbeiten alle Projekte
//   - Erster Start: Benutzer `admin` (Passwort aus Option/Umgebung oder zufällig)
// Regeln: Hashes verlassen den Server nie (publicUser); der letzte Administrator kann weder
// gelöscht noch herabgestuft werden.
import { randomBytes, randomUUID, scryptSync, timingSafeEqual } from 'node:crypto';
import { ClientError } from './errors.mjs';

export const ROLES = ['admin', 'author'];
const COOKIE = 'pl_session';
const SESSION_DAYS = 30;
const MIN_PASSWORD = 8;
const now = () => new Date().toISOString();

export function hashPassword(password) {
  const salt = randomBytes(16);
  return `scrypt$${salt.toString('hex')}$${scryptSync(password, salt, 64).toString('hex')}`;
}

export function verifyPassword(password, stored) {
  const [kind, saltHex, hashHex] = String(stored).split('$');
  if (kind !== 'scrypt' || !saltHex || !hashHex) return false;
  const expected = Buffer.from(hashHex, 'hex');
  const actual = scryptSync(String(password), Buffer.from(saltHex, 'hex'), expected.length);
  return timingSafeEqual(actual, expected);
}

// Benutzer ohne Passwort-Hash (darf an den Browser)
export function publicUser(u) {
  return {
    id: u.id,
    name: u.name,
    display_name: u.display_name,
    role: u.role,
    created_at: u.created_at,
    updated_at: u.updated_at,
  };
}

const getUser = (db, id) => db.prepare('SELECT * FROM user WHERE id = ?').get(id);
const getUserByName = (db, name) => db.prepare('SELECT * FROM user WHERE name = ?').get(name);
const allUsers = (db) => db.prepare('SELECT * FROM user ORDER BY name').all();
const adminCount = (db) =>
  db.prepare("SELECT COUNT(*) AS n FROM user WHERE role = 'admin'").get().n;

function putUser(db, u) {
  db.prepare(
    `INSERT OR REPLACE INTO user (id, name, display_name, role, password_hash, created_at, updated_at)
     VALUES (?, ?, ?, ?, ?, ?, ?)`,
  ).run(u.id, u.name, u.display_name, u.role, u.password_hash, u.created_at, u.updated_at);
}

function deleteSessionsOfUser(db, userId, keepToken = '') {
  db.prepare('DELETE FROM session WHERE user_id = ? AND token <> ?').run(userId, keepToken);
}

// Legt `admin` an, wenn es noch keine Benutzer gibt; liefert dann das Passwort, sonst null
export function ensureAdmin(db, password) {
  if (allUsers(db).length) return null;
  const pw = password || randomBytes(9).toString('base64url');
  const t = now();
  putUser(db, {
    id: randomUUID(),
    name: 'admin',
    display_name: 'Administrator',
    role: 'admin',
    password_hash: hashPassword(pw),
    created_at: t,
    updated_at: t,
  });
  return pw;
}

export function tokenFromRequest(req) {
  for (const part of (req.headers.cookie ?? '').split(';')) {
    const [k, ...v] = part.trim().split('=');
    if (k === COOKIE) return v.join('=');
  }
  return '';
}

// Angemeldeter Benutzer einer Anfrage (mit Hash, nur serverintern) oder undefined
export function currentUser(db, req) {
  const token = tokenFromRequest(req);
  if (!token) return undefined;
  const s = db.prepare('SELECT * FROM session WHERE token = ?').get(token);
  if (!s) return undefined;
  if (Date.parse(s.created_at) < Date.now() - SESSION_DAYS * 86400000) {
    db.prepare('DELETE FROM session WHERE token = ?').run(token);
    return undefined;
  }
  return getUser(db, s.user_id);
}

// Prüft Name und Passwort, startet eine Sitzung. secure: Cookie nur über HTTPS senden
export function login(db, name, password, { secure = false } = {}) {
  const u = getUserByName(db, String(name ?? '').trim());
  if (!u || !verifyPassword(password ?? '', u.password_hash))
    throw new ClientError('Benutzername oder Passwort falsch.', 401);
  const limit = new Date(Date.now() - SESSION_DAYS * 86400000).toISOString();
  db.prepare('DELETE FROM session WHERE created_at < ?').run(limit);
  const token = randomBytes(32).toString('base64url');
  db.prepare('INSERT INTO session (token, user_id, created_at) VALUES (?, ?, ?)').run(
    token,
    u.id,
    now(),
  );
  const flags = `HttpOnly; SameSite=Strict; Path=/; Max-Age=${SESSION_DAYS * 86400}`;
  return { user: publicUser(u), cookie: `${COOKIE}=${token}; ${flags}${secure ? '; Secure' : ''}` };
}

export function logout(db, req) {
  const token = tokenFromRequest(req);
  if (token) db.prepare('DELETE FROM session WHERE token = ?').run(token);
  return `${COOKIE}=; HttpOnly; SameSite=Strict; Path=/; Max-Age=0`;
}

export function listUsers(db) {
  return allUsers(db).map(publicUser);
}

function checkPassword(password) {
  if (typeof password !== 'string' || password.length < MIN_PASSWORD)
    throw new ClientError(`Das Passwort muss mindestens ${MIN_PASSWORD} Zeichen lang sein.`);
}

// Legt einen Benutzer an oder ändert ihn (nur Administratoren). Passwort nur, wenn angegeben.
export function saveUser(db, input) {
  const name = String(input?.name ?? '').trim();
  const displayName = String(input?.display_name ?? '').trim();
  if (!/^[A-Za-z0-9._-]{2,40}$/.test(name))
    throw new ClientError(
      'Benutzername: 2–40 Zeichen, nur Buchstaben, Ziffern, Punkt, Bindestrich, Unterstrich.',
    );
  if (!displayName)
    throw new ClientError(
      'Bitte den vollständigen Namen angeben (er erscheint im Änderungsverlauf).',
    );
  if (!ROLES.includes(input.role)) throw new ClientError('Unbekannte Rolle.');
  const old = input.id ? getUser(db, input.id) : undefined;
  if (input.id && !old) throw new ClientError('Benutzer nicht gefunden.', 404);
  const sameName = getUserByName(db, name);
  if (sameName && sameName.id !== old?.id)
    throw new ClientError('Der Benutzername ist schon vergeben.');
  if (old?.role === 'admin' && input.role !== 'admin' && adminCount(db) === 1)
    throw new ClientError('Der letzte Administrator kann nicht herabgestuft werden.');
  if (!old || input.password) checkPassword(input.password);
  const t = now();
  const u = {
    id: old?.id ?? randomUUID(),
    name,
    display_name: displayName,
    role: input.role,
    password_hash: input.password ? hashPassword(input.password) : old.password_hash,
    created_at: old?.created_at ?? t,
    updated_at: t,
  };
  putUser(db, u);
  if (old && input.password) deleteSessionsOfUser(db, u.id);
  return publicUser(u);
}

// Löscht einen Benutzer (nicht sich selbst, nicht den letzten Administrator).
// Einträge im Prüfprotokoll behalten den Namen.
export function deleteUser(db, id, actingUser) {
  const u = getUser(db, id);
  if (!u) throw new ClientError('Benutzer nicht gefunden.', 404);
  if (u.id === actingUser.id) throw new ClientError('Das eigene Konto kann nicht gelöscht werden.');
  if (u.role === 'admin' && adminCount(db) === 1)
    throw new ClientError('Der letzte Administrator kann nicht gelöscht werden.');
  db.prepare('DELETE FROM session WHERE user_id = ?').run(id);
  db.prepare('DELETE FROM user WHERE id = ?').run(id);
}

// Eigenes Passwort ändern (bisheriges nötig); andere Sitzungen enden
export function changeOwnPassword(db, req, user, currentPassword, newPassword) {
  if (!verifyPassword(currentPassword ?? '', user.password_hash))
    throw new ClientError('Das bisherige Passwort ist falsch.');
  checkPassword(newPassword);
  putUser(db, { ...user, password_hash: hashPassword(newPassword), updated_at: now() });
  deleteSessionsOfUser(db, user.id, tokenFromRequest(req));
}

// Passwort per Kommandozeile zurücksetzen (Notfall)
export function resetPassword(db, name, password) {
  const u = getUserByName(db, name);
  if (!u) throw new Error(`Benutzer ${name} nicht gefunden.`);
  checkPassword(password);
  putUser(db, { ...u, password_hash: hashPassword(password), updated_at: now() });
  deleteSessionsOfUser(db, u.id);
}
