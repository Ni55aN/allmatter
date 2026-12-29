import type {
  EmptyTexturePreset,
  GpuBackendKind,
  GpuTexture,
  TextureCanvas,
  TextureCanvasConstructor,
  TextureReadback
} from './types';

export interface TextureRuntimePort {
  init(kind: GpuBackendKind): void | Promise<GpuBackendKind | void>;
  getBackendKind(): GpuBackendKind;
  clearCache(): void;
  disposeTextures(): void;
  disposeTexture(texture: GpuTexture): void;
  hasActiveResources?(): boolean;
  beginGpuBatch?(): void;
  flushGpuBatch?(): void;
  endGpuBatch?(): void;
  waitForGpuPresentation?(): Promise<void>;
  isTexture(value: unknown): value is GpuTexture;
  createEmptyTexture(preset: EmptyTexturePreset): GpuTexture;
  releaseCanvas?(canvas: TextureCanvas): void;
  readonly Canvas: TextureCanvasConstructor;
}

export interface TextureReadbackPort {
  textureToCanvas(
    texture: GpuTexture,
    width: number,
    height: number,
    targetCanvas?: HTMLCanvasElement
  ): TextureReadback;
  texturesToCanvases?(
    textures: GpuTexture[],
    width: number,
    height: number,
    options?: { forceDraw?: boolean }
  ): Promise<HTMLCanvasElement[]>;
}

export interface TexturePresentPort {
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
}

export interface WebGpuInteropPort {
  flushPendingGpuDestroys?(): void;
  unconfigureDisplayCanvas?(canvas: HTMLCanvasElement): void;
  onDeviceLost?(listener: (info: { reason?: string; message?: string }) => void): () => void;
  getWebGPUDevice?(): GPUDevice | null;
  unwrapWebGPUTexture?(texture: GpuTexture): GPUTexture;
  readWebGPUTextureSize?(texture: GpuTexture): { width: number; height: number };
}

/** Composed host-facing port (segregated into Runtime, Readback, Present, and WebGPU interop). */
export interface TexturePort
  extends TextureRuntimePort,
    TextureReadbackPort,
    TexturePresentPort,
    WebGpuInteropPort {}
