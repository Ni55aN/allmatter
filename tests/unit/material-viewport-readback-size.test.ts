import { describe, expect, it } from 'vitest';
import { materialViewportReadbackSize } from '../../src/gpu/material-viewport-readback-size';

describe('materialViewportReadbackSize', () => {
  it('matches authoring texture size on every backend', () => {
    expect(materialViewportReadbackSize(512, 'webgpu')).toBe(512);
    expect(materialViewportReadbackSize(2048, 'webgpu')).toBe(2048);
    expect(materialViewportReadbackSize(2048, 'webgl2')).toBe(2048);
  });
});