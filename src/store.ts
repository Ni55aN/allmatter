export const legacyStore = {
  textureSize: 512
};

/** Texture size slider (`2**n` px) — processing and all readbacks use this value. */
export function getAuthoringTextureSize(): number {
  return legacyStore.textureSize;
}

export function setAuthoringTextureSize(size: number): void {
  if (!Number.isFinite(size) || size < 16) return;
  if (legacyStore.textureSize === size) return;
  legacyStore.textureSize = size;
}
