import type {
  EmptyTexturePreset,
  GpuBackendKind,
  GpuTexture,
  TextureCanvasConstructor,
  TextureReadback
} from './types';

/**
 * Host-facing port — depends on abstractions only, not WebGLContext or GPUDevice.
 */
export interface TexturePort {
  init(kind: GpuBackendKind): void | Promise<GpuBackendKind | void>;
  getBackendKind(): GpuBackendKind;
  clearCache(): void;
  disposeTextures(): void;
  disposeTexture(texture: GpuTexture): void;
  isTexture(value: unknown): value is GpuTexture;
  createEmptyTexture(preset: EmptyTexturePreset): GpuTexture;
  textureToCanvas(texture: GpuTexture, width: number, height: number): TextureReadback;
  readonly Canvas: TextureCanvasConstructor;
}