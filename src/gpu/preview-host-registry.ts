import type { GpuTexture } from './types';
import { resolveTextureReadback } from './types';
import { textureGateway } from './texture-gateway';
import { nodePreviewReadbackSize } from './preview-readback-size';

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
  onCanvasReplaced?: (next: HTMLCanvasElement, prev: HTMLCanvasElement) => void;
};

const hosts = new Map<string, PreviewHost>();
const webGpuBoundCanvases = new WeakSet<HTMLCanvasElement>();
let microtaskFlushScheduled = false;
let webglSerialChain: Promise<void> = Promise.resolve();
let sizeGetter: () => number = () => 512;

/** Replace a canvas permanently bound to a 'webgpu' context with a fresh 2D-capable element. */
function ensure2dCanvasForHost(host: PreviewHost): HTMLCanvasElement {
  const current = host.canvas;
  if (!webGpuBoundCanvases.has(current)) return current;
  textureGateway.unconfigureDisplayCanvas?.(current);
  const replacement = document.createElement('canvas');
  replacement.style.cssText = current.style.cssText;
  replacement.className = current.className;
  current.replaceWith(replacement);
  host.canvas = replacement;
  host.configuredWebGpu = false;
  host.onCanvasReplaced?.(replacement, current);
  return replacement;
}

/** Cap simultaneous WebGPU preview swapchain VRAM (~double-buffered RGBA8). */
const MAX_PREVIEW_SWAPCHAIN_BYTES = 512 * 1024 * 1024;

export function configurePreviewHostSizeGetter(getter: () => number): void {
  sizeGetter = getter;
}

function isCanvasInViewport(canvas: HTMLCanvasElement): boolean {
  const rect = canvas.getBoundingClientRect();
  if (rect.width <= 0 || rect.height <= 0) return false;
  const vw = window.innerWidth || document.documentElement.clientWidth || 1280;
  const vh = window.innerHeight || document.documentElement.clientHeight || 720;
  return rect.bottom > 0 && rect.right > 0 && rect.top < vh && rect.left < vw;
}

export function registerPreviewHost(
  control: PreviewHostControl,
  canvas: HTMLCanvasElement,
  onCanvasReplaced?: (next: HTMLCanvasElement, prev: HTMLCanvasElement) => void
): PreviewHost {
  const host: PreviewHost = {
    control,
    canvas,
    visible: null,
    needsPresent: true,
    configuredWebGpu: false,
    lastSize: 0,
    onCanvasReplaced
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
    host.control.texture = null;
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
    const size = nodePreviewReadbackSize(sizeGetter());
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
    // Prefer keeping already-WebGPU-configured canvases in the direct swapchain slice:
    // a canvas bound to a 'webgpu' context can never return a 2D context for overflow blit.
    const sortedDirty = [...dirty].sort(
      (a, b) => Number(b.configuredWebGpu) - Number(a.configuredWebGpu)
    );
    const activeCanvases = sortedDirty.slice(0, maxDirectSwapchains);
    const overflow = sortedDirty.slice(maxDirectSwapchains);

    const textures = activeCanvases.map((host) => host.control.texture as GpuTexture);
    const reuse = activeCanvases.map((host) => host.canvas);
    await textureGateway.texturesToDisplayCanvases(textures, size, size, reuse, { wait: false });
    for (const host of activeCanvases) {
      if (hosts.get(host.control.id) !== host || host.control.texture === null) continue;
      webGpuBoundCanvases.add(host.canvas);
      host.configuredWebGpu = true;
      host.needsPresent = false;
      host.lastSize = size;
    }

    if (overflow.length > 0 && textureGateway.texturesToCanvases) {
      const overflowTextures = overflow.map((host) => host.control.texture as GpuTexture);
      const canvases = await textureGateway.texturesToCanvases(overflowTextures, size, size);
      overflow.forEach((host, i) => {
        if (hosts.get(host.control.id) !== host || host.control.texture === null) return;
        const src = canvases[i];
        if (!src) return;
        const dst = ensure2dCanvasForHost(host);
        if (dst.width !== size) dst.width = size;
        if (dst.height !== size) dst.height = size;
        const ctx = dst.getContext('2d');
        if (!ctx) return;
        ctx.drawImage(src, 0, 0);
        host.needsPresent = false;
        host.lastSize = size;
      });
    }
    return;
  }

  webglSerialChain = webglSerialChain
    .catch(() => undefined)
    .then(async () => {
      for (const host of dirty) {
        if (hosts.get(host.control.id) !== host) continue;
        const texture = host.control.texture;
        if (!texture) continue;
        const dst = host.canvas;
        const src = await resolveTextureReadback(
          textureGateway.textureToCanvas(texture, size, size, dst)
        );
        if (hosts.get(host.control.id) !== host || host.control.texture !== texture) continue;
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
