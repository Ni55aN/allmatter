import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  readTexturesToCanvasElements: vi.fn(async (textures: unknown[]) =>
    textures.map(() => document.createElement('canvas'))
  )
}));

vi.mock('../../src/gpu/texture-gateway', () => ({
  textureGateway: { getBackendKind: () => 'webgpu' }
}));

vi.mock('../../src/gpu/readback-registry', () => ({
  readTexturesToCanvasElements: mocks.readTexturesToCanvasElements
}));

import {
  flushNodePreviewReadbacks,
  resetNodePreviewBatcherForTests,
  scheduleNodePreviewReadback
} from '../../src/gpu/node-preview-readback-batcher';

describe('node-preview-readback-batcher', () => {
  beforeEach(() => {
    resetNodePreviewBatcherForTests();
    mocks.readTexturesToCanvasElements.mockClear();
  });

  it('dedupes textures in one batch read', async () => {
    const tex = { id: 't1' };
    const a = vi.fn();
    const b = vi.fn();
    scheduleNodePreviewReadback(tex, a);
    scheduleNodePreviewReadback(tex, b);
    await flushNodePreviewReadbacks();
    expect(mocks.readTexturesToCanvasElements).toHaveBeenCalledTimes(1);
    expect(mocks.readTexturesToCanvasElements.mock.calls[0][0]).toHaveLength(1);
    expect(a).toHaveBeenCalled();
    expect(b).toHaveBeenCalled();
  });

  it('batches distinct textures in one call', async () => {
    scheduleNodePreviewReadback({ id: 'a' }, vi.fn());
    scheduleNodePreviewReadback({ id: 'b' }, vi.fn());
    await flushNodePreviewReadbacks();
    expect(mocks.readTexturesToCanvasElements).toHaveBeenCalledTimes(1);
    expect(mocks.readTexturesToCanvasElements.mock.calls[0][0]).toHaveLength(2);
  });
});