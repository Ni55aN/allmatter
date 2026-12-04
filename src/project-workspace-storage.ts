/** Last opened graph (all modules) — survives full page reload in the same browser. */

export const WORKSPACE_STORAGE_KEY = 'allmatter.workspace';
const WORKSPACE_VERSION = 1;

export type StoredWorkspace = {
  version: typeof WORKSPACE_VERSION;
  modules: Record<string, unknown>;
};

function isModuleGraph(value: unknown): value is { nodes: unknown[]; connections: unknown[] } {
  if (!value || typeof value !== 'object') return false;
  const row = value as { nodes?: unknown; connections?: unknown };
  return Array.isArray(row.nodes) && Array.isArray(row.connections);
}

export function isStoredWorkspace(value: unknown): value is StoredWorkspace {
  if (!value || typeof value !== 'object') return false;
  const row = value as StoredWorkspace;
  if (row.version !== WORKSPACE_VERSION) return false;
  if (!row.modules || typeof row.modules !== 'object') return false;
  const names = Object.keys(row.modules);
  if (names.length === 0) return false;
  return names.every((name) => isModuleGraph(row.modules[name]));
}

export function readStoredWorkspace(): Record<string, unknown> | null {
  try {
    const raw = localStorage.getItem(WORKSPACE_STORAGE_KEY);
    if (!raw) return null;
    const parsed: unknown = JSON.parse(raw);
    if (!isStoredWorkspace(parsed)) {
      localStorage.removeItem(WORKSPACE_STORAGE_KEY);
      return null;
    }
    return parsed.modules;
  } catch {
    return null;
  }
}

export function writeStoredWorkspace(modules: Record<string, unknown>): void {
  try {
    if (Object.keys(modules).length === 0) {
      localStorage.removeItem(WORKSPACE_STORAGE_KEY);
      return;
    }
    const payload: StoredWorkspace = {
      version: WORKSPACE_VERSION,
      modules
    };
    localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify(payload));
  } catch {
    /* quota / private mode */
  }
}

export function clearStoredWorkspace(): void {
  try {
    localStorage.removeItem(WORKSPACE_STORAGE_KEY);
  } catch {
    /* ignore */
  }
}