import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  disposeTexture: vi.fn(),
  disposeTextures: vi.fn(),
  clearReadbackRegistry: vi.fn()
}));

vi.mock('../../src/gpu/texture-gateway', () => ({
  textureGateway: {
    disposeTexture: mocks.disposeTexture,
    disposeTextures: mocks.disposeTextures
  }
}));

vi.mock('../../src/gpu/readback-registry', () => ({
  clearReadbackRegistry: mocks.clearReadbackRegistry
}));

import {
  clearLifecycleTracking,
  commitNodeOutput,
  disposeAllTrackedTextures,
  flushPendingTextureDisposals
} from '../../src/gpu/texture-lifecycle';

describe('texture-lifecycle', () => {
  beforeEach(() => {
    mocks.disposeTexture.mockClear();
    mocks.disposeTextures.mockClear();
    mocks.clearReadbackRegistry.mockClear();
    clearLifecycleTracking();
  });

  it('defers dispose until flush after replace', () => {
    const a = { tag: 'a' };
    const b = { tag: 'b' };
    commitNodeOutput('node-1', a);
    commitNodeOutput('node-1', b);
    expect(mocks.disposeTexture).not.toHaveBeenCalled();
    flushPendingTextureDisposals();
    expect(mocks.disposeTexture).toHaveBeenCalledWith(a);
    expect(mocks.disposeTexture).toHaveBeenCalledTimes(1);
  });

  it('cold dispose clears pool and readback registry', () => {
    commitNodeOutput('n', { tag: 'x' });
    disposeAllTrackedTextures();
    expect(mocks.disposeTextures).toHaveBeenCalledTimes(1);
    expect(mocks.clearReadbackRegistry).toHaveBeenCalledTimes(1);
  });
});
