/**
 * Texture generation pipeline (allmatter → texturity.js):
 *
 * 1. `TexturePipelineScheduler`: `editGraph` → `commitPipeline` on load; `di.process()` debounced for controls
 * 2. `runProcessPass`: cold → `disposeAllTrackedTextures()` + `engine.reset()`; warm → `engine.reset(dirtyNodeId)`
 * 3. `engine.fetch(OutputMaterial id)` (rete-engine DataflowEngine):
 *    - recursively `fetchInputs` upstream connections
 *    - each node's `data()` (generators, transform, module exec, …)
 *    - GPU work: `Utils.createMockCanvas()` → texturity `Canvas` → `canvasToGpuTexture()`
 * 4. `OutputMaterial.data()`: `textureToCanvasElement` per map slot → `di.updateMaterial(maps)`
 */
import type { GpuBackendKind } from '../gpu/types';

type NodeRow = { node: string; ms: number };

let passId = 0;
let passStarted = 0;
let backend: GpuBackendKind = 'webgl2';
let passIncremental = false;
let passDirtyNodeId: string | undefined;
const phases: Record<string, number> = {};
const nodes: NodeRow[] = [];

function enabled() {
  return typeof import.meta !== 'undefined' && import.meta.env?.DEV;
}

export function texturePipelineTimingActive() {
  return enabled();
}

export function beginTexturePipelinePass(
  gpuBackend: GpuBackendKind,
  meta?: { incremental?: boolean; dirtyNodeId?: string }
) {
  if (!enabled()) return;
  passId += 1;
  passStarted = performance.now();
  backend = gpuBackend;
  passIncremental = Boolean(meta?.incremental);
  passDirtyNodeId = meta?.dirtyNodeId;
  phases.reset = 0;
  phases.disposeTextures = 0;
  phases.dataflow = 0;
  phases.outputReadback = 0;
  phases.updateMaterial = 0;
  nodes.length = 0;
}

export function recordTexturePipelinePhase(phase: keyof typeof phases, ms: number) {
  if (!enabled()) return;
  phases[phase] = ms;
}

export function recordTexturePipelineNode(nodeLabel: string, ms: number) {
  if (!enabled()) return;
  nodes.push({ node: nodeLabel, ms });
}

export async function timeTexturePipelinePhase<T>(
  phase: keyof typeof phases,
  fn: () => Promise<T>
): Promise<T> {
  if (!enabled()) return fn();
  const t0 = performance.now();
  try {
    return await fn();
  } finally {
    recordTexturePipelinePhase(phase, performance.now() - t0);
  }
}

export type TexturePipelinePassSnapshot = {
  passId: number;
  backend: GpuBackendKind;
  totalMs: number;
  incremental?: boolean;
  dirtyNodeId?: string;
  phases: Record<string, number>;
  nodes: NodeRow[];
};

declare global {
  interface Window {
    __allmatterPipelineLog?: TexturePipelinePassSnapshot[];
    __allmatterPipelineLast?: TexturePipelinePassSnapshot;
  }
}

export function endTexturePipelinePass() {
  if (!enabled()) return;
  const totalMs = performance.now() - passStarted;
  const nodeSum = nodes.reduce((s, r) => s + r.ms, 0);
  const sorted = [...nodes].sort((a, b) => b.ms - a.ms);

  const snapshot: TexturePipelinePassSnapshot = {
    passId,
    backend,
    totalMs,
    incremental: passIncremental,
    dirtyNodeId: passDirtyNodeId,
    phases: { ...phases },
    nodes: [...nodes]
  };
  if (typeof window !== 'undefined') {
    window.__allmatterPipelineLast = snapshot;
    window.__allmatterPipelineLog = window.__allmatterPipelineLog ?? [];
    window.__allmatterPipelineLog.push(snapshot);
  }

  console.groupCollapsed(
    `[allmatter texture pipeline] pass #${passId} · ${backend} · ${totalMs.toFixed(1)} ms total`
  );
  console.table({
    'engine.reset': `${phases.reset.toFixed(1)} ms`,
    disposeTextures: `${phases.disposeTextures.toFixed(1)} ms`,
    'dataflow (engine.fetch)': `${phases.dataflow.toFixed(1)} ms`,
    'output readback (GPU→canvas)': `${phases.outputReadback.toFixed(1)} ms`,
    'updateMaterial (React)': `${phases.updateMaterial.toFixed(1)} ms`,
    'Σ node fetch (inclusive)': `${nodeSum.toFixed(1)} ms`
  });
  if (sorted.length) {
    console.table(sorted.map((r) => ({ node: r.node, ms: Number(r.ms.toFixed(2)) })));
  }
  console.groupEnd();
}