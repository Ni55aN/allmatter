import { describe, expect, it } from 'vitest';
import {
  BUILTIN_TEMPLATES,
  getBuiltinTemplate,
  getDefaultBuiltinTemplate
} from '../../src/projects/builtin-templates';

describe('builtin-templates', () => {
  it('exposes guide and stress starters', () => {
    expect(BUILTIN_TEMPLATES.length).toBeGreaterThanOrEqual(2);
    expect(getBuiltinTemplate('guide')).toBeDefined();
    expect(getDefaultBuiltinTemplate().id).toBe('guide');
    expect(Object.keys(getDefaultBuiltinTemplate().modules)).toContain('index');
  });

  it('stress template has at least 50 nodes on the index module', () => {
    const stress = getBuiltinTemplate('stress-test');
    expect(stress).toBeDefined();
    const index = stress!.modules.index as { nodes: unknown[] };
    expect(index.nodes.length).toBeGreaterThanOrEqual(50);
  });
});