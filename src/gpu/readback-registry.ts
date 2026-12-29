import type { GpuTexture } from './types';
import { resolveTextureReadback } from './types';
import { textureGateway } from './texture-gateway';
import { textureHandleId } from './texture-handle-id';
import {
  isGpuPresentCoalescing,
  queueGpuPresentBatch
} from './pipeline-gpu-present';

type CacheKey = string;

type CacheEntry = {
  promise: Promise<HTMLCanvasElement>;
};

const cache = new Map<CacheKey, CacheEntry>();
const presentUiCanvases = new Map<CacheKey, HTMLCanvasElement>();

function makeKey(texture: GpuTexture, width: number, height: number): CacheKey {
  return `${textureHandleId(texture)}|${width}x${height}`;
}

function storeCache(texture: GpuTexture, width: number, height: number, canvas: HTMLCanvasElement) {
  const key = makeKey(texture, width, height);
  cache.set(key, { promise: Promise.resolve(canvas) });
}

async function presentGpuTextures(
  textures: GpuTexture[],
  width: number,
  height: number,
  reuse: Array<HTMLCanvasElement | null | undefined>
): Promise<HTMLCanvasElement[]> {
  const presentFn = textureGateway.texturesToDisplayCanvases;
  if (!presentFn) {
    throw new Error('WebGPU present path is unavailable on current texture gateway');
  }
  const canvases = await presentFn(
    textures,
    width,
    height,
    reuse,
    { wait: false }
  );
  await textureGateway.waitForGpuPresentation?.();
  return canvases;
}

function shouldUseGpuPresentPath(): boolean {
  return (
    textureGateway.getBackendKind() === 'webgpu' &&
    typeof textureGateway.texturesToDisplayCanvases === 'function'
  );
}

export function clearReadbackRegistry(): void {
  cache.clear();
  presentUiCanvases.clear();
}

/** Full-res UI canvases — WebGPU present (no CPU map); WebGL uses canvas blit + cache. */
export async function readTexturesToCanvasElements(
  textures: GpuTexture[],
  width: number,
  height: number
): Promise<HTMLCanvasElement[]> {
  if (shouldUseGpuPresentPath()) {
    const reuse = textures.map((texture) => presentUiCanvases.get(makeKey(texture, width, height)) ?? null);
    const canvases = isGpuPresentCoalescing()
      ? await queueGpuPresentBatch(textures, width, height, reuse)
      : await presentGpuTextures(textures, width, height, reuse);
    textures.forEach((texture, index) => {
      const canvas = canvases[index];
      if (canvas) {
        presentUiCanvases.set(makeKey(texture, width, height), canvas);
      }
    });
    return canvases;
  }

  const pending: { index: number; texture: GpuTexture }[] = [];
  const results: HTMLCanvasElement[] = new Array(textures.length);

  for (let index = 0; index < textures.length; index++) {
    const texture = textures[index];
    if (!texture) continue;
    const hit = cache.get(makeKey(texture, width, height));
    if (hit) {
      results[index] = await hit.promise;
    } else {
      pending.push({ index, texture });
    }
  }

  if (pending.length === 0) return results;

  let canvases: HTMLCanvasElement[];
  if (textureGateway.texturesToCanvases && pending.length > 1) {
    canvases = await textureGateway.texturesToCanvases(
      pending.map((row) => row.texture),
      width,
      height
    );
  } else {
    // WebGL shares one context — parallel textureToCanvas races (black node previews).
    canvases = [];
    for (const row of pending) {
      canvases.push(await readTextureToCanvasElement(row.texture, width, height));
    }
  }

  pending.forEach((row, i) => {
    const canvas = canvases[i];
    if (!canvas) return;
    storeCache(row.texture, width, height, canvas);
    results[row.index] = canvas;
  });

  return results;
}

/** Explicit CPU readback (export) — always mapAsync on WebGPU. */
export async function readTextureToCanvasElementReadback(
  texture: GpuTexture,
  width: number,
  height: number
): Promise<HTMLCanvasElement> {
  const key = makeKey(texture, width, height);
  const hit = cache.get(key);
  if (hit) return hit.promise;

  const promise = textureGateway.texturesToCanvasesReadback
    ? textureGateway.texturesToCanvasesReadback([texture], width, height).then((rows) => {
        const first = rows[0];
        if (!first) throw new Error('Readback returned no canvas');
        return first;
      })
    : resolveTextureReadback(textureGateway.textureToCanvas(texture, width, height));
  cache.set(key, { promise });
  return promise;
}

export function readTextureToCanvasElement(
  texture: GpuTexture,
  width: number,
  height: number
): Promise<HTMLCanvasElement> {
  if (shouldUseGpuPresentPath()) {
    return readTexturesToCanvasElements([texture], width, height).then((rows) => {
      const first = rows[0];
      if (!first) throw new Error('WebGPU present returned no canvas');
      return first;
    });
  }
  return readTextureToCanvasElementReadback(texture, width, height);
}

/**
 * 3D viewport (Three.js WebGL) needs 2D/CPU-backed canvases.
 * WebGPU display canvases (`webgpu` context) are not valid `CanvasTexture` sources for WebGL.
 */
export async function readTexturesToCanvasElementsForMaterialViewport(
  textures: GpuTexture[],
  width: number,
  height: number
): Promise<HTMLCanvasElement[]> {
  if (
    textureGateway.getBackendKind() === 'webgpu' &&
    textureGateway.texturesToCanvasesReadback
  ) {
    return textureGateway.texturesToCanvasesReadback(textures, width, height);
  }
  return readTexturesToCanvasElements(textures, width, height);
}

export function resetReadbackRegistryForTests(): void {
  cache.clear();
  presentUiCanvases.clear();
}