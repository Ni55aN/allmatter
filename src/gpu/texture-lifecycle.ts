import type { GpuTexture } from './types';
import { clearReadbackRegistry } from './readback-registry';
import { textureGateway } from './texture-gateway';

/** Tracks per-node GPU outputs for incremental passes (A1). */
const nodeOutputs = new Map<string, GpuTexture>();

/** Replaced handles — destroyed only after GPU queue is idle (WebGPU submit safety). */
const pendingDisposals: GpuTexture[] = [];

let processGeneration = 0;

export function getProcessGeneration(): number {
  return processGeneration;
}

export function bumpProcessGeneration(): number {
  processGeneration += 1;
  return processGeneration;
}

export function flushPendingTextureDisposals(): void {
  if (pendingDisposals.length === 0) return;
  for (const tex of pendingDisposals) {
    textureGateway.disposeTexture(tex);
  }
  pendingDisposals.length = 0;
}

/** Drop all tracked handles and texturity pool (cold / topology change). */
export function disposeAllTrackedTextures(): void {
  flushPendingTextureDisposals();
  for (const tex of nodeOutputs.values()) {
    textureGateway.disposeTexture(tex);
  }
  nodeOutputs.clear();
  textureGateway.disposeTextures();
  clearReadbackRegistry();
}

export function commitNodeOutput(nodeId: string, texture: GpuTexture): GpuTexture {
  const previous = nodeOutputs.get(nodeId);
  if (previous && previous !== texture) {
    pendingDisposals.push(previous);
  }
  nodeOutputs.set(nodeId, texture);
  return texture;
}

export function hasTrackedTextures(): boolean {
  return (
    nodeOutputs.size > 0 ||
    pendingDisposals.length > 0 ||
    Boolean(textureGateway.hasActiveResources?.())
  );
}

export function clearLifecycleTracking(): void {
  nodeOutputs.clear();
  pendingDisposals.length = 0;
}