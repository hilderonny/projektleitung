// Server des Projektleitungs-Cockpits: liefert app/ aus und bietet eine kleine JSON-API.
// Nur eingebaute Node-Module (node:http, node:sqlite, node:crypto), keine Pakete.
//
// Start:     node server/server.mjs
// Passwort:  node server/server.mjs reset-password <benutzer> <neues passwort>
//
// Umgebungsvariablen:
//   PL_PORT            Port (Standard 8080)
//   PL_HOST            Adresse (Standard 127.0.0.1 – hinter dem Reverse Proxy)
//   PL_DB              SQLite-Datei (Standard data/projektleitung.db)
//   PL_ADMIN_PASSWORD  Passwort von `admin` beim ersten Start (sonst zufällig, steht im Log)
//   PL_COOKIE_SECURE   1 = Sitzungs-Cookie nur über HTTPS (Proxy mit TLS)
//
// Regeln: Jede Route unter api/ außer login/logout braucht eine Sitzung, users nur für admin.
// Schreibende Anfragen müssen JSON sein (zusammen mit SameSite=Strict Schutz vor CSRF).
// Pfade werden relativ gefunden (…/api/…), damit die App unter einem Unterpfad läuft.
import { createServer } from 'node:http';
import { readFile, mkdir } from 'node:fs/promises';
import { join, dirname, extname, normalize, sep } from 'node:path';
import { fileURLToPath } from 'node:url';
import { openDatabase } from './database.mjs';
import { ClientError } from './errors.mjs';
import * as projects from './projects.mjs';
import * as auth from './auth.mjs';

const REPO = dirname(dirname(fileURLToPath(import.meta.url)));
const APP = join(REPO, 'app');
const DEFAULT_DB = join(REPO, 'data', 'projektleitung.db');
const MAX_BODY = 110 * 1024 * 1024; // Importdateien bis 100 MB
const MIME = {
  '.html': 'text/html; charset=utf-8',
  '.js': 'text/javascript; charset=utf-8',
  '.mjs': 'text/javascript; charset=utf-8',
  '.css': 'text/css; charset=utf-8',
  '.json': 'application/json',
  '.svg': 'image/svg+xml',
  '.png': 'image/png',
  '.md': 'text/markdown; charset=utf-8',
};

function sendJson(res, status, body, headers = {}) {
  res.writeHead(status, {
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store',
    ...headers,
  });
  res.end(JSON.stringify(body ?? {}));
}

const isJson = (req) => (req.headers['content-type'] ?? '').startsWith('application/json');

async function readJson(req) {
  if (!isJson(req)) throw new ClientError('Anfrage muss JSON sein.', 415);
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > MAX_BODY) throw new ClientError('Die Daten sind zu groß.', 413);
    chunks.push(chunk);
  }
  const text = Buffer.concat(chunks).toString('utf8');
  if (!text) throw new ClientError('Leere Anfrage.');
  try {
    return JSON.parse(text);
  } catch {
    throw new ClientError('Ungültiges JSON.');
  }
}

async function serveFile(res, urlPath) {
  let rel = normalize(decodeURIComponent(urlPath)).replace(/^[/\\]+/, '');
  if (rel === '' || rel === '.' || rel.endsWith(sep)) rel = join(rel, 'index.html');
  const file = join(APP, rel);
  if (rel.split(sep).includes('..') || !file.startsWith(APP + sep)) {
    res.writeHead(404).end('Nicht gefunden');
    return;
  }
  try {
    const body = await readFile(file);
    res.writeHead(200, {
      'Content-Type': MIME[extname(file)] ?? 'application/octet-stream',
      'Cache-Control': 'no-cache',
      'X-Content-Type-Options': 'nosniff',
      'X-Frame-Options': 'DENY',
      'Referrer-Policy': 'no-referrer',
    });
    res.end(body);
  } catch {
    res.writeHead(404).end('Nicht gefunden');
  }
}

// Eine API-Anfrage; parts = Pfadteile nach api/
async function handleApi(db, options, req, res, parts, query) {
  const method = req.method;
  const [area, a, b] = parts;

  if (method === 'POST' && area === 'login') {
    const body = await readJson(req);
    const { user, cookie } = auth.login(db, body.name, body.password, {
      secure: options.secureCookie,
    });
    return sendJson(res, 200, user, { 'Set-Cookie': cookie });
  }
  if (method === 'POST' && area === 'logout')
    return sendJson(res, 200, {}, { 'Set-Cookie': auth.logout(db, req) });

  const user = auth.currentUser(db, req);
  if (!user) throw new ClientError('Bitte melden Sie sich an.', 401);
  // Auch DELETE ohne Inhalt muss den JSON-Kopf tragen (CSRF-Schutz)
  if (method !== 'GET' && !isJson(req)) throw new ClientError('Anfrage muss JSON sein.', 415);
  const body = method === 'POST' || method === 'PUT' ? await readJson(req) : null;
  const route = `${method} ${area ?? ''}${a ? '/:uid' : ''}${b ? '/' + b : ''}`;

  switch (route) {
    case 'GET me':
      return sendJson(res, 200, auth.publicUser(user));
    case 'POST password':
      auth.changeOwnPassword(db, req, user, body.current_password, body.new_password);
      return sendJson(res, 200, {});
  }

  if (area === 'users') {
    if (user.role !== 'admin') throw new ClientError('Nur für Administratoren.', 403);
    if (route === 'GET users') return sendJson(res, 200, auth.listUsers(db));
    if (route === 'POST users') return sendJson(res, 200, auth.saveUser(db, body));
    if (route === 'DELETE users/:uid') {
      auth.deleteUser(db, a, user);
      return sendJson(res, 200, {});
    }
  }

  switch (route) {
    case 'GET projects':
      return sendJson(res, 200, projects.listProjects(db));
    case 'POST projects':
      return sendJson(res, 200, projects.createProject(db, body.uid, body.meta, user));
    case 'GET projects/:uid':
      return sendJson(res, 200, projects.loadProject(db, a));
    case 'PUT projects/:uid':
      return sendJson(res, 200, projects.installProject(db, a, body, user));
    case 'DELETE projects/:uid':
      return sendJson(res, 200, projects.deleteProject(db, a));
    case 'POST projects/:uid/commit':
      return sendJson(res, 200, projects.commit(db, a, body, user));
    case 'POST projects/:uid/meta':
      return sendJson(res, 200, projects.patchMeta(db, a, body));
    case 'POST projects/:uid/migrate':
      return sendJson(res, 200, projects.replaceTables(db, a, body, user));
    case 'GET projects/:uid/audit':
      return sendJson(
        res,
        200,
        projects.readAudit(db, a, {
          entity_type: query.get('type') ?? undefined,
          entity_id: query.get('id') ?? undefined,
          action_id: query.get('action') ?? undefined,
        }),
      );
  }
  throw new ClientError('Unbekannte Anfrage.', 404);
}

// Öffnet die Datenbank und startet den HTTP-Server.
// options: { port, host, dbPath, adminPassword, secureCookie, quiet }
export async function startServer(options = {}) {
  const dbPath = options.dbPath ?? DEFAULT_DB;
  if (dbPath !== ':memory:') await mkdir(dirname(dbPath), { recursive: true });
  const db = openDatabase(dbPath);
  const initialAdminPassword = auth.ensureAdmin(db, options.adminPassword);

  const server = createServer(async (req, res) => {
    const url = new URL(req.url, 'http://localhost');
    const apiIndex = url.pathname.indexOf('/api/');
    try {
      if (apiIndex >= 0) {
        const parts = url.pathname
          .slice(apiIndex + 5)
          .split('/')
          .filter(Boolean)
          .map(decodeURIComponent);
        await handleApi(db, options, req, res, parts, url.searchParams);
      } else if (req.method === 'GET' || req.method === 'HEAD') {
        await serveFile(res, url.pathname);
      } else {
        res.writeHead(405).end();
      }
    } catch (err) {
      if (err instanceof ClientError) sendJson(res, err.status, { error: err.message });
      else {
        console.error(err);
        sendJson(res, 500, { error: 'Interner Fehler auf dem Server.' });
      }
    }
  });
  await new Promise((resolve) =>
    server.listen(options.port ?? 8080, options.host ?? '127.0.0.1', resolve),
  );
  server.on('close', () => db.close());
  return { server, db, initialAdminPassword };
}

// ---------- Kommandozeile ----------
if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
  const dbPath = process.env.PL_DB || DEFAULT_DB;
  if (process.argv[2] === 'reset-password') {
    const [, , , name, password] = process.argv;
    await mkdir(dirname(dbPath), { recursive: true });
    const db = openDatabase(dbPath);
    auth.resetPassword(db, name, password);
    db.close();
    console.log(`Passwort von ${name} geändert.`);
  } else {
    const port = Number(process.env.PL_PORT || 8080);
    const host = process.env.PL_HOST || '127.0.0.1';
    const { initialAdminPassword } = await startServer({
      port,
      host,
      dbPath,
      adminPassword: process.env.PL_ADMIN_PASSWORD,
      secureCookie: process.env.PL_COOKIE_SECURE === '1',
    });
    if (initialAdminPassword && !process.env.PL_ADMIN_PASSWORD)
      console.log(`Erster Start: Benutzer "admin" angelegt, Passwort: ${initialAdminPassword}`);
    console.log(`Projektleitung läuft auf http://${host}:${port}/`);
  }
}
