import { describe, expect, it } from 'vitest';
import { nodePreviewReadbackSize } from '../../src/gpu/preview-readback-size';

describe('nodePreviewReadbackSize', () => {
  it('matches authoring texture size exactly', () => {
    expect(nodePreviewReadbackSize(512)).toBe(512);
    expect(nodePreviewReadbackSize(2048)).toBe(2048);
  });
});