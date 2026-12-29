import { describe, expect, it } from 'vitest';
import {
  GPU_BACKEND_STORAGE_KEY,
  readStoredGpuBackend,
  writeStoredGpuBackend
} from '../../src/gpu/gpu-backend-preference';

describe('gpu-backend-preference', () => {
  it('defaults to webgl2 when storage is empty', () => {
    expect(readStoredGpuBackend()).toBe('webgl2');
  });

  it('round-trips webgl2 and webgpu', () => {
    writeStoredGpuBackend('webgpu');
    expect(localStorage.getItem(GPU_BACKEND_STORAGE_KEY)).toBe('webgpu');
    expect(readStoredGpuBackend()).toBe('webgpu');

    writeStoredGpuBackend('webgl2');
    expect(readStoredGpuBackend()).toBe('webgl2');
  });

  it('ignores unknown stored values', () => {
    localStorage.setItem(GPU_BACKEND_STORAGE_KEY, 'webgl');
    expect(readStoredGpuBackend()).toBe('webgl2');
  });
});