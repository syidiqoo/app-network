import { parseProject } from './model';
import type { NettopoProject } from './types';

export const AUTOSAVE_KEY = 'nettopo.autosave.v1';

export type AutosaveEntry = {
  savedAt: number;
  project: NettopoProject;
  serverId: string | null;
};

function storage(): Storage | null {
  try {
    if (typeof window === 'undefined') return null;
    return window.localStorage;
  } catch {
    return null;
  }
}

export function readAutosave(): AutosaveEntry | null {
  const store = storage();
  if (!store) return null;
  try {
    const raw = store.getItem(AUTOSAVE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (typeof parsed !== 'object' || parsed === null) return null;
    const entry = parsed as { savedAt?: unknown; project?: unknown; serverId?: unknown };
    if (typeof entry.savedAt !== 'number' || !Number.isFinite(entry.savedAt)) return null;
    const serverId = typeof entry.serverId === 'string' && entry.serverId.length <= 128 ? entry.serverId : null;
    return { savedAt: entry.savedAt, project: parseProject(entry.project), serverId };
  } catch {
    try {
      store.removeItem(AUTOSAVE_KEY);
    } catch {
      // Storage can be unavailable in private modes; no autosave is the safe fallback.
    }
    return null;
  }
}

export function writeAutosave(project: NettopoProject, serverId: string | null = null): boolean {
  const store = storage();
  if (!store) return false;
  try {
    const entry: AutosaveEntry = { savedAt: Date.now(), project, serverId };
    store.setItem(AUTOSAVE_KEY, JSON.stringify(entry));
    return true;
  } catch {
    return false;
  }
}

export function clearAutosave(): void {
  const store = storage();
  if (!store) return;
  try {
    store.removeItem(AUTOSAVE_KEY);
  } catch {
    // Nothing else to do if the browser blocks storage.
  }
}
