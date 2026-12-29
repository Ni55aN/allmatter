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
import { isPreviewDataMap } from '../components/material-preview/shared';

type WebGpuBackendInternals = {
  device: GPUDevice;
  get(texture: Texture): {
    initialized?: boolean;
    texture?: GPUTexture;
    [key: string]: unknown;
  };
};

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
  return isPreviewDataMap(mapName) ? NoColorSpace : LinearSRGBColorSpace;
}
