import type { GpuTexture } from './types';

const handleIds = new WeakMap<object, number>();
let nextHandleId = 0;

/** Stable per-handle identity (native GPU objects stringify as `[object Object]`). */
export function textureHandleId(texture: GpuTexture): string {
  if (texture !== null && typeof texture === 'object') {
    let id = handleIds.get(texture);
    if (id === undefined) {
      id = ++nextHandleId;
      handleIds.set(texture, id);
    }
    return `tex:${id}`;
  }
  return `unknown:${String(texture)}`;
}