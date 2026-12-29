// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore — local file: dependency points at texturity source
import * as Texturity from 'texturity.js';
import type { TexturePort } from './texture-port';
import type {
  EmptyTexturePreset,
  GpuBackendKind,
  GpuTexture,
  TextureCanvasConstructor,
  TextureCanvas,
  TextureReadback
} from './types';

export type { GpuTexture, GpuBackendKind, TextureReadback, EmptyTexturePreset, TextureCanvas } from './types';
export { resolveTextureReadback } from './types';
export type { TexturePort } from './texture-port';

function normalizeBackendKind(api: string): GpuBackendKind {
  if (api === 'webgpu') return 'webgpu';
  if (api === 'webgl2') return 'webgl2';
  return 'webgl';
}

export function createTexturityTextureGateway(): TexturePort {
  const Canvas = Texturity.Canvas as TextureCanvasConstructor;

  return {
    async init(kind) {
      await Texturity.init(kind);
      return normalizeBackendKind(Texturity.getBackendKind());
    },
    getBackendKind() {
      return normalizeBackendKind(Texturity.getBackendKind());
    },
    clearCache() {
      Texturity.clearCache();
    },
    disposeTextures() {
      Texturity.disposeTextures();
    },
    disposeTexture(texture: GpuTexture) {
      Texturity.disposeTexture(texture);
    },
    hasActiveResources() {
      const fn = (Texturity as { hasActiveResources?: () => boolean }).hasActiveResources;
      return typeof fn === 'function' ? fn() : false;
    },
    beginGpuBatch() {
      const fn = (Texturity as { beginGpuBatch?: () => void }).beginGpuBatch;
      if (typeof fn === 'function') fn();
    },
    flushGpuBatch() {
      const fn = (Texturity as { flushGpuBatch?: () => void }).flushGpuBatch;
      if (typeof fn === 'function') fn();
    },
    endGpuBatch() {
      const fn = (Texturity as { endGpuBatch?: () => void }).endGpuBatch;
      if (typeof fn === 'function') fn();
    },
    flushPendingGpuDestroys() {
      const fn = (Texturity as { flushPendingGpuDestroys?: () => void }).flushPendingGpuDestroys;
      if (typeof fn === 'function') fn();
    },
    unconfigureDisplayCanvas(canvas: HTMLCanvasElement) {
      const fn = (Texturity as { unconfigureDisplayCanvas?: (c: HTMLCanvasElement) => void })
        .unconfigureDisplayCanvas;
      if (typeof fn === 'function') fn(canvas);
    },
    onDeviceLost(listener) {
      const fn = (Texturity as {
        onDeviceLost?: (cb: (info: { reason?: string; message?: string }) => void) => () => void;
      }).onDeviceLost;
      return typeof fn === 'function' ? fn(listener) : () => undefined;
    },
    isTexture(value): value is GpuTexture {
      return Texturity.isTexture(value);
    },
    createEmptyTexture(preset: EmptyTexturePreset) {
      return Texturity.createEmptyTexture(preset);
    },
    textureToCanvas(texture, width, height, targetCanvas): TextureReadback {
      return Texturity.textureToCanvas(texture, width, height, targetCanvas);
    },
    texturesToCanvases(textures, width, height, options?: { forceDraw?: boolean }) {
      return Texturity.texturesToCanvases(textures, width, height, options);
    },
    texturesToDisplayCanvases(textures, width, height, reuseCanvases, options) {
      return Texturity.texturesToDisplayCanvases(textures, width, height, reuseCanvases, options);
    },
    presentRepeatedTexture(texture, targetCanvas, width, height, panX = 0, panY = 0, scale = 1) {
      const fn = (Texturity as {
        presentRepeatedTexture?: (
          t: GpuTexture,
          c: HTMLCanvasElement,
          w: number,
          h: number,
          px?: number,
          py?: number,
          s?: number
        ) => boolean;
      }).presentRepeatedTexture;
      return typeof fn === 'function' ? fn(texture, targetCanvas, width, height, panX, panY, scale) : false;
    },
    waitForGpuPresentation() {
      return Texturity.waitForGpuPresentation();
    },
    texturesToCanvasesReadback(textures, width, height) {
      return Texturity.texturesToCanvases(textures, width, height);
    },
    releaseCanvas(canvas: TextureCanvas) {
      Texturity.releaseCanvas(canvas);
    },
    getWebGPUDevice() {
      const fn = (Texturity as { getWebGPUDevice?: () => GPUDevice | null }).getWebGPUDevice;
      return typeof fn === 'function' ? fn() : null;
    },
    unwrapWebGPUTexture(texture: GpuTexture) {
      return (Texturity as { unwrapWebGPUTexture: (t: GpuTexture) => GPUTexture }).unwrapWebGPUTexture(
        texture
      );
    },
    readWebGPUTextureSize(texture: GpuTexture) {
      return (Texturity as {
        readWebGPUTextureSize: (t: GpuTexture) => { width: number; height: number };
      }).readWebGPUTextureSize(texture);
    },
    Canvas
  };
}

export const textureGateway = createTexturityTextureGateway();