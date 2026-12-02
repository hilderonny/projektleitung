// Laufzeitkontext im Browser: der eine Store (reaktiv), zuletzt geöffnetes Projekt,
// fertige Module (für Navigation und „Neu“-Menü).
import { openStorage } from './core/storage.mjs';
import { Store } from './core/store.mjs';

const CURRENT_KEY = 'pl.current';

const channel =
  typeof BroadcastChannel === 'function' ? new BroadcastChannel('projektleitung') : null;

export const store = new Store({ storage: openStorage(), wrap: Vue.reactive, channel });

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
