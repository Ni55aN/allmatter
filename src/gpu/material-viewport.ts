import type { GpuTexture } from './types';
import type { MaterialMapSlot, MaterialMaps } from './material-maps-state';

export type MaterialGpuMaps = Record<MaterialMapSlot, GpuTexture>;

export type MaterialViewportUpdate =
  | { mode: 'canvas'; maps: MaterialMaps }
  | { mode: 'gpu'; maps: MaterialGpuMaps };

export function isCanvasMaterialViewport(
  update: MaterialViewportUpdate
): update is { mode: 'canvas'; maps: MaterialMaps } {
  return update.mode === 'canvas';
}
