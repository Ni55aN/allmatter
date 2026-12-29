import { Canvas as TexturityCanvas, runtime, textures, readback, present } from 'texturity.js';
import { webgpu } from 'texturity.js/webgpu';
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
export type {
  TexturePort,
  TextureRuntimePort,
  TextureReadbackPort,
  TexturePresentPort,
  WebGpuInteropPort
} from './texture-port';

function normalizeBackendKind(api: string): GpuBackendKind {
  if (api === 'webgpu') return 'webgpu';
  if (api === 'webgl2') return 'webgl2';
  return 'webgl';
}

export function createTexturityTextureGateway(): TexturePort {
  const Canvas = TexturityCanvas as TextureCanvasConstructor;

  return {
    async init(kind) {
      await runtime.init(kind);
      return normalizeBackendKind(runtime.getBackendKind());
    },
    getBackendKind() {
      return normalizeBackendKind(runtime.getBackendKind());
    },
    clearCache() {
      runtime.clearCache();
    },
    disposeTextures() {
      textures.disposeAll();
    },
    disposeTexture(texture: GpuTexture) {
      textures.dispose(texture);
    },
    hasActiveResources() {
      return textures.hasActive();
    },
    beginGpuBatch() {
      runtime.beginBatch();
    },
    flushGpuBatch() {
      runtime.flushBatch();
    },
    endGpuBatch() {
      runtime.endBatch();
    },
    flushPendingGpuDestroys() {
      webgpu.flushPendingDestroys();
    },
    unconfigureDisplayCanvas(canvas: HTMLCanvasElement) {
      webgpu.unconfigureCanvas(canvas);
    },
    onDeviceLost(listener) {
      return webgpu.onDeviceLost(listener);
    },
    isTexture(value): value is GpuTexture {
      return textures.isTexture(value);
    },
    createEmptyTexture(preset: EmptyTexturePreset) {
      return textures.createEmpty(preset);
    },
    textureToCanvas(texture, width, height, targetCanvas): TextureReadback {
      return readback.toCanvas(texture, width, height, targetCanvas);
    },
    texturesToCanvases(texturesList, width, height, options?: { forceDraw?: boolean }) {
      return readback.toCanvases(texturesList, width, height, options);
    },
    texturesToDisplayCanvases(texturesList, width, height, reuseCanvases, options) {
      return present.toDisplayCanvases(texturesList, width, height, reuseCanvases, options);
    },
    presentRepeatedTexture(texture, targetCanvas, width, height, panX = 0, panY = 0, scale = 1) {
      return present.repeated(texture, targetCanvas, width, height, panX, panY, scale);
    },
    waitForGpuPresentation() {
      return runtime.waitForPresentation();
    },
    releaseCanvas(canvas: TextureCanvas) {
      runtime.releaseCanvas(canvas);
    },
    getWebGPUDevice() {
      return webgpu.getDevice();
    },
    unwrapWebGPUTexture(texture: GpuTexture) {
      return webgpu.unwrapTexture(texture);
    },
    readWebGPUTextureSize(texture: GpuTexture) {
      return webgpu.readTextureSize(texture);
    },
    Canvas
  };
}

export const textureGateway = createTexturityTextureGateway();
