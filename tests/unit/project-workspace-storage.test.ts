import { describe, expect, it, beforeEach } from 'vitest';
import {
  WORKSPACE_STORAGE_KEY,
  clearStoredWorkspace,
  isStoredWorkspace,
  readStoredWorkspace,
  writeStoredWorkspace
} from '../../src/project-workspace-storage';

describe('project-workspace-storage', () => {
  beforeEach(() => {
    localStorage.clear();
  });

  it('round-trips module graphs', () => {
    const modules = {
      index: { nodes: [{ id: '1', name: 'Circle texture', data: {} }], connections: [] }
    };
    writeStoredWorkspace(modules);
    expect(readStoredWorkspace()).toEqual(modules);
  });

  it('rejects invalid payloads', () => {
    localStorage.setItem(WORKSPACE_STORAGE_KEY, JSON.stringify({ version: 1, modules: {} }));
    expect(readStoredWorkspace()).toBeNull();
    expect(localStorage.getItem(WORKSPACE_STORAGE_KEY)).toBeNull();
  });

  it('clear removes storage', () => {
    writeStoredWorkspace({ index: { nodes: [], connections: [] } });
    clearStoredWorkspace();
    expect(readStoredWorkspace()).toBeNull();
  });

  it('validates stored workspace shape', () => {
    expect(isStoredWorkspace({ version: 1, modules: { x: { nodes: [], connections: [] } } })).toBe(true);
    expect(isStoredWorkspace({ version: 2, modules: {} })).toBe(false);
  });
});