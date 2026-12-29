import type { GpuTexture } from './types';
import { textureHandleId } from './texture-handle-id';
import {
  readTextureToCanvasElement,
  readTexturesToCanvasElements
} from './readback-registry';
import { nodePreviewReadbackSize } from './preview-readback-size';
import { getAuthoringTextureSize } from '../store';
import { textureGateway } from './texture-gateway';

type BatchRow = {
  texture: GpuTexture;
  listeners: Array<(canvas: HTMLCanvasElement) => void>;
};

const pending = new Map<string, BatchRow>();
let flushScheduled = false;
let flushInFlight: Promise<void> | null = null;

/** WebGL2 shares one GL context — readbacks must not overlap (batch or parallel). */
let webglSerialReadbacks: Promise<void> = Promise.resolve();

function cloneCanvas(src: HTMLCanvasElement): HTMLCanvasElement {
  const copy = document.createElement('canvas');
  copy.width = src.width;
  copy.height = src.height;
  const ctx = copy.getContext('2d');
  if (ctx) ctx.drawImage(src, 0, 0);
  return copy;
}

function scheduleWebGlPreviewReadback(
  texture: GpuTexture,
  onCanvas: (canvas: HTMLCanvasElement) => void
): void {
  const size = nodePreviewReadbackSize(getAuthoringTextureSize());
  webglSerialReadbacks = webglSerialReadbacks.then(async () => {
    const canvas = await readTextureToCanvasElement(texture, size, size);
    onCanvas(cloneCanvas(canvas));
  });
}

/** Queue one GPU→canvas readback for a node preview; dedupes by texture per flush (WebGPU). */
export function scheduleNodePreviewReadback(
  texture: GpuTexture,
  onCanvas: (canvas: HTMLCanvasElement) => void
): void {
  if (textureGateway.getBackendKind() !== 'webgpu') {
    scheduleWebGlPreviewReadback(texture, onCanvas);
    return;
  }

  const key = textureHandleId(texture);
  let row = pending.get(key);
  if (!row) {
    row = { texture, listeners: [] };
    pending.set(key, row);
  }
  row.listeners.push(onCanvas);
  requestNodePreviewFlush();
}

export function requestNodePreviewFlush(): void {
  if (textureGateway.getBackendKind() !== 'webgpu') return;
  if (flushScheduled) return;
  flushScheduled = true;
  queueMicrotask(() => {
    flushScheduled = false;
    void flushNodePreviewReadbacks();
  });
}

export async function flushNodePreviewReadbacks(): Promise<void> {
  if (textureGateway.getBackendKind() !== 'webgpu') {
    await webglSerialReadbacks;
    return;
  }

  if (pending.size === 0) return;
  if (flushInFlight) {
    await flushInFlight;
    if (pending.size === 0) return;
  }

  const batch = [...pending.values()];
  pending.clear();

  const size = nodePreviewReadbackSize(getAuthoringTextureSize());
  const textures = batch.map((row) => row.texture);

  flushInFlight = (async () => {
    const canvases = await readTexturesToCanvasElements(textures, size, size);
    batch.forEach((row, index) => {
      const src = canvases[index];
      if (!src) return;
      for (const listener of row.listeners) {
        listener(cloneCanvas(src));
      }
    });
  })();

  try {
    await flushInFlight;
  } finally {
    flushInFlight = null;
  }
}

export function invalidateNodePreviewReadbacks(): void {
  pending.clear();
  flushScheduled = false;
  webglSerialReadbacks = Promise.resolve();
}

export function resetNodePreviewBatcherForTests(): void {
  invalidateNodePreviewReadbacks();
  flushInFlight = null;
}