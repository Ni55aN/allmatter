import type { GpuTexture } from './types';
import { readTexturesToCanvasElementsForMaterialViewport } from './readback-registry';
import { textureGateway } from './texture-gateway';
import { textureHandleId } from './texture-handle-id';

export type MaterialMapSlot =
  | 'diffuse'
  | 'normal'
  | 'roughness'
  | 'metalness'
  | 'emissive'
  | 'displacement'
  | 'alpha';

export type MaterialMaps = Record<MaterialMapSlot, HTMLCanvasElement>;

type SlotInput = {
  slot: MaterialMapSlot;
  texture: GpuTexture;
};

const emptyPresetForMock = new Map<MaterialMapSlot, '' | 'normal' | 'white'>([
  ['diffuse', ''],
  ['normal', 'normal'],
  ['roughness', ''],
  ['metalness', ''],
  ['emissive', ''],
  ['displacement', ''],
  ['alpha', 'white']
]);

let lastSignatures: Partial<Record<MaterialMapSlot, string>> = {};
let lastCanvases: Partial<Record<MaterialMapSlot, HTMLCanvasElement>> = {};

function slotSignature(
  texture: GpuTexture,
  slot: MaterialMapSlot,
  width: number,
  height: number
): string {
  return `${slot}|${textureHandleId(texture)}|${width}x${height}`;
}

export function resetMaterialMapsState(): void {
  lastSignatures = {};
  lastCanvases = {};
}

export async function resolveMaterialMaps(
  slots: SlotInput[],
  width: number,
  height: number
): Promise<MaterialMaps> {
  const out: Partial<MaterialMaps> = {};
  const pending: { slot: MaterialMapSlot; texture: GpuTexture }[] = [];

  for (const { slot, texture } of slots) {
    const sig = slotSignature(texture, slot, width, height);
    const prevSig = lastSignatures[slot];
    if (prevSig === sig && lastCanvases[slot]) {
      out[slot] = lastCanvases[slot]!;
      continue;
    }
    pending.push({ slot, texture });
  }

  if (pending.length > 0) {
    const canvases = await readTexturesToCanvasElementsForMaterialViewport(
      pending.map((row) => row.texture),
      width,
      height
    );
    pending.forEach(({ slot, texture }, index) => {
      const canvas = canvases[index]!;
      lastSignatures[slot] = slotSignature(texture, slot, width, height);
      lastCanvases[slot] = canvas;
      out[slot] = canvas;
    });
  }

  return out as MaterialMaps;
}

export function mockTextureForSlot(slot: MaterialMapSlot): GpuTexture {
  return textureGateway.createEmptyTexture(emptyPresetForMock.get(slot) ?? '');
}