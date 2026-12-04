type TextureSizeListener = () => void;

const textureSizeListeners = new Set<TextureSizeListener>();

export const legacyStore = {
  textureSize: 512
};

/** Texture size slider (`2**n` px) — processing and all readbacks use this value. */
export function getAuthoringTextureSize(): number {
  return legacyStore.textureSize;
}

export function subscribeAuthoringTextureSize(listener: TextureSizeListener): () => void {
  textureSizeListeners.add(listener);
  return () => textureSizeListeners.delete(listener);
}

export function setAuthoringTextureSize(size: number): void {
  if (legacyStore.textureSize === size) return;
  legacyStore.textureSize = size;
  for (const listener of textureSizeListeners) listener();
}