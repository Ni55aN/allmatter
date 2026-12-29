import {
  LinearFilter,
  LinearSRGBColorSpace,
  NoColorSpace,
  RenderTarget,
  RepeatWrapping,
  RGBAFormat,
  Texture,
  UnsignedByteType,
  type ColorSpace
} from 'three/webgpu';
import type { WebGPURenderer } from 'three/webgpu';

type WebGpuBackendInternals = {
  device: GPUDevice;
  get(texture: Texture): {
    initialized?: boolean;
    texture?: GPUTexture;
    textureDescriptorGPU?: GPUTextureDescriptor;
    format?: GPUTextureFormat;
    sampler?: GPUSampler;
    version?: number;
    [key: string]: unknown;
  };
  delete(texture: Texture): void;
  textureUtils: {
    createSampler(texture: Texture): void;
    createTexture(texture: Texture, options: { width: number; height: number }): void;
  };
};

export function createTexturityBoundThreeTexture(): Texture {
  const texture = new Texture();
  texture.userData.__texturityExternalGpu = true;
  texture.generateMipmaps = false;
  texture.minFilter = LinearFilter;
  texture.magFilter = LinearFilter;
  texture.dispose = function disposeTexturityBoundTexture() {
    /* Pipeline-owned GPUTexture — do not destroy via Three. */
  };
  return texture;
}

function bindTexturitySourceTexture(
  renderer: WebGPURenderer,
  threeTexture: Texture,
  gpuTexture: GPUTexture,
  width: number,
  height: number
): void {
  const backend = renderer.backend as unknown as WebGpuBackendInternals;
  threeTexture.image = { width, height };
  threeTexture.format = RGBAFormat;
  threeTexture.type = UnsignedByteType;
  threeTexture.flipY = false;

  const data = backend.get(threeTexture);
  for (const key of Object.keys(data)) {
    if (key.startsWith('view-')) delete data[key];
  }

  const format: GPUTextureFormat = 'rgba8unorm';
  data.texture = gpuTexture;
  data.format = format;
  data.initialized = true;
  data.textureDescriptorGPU = {
    label: 'texturity-external',
    size: { width, height, depthOrArrayLayers: 1 },
    mipLevelCount: 1,
    sampleCount: 1,
    dimension: '2d',
    format,
    usage:
      GPUTextureUsage.TEXTURE_BINDING |
      GPUTextureUsage.COPY_SRC |
      GPUTextureUsage.COPY_DST
  };
  data.version = threeTexture.version;
  if (!data.sampler) {
    backend.textureUtils.createSampler(threeTexture);
  }
}

/** Binds a pipeline-owned GPUTexture for Three.js sampling (shared device, no CPU readback). */
export function bindTexturityGputextureToThree(
  renderer: WebGPURenderer,
  destination: Texture,
  gpuTexture: GPUTexture,
  width: number,
  height: number,
  colorSpace: ColorSpace
): void {
  bindTexturitySourceTexture(renderer, destination, gpuTexture, width, height);
  destination.colorSpace = colorSpace;
  destination.needsUpdate = true;
  destination.version += 1;
}

export async function syncTexturityGputextureIntoThree(
  renderer: WebGPURenderer,
  destination: Texture,
  gpuTexture: GPUTexture,
  width: number,
  height: number,
  colorSpace: ColorSpace
): Promise<void> {
  const backend = renderer.backend as unknown as WebGpuBackendInternals;
  destination.image = { width, height };
  destination.format = RGBAFormat;
  destination.type = UnsignedByteType;
  destination.colorSpace = colorSpace;
  destination.flipY = false;
  destination.generateMipmaps = false;
  destination.minFilter = LinearFilter;
  destination.magFilter = LinearFilter;

  const destData = backend.get(destination);
  if (!destData.initialized) {
    backend.textureUtils.createTexture(destination, { width, height });
  }

  const source = createTexturityBoundThreeTexture();
  bindTexturitySourceTexture(renderer, source, gpuTexture, width, height);
  renderer.copyTextureToTexture(source, destination);
  detachTexturityThreeTexture(renderer, source);

  destination.needsUpdate = true;
  destination.version += 1;
  await backend.device.queue.onSubmittedWorkDone();
}

export function detachTexturityThreeTexture(
  renderer: WebGPURenderer,
  threeTexture: Texture
): void {
  const backend = renderer.backend as unknown as WebGpuBackendInternals;
  const data = backend.get(threeTexture);
  data.initialized = false;
  data.texture = undefined;
  backend.delete(threeTexture);
}

export function ensureSlotRenderTarget(
  renderer: WebGPURenderer,
  existing: RenderTarget | null,
  width: number,
  height: number,
  colorSpace: ColorSpace
): RenderTarget {
  if (
    existing &&
    existing.width === width &&
    existing.height === height &&
    existing.texture.colorSpace === colorSpace
  ) {
    return existing;
  }
  existing?.dispose();
  const rt = new RenderTarget(width, height, {
    depthBuffer: false,
    stencilBuffer: false,
    generateMipmaps: false,
    minFilter: LinearFilter,
    magFilter: LinearFilter,
    wrapS: RepeatWrapping,
    wrapT: RepeatWrapping,
    format: RGBAFormat,
    type: UnsignedByteType
  });
  rt.texture.colorSpace = colorSpace;
  rt.texture.flipY = false;
  const texturesMap = (
    renderer as unknown as {
      _textures: {
        updateTexture: (texture: Texture) => void;
        get: (texture: Texture) => { initialized?: boolean; version?: number };
      };
    }
  )._textures;
  const backendData = (renderer.backend as unknown as WebGpuBackendInternals).get(rt.texture);
  if (!backendData.initialized) {
    texturesMap.updateTexture(rt.texture);
  }
  // Three.js r170 checks both initialized and version in Textures.updateTexture().
  const texData = texturesMap.get(rt.texture);
  texData.initialized = true;
  texData.version = rt.texture.version;
  return rt;
}

export function copySlotsToThreeRenderTargets(
  renderer: WebGPURenderer,
  copies: Array<{ srcGpu: GPUTexture; dstRt: RenderTarget; width: number; height: number }>
): void {
  if (copies.length === 0) return;
  const backend = renderer.backend as unknown as WebGpuBackendInternals;
  const encoder = backend.device.createCommandEncoder({
    label: 'allmatter-material-gpu-copy'
  });
  for (const { srcGpu, dstRt, width, height } of copies) {
    const dstGpu = backend.get(dstRt.texture).texture;
    if (!dstGpu) continue;
    encoder.copyTextureToTexture({ texture: srcGpu }, { texture: dstGpu }, [width, height, 1]);
  }
  backend.device.queue.submit([encoder.finish()]);
}

export function mapSlotColorSpace(mapName: string): ColorSpace {
  const dataMap =
    mapName === 'normalMap' ||
    mapName === 'roughnessMap' ||
    mapName === 'metalnessMap' ||
    mapName === 'displacementMap' ||
    mapName === 'alphaMap';
  return dataMap ? NoColorSpace : LinearSRGBColorSpace;
}