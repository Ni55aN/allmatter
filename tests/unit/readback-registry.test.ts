import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  textureToCanvas: vi.fn()
}));

vi.mock('../../src/gpu/texture-gateway', () => ({
  textureGateway: {
    getBackendKind: () => 'webgl2',
    textureToCanvas: mocks.textureToCanvas
  }
}));

import {
  readTextureToCanvasElement,
  resetReadbackRegistryForTests
} from '../../src/gpu/readback-registry';

describe('readback-registry (A2)', () => {
  beforeEach(() => {
    resetReadbackRegistryForTests();
    mocks.textureToCanvas.mockReset();
    mocks.textureToCanvas.mockReturnValue(
      Promise.resolve(document.createElement('canvas'))
    );
  });

  it('deduplicates readback for the same texture + size', async () => {
    const tex = { __texturityGpu: true, gpu: { label: 'demo' } };
    const [a, b] = await Promise.all([
      readTextureToCanvasElement(tex, 128, 128),
      readTextureToCanvasElement(tex, 128, 128)
    ]);
    expect(mocks.textureToCanvas).toHaveBeenCalledTimes(1);
    expect(a).toBe(b);
  });
});