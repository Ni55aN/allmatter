import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  readTexturesToCanvasElements: vi.fn(async (textures: unknown[]) =>
    textures.map(() => document.createElement('canvas'))
  )
}));

vi.mock('../../src/gpu/readback-registry', () => ({
  readTexturesToCanvasElements: mocks.readTexturesToCanvasElements,
  readTexturesToCanvasElementsForMaterialViewport: mocks.readTexturesToCanvasElements
}));

vi.mock('../../src/gpu/texture-gateway', () => ({
  textureGateway: {
    createEmptyTexture: (preset: string) => ({ preset })
  }
}));

import {
  resetMaterialMapsState,
  resolveMaterialMaps
} from '../../src/gpu/material-maps-state';

describe('material-maps-state (A4)', () => {
  beforeEach(() => {
    resetMaterialMapsState();
    mocks.readTexturesToCanvasElements.mockClear();
  });

  it('skips readback when slot signature is unchanged', async () => {
    const diffuse = { id: 'd1' };
    const first = await resolveMaterialMaps(
      [{ slot: 'diffuse', texture: diffuse }],
      64,
      64
    );
    const second = await resolveMaterialMaps(
      [{ slot: 'diffuse', texture: diffuse }],
      64,
      64
    );
    expect(mocks.readTexturesToCanvasElements).toHaveBeenCalledTimes(1);
    expect(second.diffuse).toBe(first.diffuse);
  });
});