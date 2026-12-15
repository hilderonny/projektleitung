// Laufzeitkontext im Browser: Server-Zugang, der eine Store (reaktiv), zuletzt geöffnetes
// Projekt, fertige Module (für Navigation und „Neu“-Menü), Abgleich mit dem Server.
import { HttpBackend } from './core/backend.mjs';
import { Store } from './core/store.mjs';
import { toast } from './ui/components.mjs';

const CURRENT_KEY = 'pl.current';
const SYNC_MS = 15000; // Abstand der Abfrage, ob andere Benutzer etwas geändert haben

export const backend = new HttpBackend();
export const store = new Store({ backend, wrap: Vue.reactive });

export async function logout() {
  await backend.logout().catch(() => {});
  location.reload();
}

// Regelmäßig prüfen, ob jemand anderes gespeichert hat (nur bei sichtbarem Tab)
export function startSync() {
  // Sitzung abgelaufen: neu laden zeigt die Anmeldung
  backend.onUnauthorized = () => location.reload();
  const tick = async () => {
    if (document.hidden) return;
    try {
      const res = await store.refresh();
      if (res?.changedBy) toast(`Das Projekt wurde von ${res.changedBy} geändert und neu geladen.`);
    } catch {
      // Server vorübergehend nicht erreichbar: beim nächsten Mal erneut
    }
  };
  setInterval(tick, SYNC_MS);
  document.addEventListener('visibilitychange', tick);
}

// Pfade, deren Module fertig sind (Navigation zeigt nur diese)
export const readyPaths = new Set(['/projekte']);

export function rememberProject(uid) {
  try {
    if (uid) localStorage.setItem(CURRENT_KEY, uid);
    else localStorage.removeItem(CURRENT_KEY);
  } catch {
    // localStorage nicht verfügbar
  }
}

export function rememberedProject() {
  try {
    return localStorage.getItem(CURRENT_KEY);
  } catch {
    return null;
  }
}

export async function switchProject(uid) {
  const p = await store.openProject(uid);
  rememberProject(p ? uid : null);
  return p;
}

// Beim Start: zuletzt geöffnetes Projekt, sonst das einzige aktive
export async function openInitialProject() {
  const uid = rememberedProject();
  const list = store.state.projects;
  const candidate =
    (uid && list.find((p) => p.uid === uid)) ||
    (list.filter((p) => !p.archived_at).length === 1 ? list.find((p) => !p.archived_at) : null);
  if (candidate) {
    try {
      await switchProject(candidate.uid);
    } catch (err) {
      store.state.saveError = err.message;
    }
  }
}
