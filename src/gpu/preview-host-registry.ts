import type { GpuTexture } from './types';
import { textureGateway } from './texture-gateway';
import { getAuthoringTextureSize } from '../store';
import { nodePreviewReadbackSize } from './preview-readback-size';
import { resolveTextureReadback } from './types';

export type PreviewHostControl = {
  id: string;
  texture: GpuTexture | null;
};

export type PreviewHost = {
  control: PreviewHostControl;
  canvas: HTMLCanvasElement;
  visible: boolean | null;
  needsPresent: boolean;
  configuredWebGpu: boolean;
  lastSize: number;
};

const hosts = new Map<string, PreviewHost>();
let microtaskFlushScheduled = false;
let webglSerialChain: Promise<void> = Promise.resolve();

/** D12: Cap simultaneous WebGPU preview swapchain VRAM (~double-buffered RGBA8). */
const MAX_PREVIEW_SWAPCHAIN_BYTES = 512 * 1024 * 1024;

function isCanvasInViewport(canvas: HTMLCanvasElement): boolean {
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  const vw = window.innerWidth || document.documentElement.clientWidth || 1280;
  const vh = window.innerHeight || document.documentElement.clientHeight || 720;
  return rect.bottom > 0 && rect.right > 0 && rect.top < vh && rect.left < vw;
}

export function registerPreviewHost(control: PreviewHostControl, canvas: HTMLCanvasElement): PreviewHost {
  const host: PreviewHost = {
    control,
    canvas,
    visible: null,
    needsPresent: true,
    configuredWebGpu: false,
    lastSize: 0
  };
  hosts.set(control.id, host);
  return host;
}

export function unregisterPreviewHost(controlId: string): void {
  const host = hosts.get(controlId);
  if (!host) return;
  if (host.configuredWebGpu) {
    textureGateway.unconfigureDisplayCanvas?.(host.canvas);
    host.configuredWebGpu = false;
  }
  hosts.delete(controlId);
}

export function markPreviewHostDirty(controlId: string): void {
  const host = hosts.get(controlId);
  if (host) {
    host.needsPresent = true;
  }
}

export function markAllPreviewHostsDirty(): void {
  for (const host of hosts.values()) {
    host.needsPresent = true;
  }
}

export function resetPreviewHosts(): void {
  for (const host of hosts.values()) {
    if (host.configuredWebGpu) {
      textureGateway.unconfigureDisplayCanvas?.(host.canvas);
      host.configuredWebGpu = false;
    }
    host.needsPresent = true;
    host.lastSize = 0;
  }
}

export function releaseOffscreenPreviewHost(host: PreviewHost): void {
  host.visible = false;
  if (host.configuredWebGpu && textureGateway.getBackendKind() === 'webgpu') {
    textureGateway.unconfigureDisplayCanvas?.(host.canvas);
    host.configuredWebGpu = false;
    host.needsPresent = true;
  }
}

export function scheduleOffPassPreviewPresent(): void {
  if (microtaskFlushScheduled) return;
  microtaskFlushScheduled = true;
  queueMicrotask(() => {
    microtaskFlushScheduled = false;
    const size = nodePreviewReadbackSize(getAuthoringTextureSize());
    void flushDirtyVisiblePreviews(size);
  });
}

function collectDirtyVisibleHosts(size: number): PreviewHost[] {
  const dirty: PreviewHost[] = [];
  for (const host of hosts.values()) {
    if (!host.control.texture) continue;
    if (!host.needsPresent && host.lastSize === size) continue;
    const visible = host.visible === null ? isCanvasInViewport(host.canvas) : host.visible;
    if (!visible) continue;
    dirty.push(host);
  }
  return dirty;
}

export async function flushDirtyVisiblePreviews(size: number): Promise<void> {
  const dirty = collectDirtyVisibleHosts(size);
  if (dirty.length === 0) return;

  const backend = textureGateway.getBackendKind();
  if (backend === 'webgpu' && textureGateway.texturesToDisplayCanvases) {
    const bytesPerSwapchain = size * size * 4 * 2;
    const maxDirectSwapchains = Math.max(
      1,
      Math.floor(MAX_PREVIEW_SWAPCHAIN_BYTES / Math.max(1, bytesPerSwapchain))
    );
    const activeCanvases = dirty.slice(0, maxDirectSwapchains);
    const overflow = dirty.slice(maxDirectSwapchains);

    const textures = activeCanvases.map((host) => host.control.texture as GpuTexture);
    const reuse = activeCanvases.map((host) => host.canvas);
    await textureGateway.texturesToDisplayCanvases(textures, size, size, reuse, { wait: false });
    for (const host of activeCanvases) {
      host.configuredWebGpu = true;
      host.needsPresent = false;
      host.lastSize = size;
    }

    // D12: Overflow beyond VRAM swapchain budget uses readback into 2D bitmap without downscaling.
    if (overflow.length > 0 && textureGateway.texturesToCanvasesReadback) {
      const overflowTextures = overflow.map((host) => host.control.texture as GpuTexture);
      const canvases = await textureGateway.texturesToCanvasesReadback(overflowTextures, size, size);
      overflow.forEach((host, i) => {
        const src = canvases[i];
        if (!src) return;
        const dst = host.canvas;
        if (dst.width !== size) dst.width = size;
        if (dst.height !== size) dst.height = size;
        const ctx = dst.getContext('2d');
        if (ctx) ctx.drawImage(src, 0, 0);
        host.needsPresent = false;
        host.lastSize = size;
      });
    }
    return;
  }

  // WebGL2 shares one global GL context: draw directly into host.canvas (zero temp canvas alloc).
  webglSerialChain = webglSerialChain.then(async () => {
    for (const host of dirty) {
      const texture = host.control.texture;
      if (!texture) continue;
      const dst = host.canvas;
      const src = await resolveTextureReadback(
        textureGateway.textureToCanvas(texture, size, size, dst)
      );
      if (src !== dst) {
        if (dst.width !== src.width) dst.width = src.width;
        if (dst.height !== src.height) dst.height = src.height;
        const ctx = dst.getContext('2d');
        if (ctx) ctx.drawImage(src, 0, 0);
      }
      host.needsPresent = false;
      host.lastSize = size;
    }
  });
  await webglSerialChain;
}
