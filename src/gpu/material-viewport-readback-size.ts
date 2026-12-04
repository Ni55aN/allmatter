import type { GpuBackendKind } from './types';
import { authoringReadbackSize } from './preview-readback-size';

/**
 * Material maps for the 3D viewport use the same readback size as node previews.
 * @see docs/quality/node-preview-readback.md
 */
export function materialViewportReadbackSize(
  textureSize: number,
  _backend?: GpuBackendKind
): number {
  return authoringReadbackSize(textureSize);
}