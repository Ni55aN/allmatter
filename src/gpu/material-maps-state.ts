import type { GpuTexture } from './types';
import { readTexturesToCanvasElementsForMaterialViewport } from './readback-registry';
import { textureGateway } from './texture-gateway';
import { textureHandleId } from './texture-handle-id';
import type { MaterialGpuMaps, MaterialViewportUpdate } from './material-viewport';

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
let lastGpuSignatures: Partial<Record<MaterialMapSlot, string>> = {};
let lastGpuMaps: Partial<Record<MaterialMapSlot, GpuTexture>> = {};
let lastSlotInputs: SlotInput[] = [];

/** Use direct GPU→GPU RenderTarget copies on WebGPU; WebGL2 uses CanvasTexture. */
export function usesGpuMaterialViewport(): boolean {
  return textureGateway.getBackendKind() === 'webgpu';
}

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
  lastGpuSignatures = {};
  lastGpuMaps = {};
  lastSlotInputs = [];
}

export function rememberMaterialSlotInputs(slots: SlotInput[]): void {
  lastSlotInputs = slots;
}

export async function exportMaterialMapsAsCanvases(
  width: number,
  height: number
): Promise<MaterialMaps> {
  if (lastSlotInputs.length === 0) {
    const slots: MaterialMapSlot[] = [
      'diffuse',
      'normal',
      'roughness',
      'metalness',
      'emissive',
      'displacement',
      'alpha'
    ];
    return Object.fromEntries(
      slots.map((slot) => [slot, mockTextureCanvas(slot)])
    ) as MaterialMaps;
  }
  return resolveMaterialMaps(lastSlotInputs, width, height);
}

function mockTextureCanvas(slot: MaterialMapSlot): HTMLCanvasElement {
  const canvas = document.createElement('canvas');
  canvas.width = 2;
  canvas.height = 2;
  const ctx = canvas.getContext('2d');
  if (ctx) {
    const fill =
      slot === 'normal'
        ? '#8080ff'
        : slot === 'alpha'
          ? '#ffffff'
          : slot === 'emissive'
            ? '#000000'
            : '#808080';
    ctx.fillStyle = fill;
    ctx.fillRect(0, 0, 2, 2);
  }
  return canvas;
}

function resolveGpuMaterialMaps(slots: SlotInput[]): MaterialGpuMaps {
  const out: Partial<MaterialGpuMaps> = {};
  for (const { slot, texture } of slots) {
    const sig = textureHandleId(texture);
    const cached = lastGpuMaps[slot];
    if (lastGpuSignatures[slot] === sig && cached) {
      out[slot] = cached;
      continue;
    }
    lastGpuSignatures[slot] = sig;
    lastGpuMaps[slot] = texture;
    out[slot] = texture;
  }
  return out as MaterialGpuMaps;
}

export async function resolveMaterialViewportMaps(
  slots: SlotInput[],
  width: number,
  height: number
): Promise<MaterialViewportUpdate> {
  rememberMaterialSlotInputs(slots);
  if (usesGpuMaterialViewport()) {
    return { mode: 'gpu', maps: resolveGpuMaterialMaps(slots) };
  }
  const maps = await resolveMaterialMaps(slots, width, height);
  return { mode: 'canvas', maps };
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
    const cached = lastCanvases[slot];
    if (prevSig === sig && cached) {
      out[slot] = cached;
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
      const canvas = canvases[index];
      if (!canvas) {
        throw new Error(`Missing readback canvas for material slot "${slot}"`);
      }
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