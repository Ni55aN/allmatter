import { ClassicPreset, NodeEditor } from 'rete';
import { DataflowEngine } from 'rete-engine';
import type { Schemes } from './di-container';
type CompiledModule = {
  revision: string;
  editor: NodeEditor<Schemes>;
  engine: DataflowEngine<Schemes>;
};

type ExecCacheEntry = {
  signature: string;
  value: Record<string, unknown>;
};

const compiled = new Map<string, CompiledModule>();
const execCache = new Map<string, ExecCacheEntry>();

function stableJson(value: unknown): string {
  return JSON.stringify(value, (_key, v) => (v === undefined ? null : v));
}

export function moduleRevision(path: string, moduleJson: unknown): string {
  return `${path}::${stableJson(moduleJson)}`;
}

export async function getOrCompileModule(
  path: string,
  revision: string,
  apply: (editor: NodeEditor<Schemes>) => Promise<void>
): Promise<CompiledModule> {
  const hit = compiled.get(path);
  if (hit && hit.revision === revision) return hit;

  if (hit) {
    execCache.delete(path);
  }

  const engine = new DataflowEngine<Schemes>();
  const editor = new NodeEditor<Schemes>();
  editor.use(engine);
  await apply(editor);
  const next: CompiledModule = { revision, editor, engine };
  compiled.set(path, next);
  return next;
}

export function getCachedModuleExec(
  path: string,
  signature: string
): Record<string, unknown> | null {
  const hit = execCache.get(path);
  if (!hit || hit.signature !== signature) return null;
  return hit.value;
}

export function setCachedModuleExec(
  path: string,
  signature: string,
  value: Record<string, unknown>
): void {
  execCache.set(path, { signature, value });
}

export function moduleExecSignature(
  inputs: Record<string, unknown>,
  internalHash: string
): string {
  return stableJson({ inputs, internalHash });
}

export function collectModuleInternalHash(nodes: Schemes['Node'][]): string {
  const controlRows: unknown[] = [];
  for (const node of nodes) {
    for (const ctrl of Object.values(node.controls)) {
      if (ctrl instanceof ClassicPreset.InputControl) {
        controlRows.push(ctrl.value);
      }
    }
  }
  return stableJson(controlRows);
}

export function clearModuleExecCache(): void {
  execCache.clear();
}

export function clearModuleRuntimeCacheForTests(): void {
  compiled.clear();
  execCache.clear();
}