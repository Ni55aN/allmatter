import { ClassicPreset, NodeEditor } from 'rete';
import { describe, expect, it, vi } from 'vitest';
import type { Schemes } from '../../src/editor/di-container';
import {
  clearModuleExecCache,
  clearModuleRuntimeCacheForTests,
  getCachedModuleExec,
  getOrCompileModule,
  moduleExecSignature,
  moduleRevision,
  setCachedModuleExec
} from '../../src/editor/module-runtime-cache';

describe('module-runtime-cache (A5)', () => {
  it('reuses compiled graph for the same revision', async () => {
    clearModuleRuntimeCacheForTests();
    const apply = vi.fn(async (editor: NodeEditor<Schemes>) => {
      await editor.addNode(new ClassicPreset.Node('noop'));
    });
  const rev = moduleRevision('mods/foo.json', { nodes: [] });
    const a = await getOrCompileModule('mods/foo.json', rev, apply);
    const b = await getOrCompileModule('mods/foo.json', rev, apply);
    expect(apply).toHaveBeenCalledTimes(1);
    expect(a.editor).toBe(b.editor);
  });

  it('clearModuleExecCache drops memoized exec outputs', () => {
    clearModuleRuntimeCacheForTests();
    const sig = moduleExecSignature({ x: [1] }, 'controls');
    setCachedModuleExec('mods/foo.json', sig, { out: 1 });
    clearModuleExecCache();
    expect(getCachedModuleExec('mods/foo.json', sig)).toBeNull();
  });

  it('stores exec results by signature', () => {
    clearModuleRuntimeCacheForTests();
    const sig = moduleExecSignature({ x: [1] }, 'controls');
    setCachedModuleExec('mods/foo.json', sig, { out: 1 });
    expect(getCachedModuleExec('mods/foo.json', sig)).toEqual({ out: 1 });
    expect(getCachedModuleExec('mods/foo.json', 'other')).toBeNull();
  });
});