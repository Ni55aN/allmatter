import type { GpuTexture } from './types';
import { textureGateway } from './texture-gateway';

type Segment = {
  offset: number;
  length: number;
  resolve: (canvases: HTMLCanvasElement[]) => void;
  reject: (error: unknown) => void;
};

type CoalesceQueue = {
  width: number;
  height: number;
  textures: GpuTexture[];
  reuse: Array<HTMLCanvasElement | null | undefined>;
  segments: Segment[];
};

let coalesceDepth = 0;
let queue: CoalesceQueue | null = null;

function shouldUseGpuPresent(): boolean {
  return (
    textureGateway.getBackendKind() === 'webgpu' &&
    typeof textureGateway.texturesToDisplayCanvases === 'function'
  );
}

/** During texture pipeline pass — batch WebGPU present into one submit. */
export function beginGpuPresentCoalesce(): void {
  if (!shouldUseGpuPresent()) return;
  coalesceDepth += 1;
}

export function endGpuPresentCoalesce(): void {
  if (coalesceDepth > 0) coalesceDepth -= 1;
}

export function isGpuPresentCoalescing(): boolean {
  return coalesceDepth > 0 && shouldUseGpuPresent();
}

export function queueGpuPresentBatch(
  textures: GpuTexture[],
  width: number,
  height: number,
  reuse: Array<HTMLCanvasElement | null | undefined>
): Promise<HTMLCanvasElement[]> {
  return new Promise((resolve, reject) => {
    if (!queue) {
      queue = { width, height, textures: [], reuse: [], segments: [] };
    } else if (queue.width !== width || queue.height !== height) {
      reject(new Error('GPU present coalesce size mismatch'));
      return;
    }
    const offset = queue.textures.length;
    queue.textures.push(...textures);
    queue.reuse.push(...reuse);
    queue.segments.push({
      offset,
      length: textures.length,
      resolve,
      reject
    });
  });
}

/** One GPU submit + one queue wait for all queued presents. */
export async function flushGpuPresentCoalesce(): Promise<void> {
  const batch = queue;
  queue = null;
  if (!batch || batch.textures.length === 0) return;

  const presentFn = textureGateway.texturesToDisplayCanvases;
  if (!presentFn) return;

  try {
    const canvases = await presentFn(
      batch.textures,
      batch.width,
      batch.height,
      batch.reuse,
      { wait: false }
    );
    await textureGateway.waitForGpuPresentation?.();
    for (const segment of batch.segments) {
      segment.resolve(canvases.slice(segment.offset, segment.offset + segment.length));
    }
  } catch (error) {
    for (const segment of batch.segments) segment.reject(error);
    throw error;
  }
}

export function resetGpuPresentCoalesceForTests(): void {
  coalesceDepth = 0;
  queue = null;
}