import { NodeEditor } from 'rete';
import { DataflowEngine } from 'rete-engine';
import { describe, expect, it } from 'vitest';
import stress from '../../src/assets/projects/stress-test.json';
import { importEditor } from '../../src/editor/import-export';
import { Modules } from '../../src/editor/modules';
import type { DiContainer, Schemes } from '../../src/editor/di-container';

function stubDi(editor: NodeEditor<Schemes>, moduleLookup: Record<string, unknown>): DiContainer {
  const noop = () => undefined;
  const modules = new Modules(
    (path) => Boolean(moduleLookup[path]),
    async (path, subEditor) => {
      const data = moduleLookup[path] as { nodes: unknown[]; connections: unknown[] };
      if (!data) throw new Error(`missing module ${path}`);
      await importEditor(
        {
          process: noop,
          commitPipeline: noop,
          editGraph: async (fn) => fn(),
          updatePreview: noop,
          updateMaterial: noop,
          updateNode: noop,
          updateControl: noop,
          log: noop,
          editor: subEditor,
          modules: new Modules(() => false, async () => undefined)
        },
        data
      );
    }
  );

  return {
    process: noop,
    commitPipeline: noop,
    editGraph: async (fn) => fn(),
    updatePreview: noop,
    updateMaterial: noop,
    updateNode: noop,
    updateControl: noop,
    log: noop,
    editor,
    modules
  };
}

describe('stress-test.json', () => {
  it('imports the index graph without unsupported nodes', async () => {
    const editor = new NodeEditor<Schemes>();
    editor.use(new DataflowEngine<Schemes>());
    const di = stubDi(editor, stress as Record<string, unknown>);
    const indexData = (stress as Record<string, { nodes: unknown[]; connections: unknown[] }>).index;

    await importEditor(di, indexData);

    expect(editor.getNodes().length).toBe(indexData.nodes.length);
    expect(indexData.nodes.length).toBeGreaterThanOrEqual(50);
    expect(editor.getConnections().length).toBe(indexData.connections.length);

    const moduleToBlend = indexData.connections.find(
      (c) => c.sourceOutput === 'texture' && c.targetInput === 'image1'
    );
    expect(moduleToBlend).toBeDefined();
    const outMat = indexData.nodes.find((n) => n.name === 'Output material');
    const diffuseToMat = indexData.connections.find(
      (c) => c.target === outMat?.id && c.targetInput === 'diffuse'
    );
    expect(diffuseToMat).toBeDefined();

    const normalLink = indexData.connections.find(
      (c) => c.target === outMat?.id && c.targetInput === 'normal'
    );
    expect(normalLink).toBeDefined();
    const normalSource = indexData.nodes.find((n) => n.id === normalLink!.source);
    expect(normalSource?.name).toBe('normal map');

    expect(indexData.connections.some((c) => c.target === outMat?.id && c.targetInput === 'alpha')).toBe(
      false
    );
  });

  it('wires stress-lane submodule through Output texture input port', async () => {
    const editor = new NodeEditor<Schemes>();
    editor.use(new DataflowEngine<Schemes>());
    const lane = (stress as Record<string, { nodes: unknown[]; connections: unknown[] }>)['stress-lane'];
    const di = stubDi(editor, stress as Record<string, unknown>);

    await importEditor(di, lane);

    expect(editor.getConnections().length).toBe(lane.connections.length);
    const { outputs } = Modules.getPorts(editor);
    expect(outputs).toContain('texture');
  });
});