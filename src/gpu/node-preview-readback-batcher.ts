import type { GpuTexture } from './types';
import { textureHandleId } from './texture-handle-id';
import { readTexturesToCanvasElements } from './readback-registry';
import { nodePreviewReadbackSize } from './preview-readback-size';
import { getAuthoringTextureSize } from '../store';

type BatchRow = {
  texture: GpuTexture;
  listeners: Array<(canvas: HTMLCanvasElement) => void>;
};

const pending = new Map<string, BatchRow>();
let flushScheduled = false;
let flushInFlight: Promise<void> | null = null;

function cloneCanvas(src: HTMLCanvasElement): HTMLCanvasElement {
  const copy = document.createElement('canvas');
  copy.width = src.width;
  copy.height = src.height;
  const ctx = copy.getContext('2d');
  if (ctx) ctx.drawImage(src, 0, 0);
  return copy;
}

/** Queue one GPU→canvas readback for a node preview; dedupes by texture per flush. */
export function scheduleNodePreviewReadback(
  texture: GpuTexture,
  onCanvas: (canvas: HTMLCanvasElement) => void
): void {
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
  if (flushScheduled) return;
  flushScheduled = true;
  queueMicrotask(() => {
    flushScheduled = false;
    void flushNodePreviewReadbacks();
  });
}

export async function flushNodePreviewReadbacks(): Promise<void> {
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
      const src = canvases[index]!;
      const clone = row.listeners.length > 1;
      for (const listener of row.listeners) {
        listener(clone ? cloneCanvas(src) : src);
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
}

export function resetNodePreviewBatcherForTests(): void {
  invalidateNodePreviewReadbacks();
  flushInFlight = null;
}