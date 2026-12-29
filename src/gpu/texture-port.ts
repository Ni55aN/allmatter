import type {
  EmptyTexturePreset,
  GpuBackendKind,
  GpuTexture,
  TextureCanvas,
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
  hasActiveResources?(): boolean;
  beginGpuBatch?(): void;
  flushGpuBatch?(): void;
  endGpuBatch?(): void;
  flushPendingGpuDestroys?(): void;
  unconfigureDisplayCanvas?(canvas: HTMLCanvasElement): void;
  onDeviceLost?(listener: (info: { reason?: string; message?: string }) => void): () => void;
  isTexture(value: unknown): value is GpuTexture;
  createEmptyTexture(preset: EmptyTexturePreset): GpuTexture;
  textureToCanvas(
    texture: GpuTexture,
    width: number,
    height: number,
    targetCanvas?: HTMLCanvasElement
  ): TextureReadback;
  texturesToCanvases?(
    textures: GpuTexture[],
    width: number,
    height: number
  ): Promise<HTMLCanvasElement[]>;
  /** WebGPU: GPU blit into configured canvas (no mapAsync). */
  texturesToDisplayCanvases?(
    textures: GpuTexture[],
    width: number,
    height: number,
    reuseCanvases?: Array<HTMLCanvasElement | null | undefined>,
    options?: { wait?: boolean }
  ): Promise<HTMLCanvasElement[]>;
  presentRepeatedTexture?(
    texture: GpuTexture,
    targetCanvas: HTMLCanvasElement,
    width: number,
    height: number,
    panX?: number,
    panY?: number,
    scale?: number
  ): boolean;
  waitForGpuPresentation?(): Promise<void>;
  /** CPU readback path (export / fallback). */
  texturesToCanvasesReadback?(
    textures: GpuTexture[],
    width: number,
    height: number
  ): Promise<HTMLCanvasElement[]>;
  releaseCanvas?(canvas: TextureCanvas): void;
  getWebGPUDevice?(): GPUDevice | null;
  unwrapWebGPUTexture?(texture: GpuTexture): GPUTexture;
  readWebGPUTextureSize?(texture: GpuTexture): { width: number; height: number };
  readonly Canvas: TextureCanvasConstructor;
}