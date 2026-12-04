import { describe, expect, it } from 'vitest';
import { textureHandleId } from '../../src/gpu/texture-handle-id';

describe('textureHandleId', () => {
  it('assigns distinct ids for different WebGL-like object handles', () => {
    const a = {} as unknown as import('../../src/gpu/types').GpuTexture;
    const b = {} as unknown as import('../../src/gpu/types').GpuTexture;
    expect(textureHandleId(a)).not.toBe(textureHandleId(b));
    expect(textureHandleId(a)).toBe(textureHandleId(a));
  });
});