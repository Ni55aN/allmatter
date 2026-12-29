import type { GpuBackendKind } from './types';

export const GPU_BACKEND_STORAGE_KEY = 'allmatter.gpuBackend';

export function readStoredGpuBackend(): GpuBackendKind {
  try {
    const value = localStorage.getItem(GPU_BACKEND_STORAGE_KEY);
    if (value === 'webgpu' || value === 'webgl2') return value;
  } catch {
    /* private mode / blocked storage */
  }
  return 'webgl2';
}

export function writeStoredGpuBackend(kind: GpuBackendKind): void {
  try {
    localStorage.setItem(GPU_BACKEND_STORAGE_KEY, kind);
  } catch {
    /* ignore */
  }
}

export function isWebGpuAvailable(): boolean {
  return typeof navigator !== 'undefined' && Boolean((navigator as Navigator & { gpu?: unknown }).gpu);
}