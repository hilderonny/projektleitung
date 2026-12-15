// Zugriff auf die Server-API (nur der Store und die Benutzerverwaltung nutzen dieses Modul).
// Pfade sind relativ (api/…), damit die App auch unter einem Unterpfad hinter einem
// Reverse Proxy läuft. Fehler kommen als Error mit der deutschen Meldung des Servers und
// `status`; 401 (Sitzung abgelaufen) ruft onUnauthorized.
export class HttpBackend {
  constructor({ base = 'api/', fetchFn = (...a) => globalThis.fetch(...a) } = {}) {
    this.base = base;
    this.fetch = fetchFn;
    this.onUnauthorized = () => {};
  }

  async call(method, path, body) {
    let res;
    try {
      res = await this.fetch(this.base + path, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: body === undefined ? undefined : JSON.stringify(body),
        credentials: 'same-origin',
      });
    } catch {
      const err = new Error('Der Server ist nicht erreichbar. Prüfen Sie die Verbindung.');
      err.status = 0;
      throw err;
    }
    const data = await res.json().catch(() => ({}));
    if (!res.ok) {
      if (res.status === 401 && path !== 'login') this.onUnauthorized();
      const err = new Error(data.error || `Fehler ${res.status}`);
      err.status = res.status;
      throw err;
    }
    return data;
  }

  // ---------- Anmeldung und Benutzer ----------
  me() {
    return this.call('GET', 'me');
  }
  login(name, password) {
    return this.call('POST', 'login', { name, password });
  }
  logout() {
    return this.call('POST', 'logout', {});
  }
  changePassword(current_password, new_password) {
    return this.call('POST', 'password', { current_password, new_password });
  }
  listUsers() {
    return this.call('GET', 'users');
  }
  saveUser(user) {
    return this.call('POST', 'users', user);
  }
  deleteUser(id) {
    return this.call('DELETE', `users/${encodeURIComponent(id)}`);
  }

  // ---------- Projekte ----------
  listProjects() {
    return this.call('GET', 'projects');
  }
  createProject(uid, meta) {
    return this.call('POST', 'projects', { uid, meta });
  }
  loadProject(uid) {
    return this.call('GET', `projects/${uid}`);
  }
  installProject(uid, body) {
    return this.call('PUT', `projects/${uid}`, body);
  }
  deleteProject(uid) {
    return this.call('DELETE', `projects/${uid}`);
  }
  commit(uid, body) {
    return this.call('POST', `projects/${uid}/commit`, body);
  }
  patchMeta(uid, changes) {
    return this.call('POST', `projects/${uid}/meta`, changes);
  }
  migrate(uid, body) {
    return this.call('POST', `projects/${uid}/migrate`, body);
  }
  // query: { entity_type, entity_id } | { action_id } | {} (alles); älteste zuerst
  audit(uid, query = {}) {
    const q = new URLSearchParams();
    if (query.action_id) q.set('action', query.action_id);
    else if (query.entity_type) {
      q.set('type', query.entity_type);
      q.set('id', String(query.entity_id));
    }
    const s = q.toString();
    return this.call('GET', `projects/${uid}/audit${s ? '?' + s : ''}`);
  }
}
