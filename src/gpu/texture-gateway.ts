// eslint-disable-next-line @typescript-eslint/ban-ts-comment
// @ts-ignore — local file: dependency points at texturity source
import * as Texturity from 'texturity.js';
import type { TexturePort } from './texture-port';
import type {
  EmptyTexturePreset,
  GpuBackendKind,
  GpuTexture,
  TextureCanvasConstructor,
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
    isTexture(value): value is GpuTexture {
      return Texturity.isTexture(value);
    },
    createEmptyTexture(preset: EmptyTexturePreset) {
      return Texturity.createEmptyTexture(preset);
    },
    textureToCanvas(texture, width, height): TextureReadback {
      return Texturity.textureToCanvas(texture, width, height);
    },
    texturesToCanvases(textures, width, height) {
      return Texturity.texturesToCanvases(textures, width, height);
    },
    texturesToDisplayCanvases(textures, width, height, reuseCanvases, options) {
      return Texturity.texturesToDisplayCanvases(textures, width, height, reuseCanvases, options);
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
    Canvas
  };
}

export const textureGateway = createTexturityTextureGateway();