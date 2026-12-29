import { NodeEditor } from 'rete';
import { DataflowEngine } from 'rete-engine';
import { describe, expect, it } from 'vitest';
import guide from '../../src/assets/projects/guide.json';
import { createNode, exportEditor, importEditor } from '../../src/editor/import-export';
import { Modules } from '../../src/editor/modules';
import type { DiContainer, Schemes } from '../../src/editor/di-container';
import type { NodeEditor } from 'rete';

function stubDi(editor: NodeEditor<Schemes>): DiContainer {
  const noop = () => undefined;
  const modules = new Modules(
    (path) => Boolean((guide as Record<string, unknown>)[path]),
    async (path, subEditor) => {
      const data = (guide as Record<string, { nodes: unknown[]; connections: unknown[] }>)[path];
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

describe('import-export', () => {
  it('createNode rejects unknown node types', async () => {
    const editor = new NodeEditor<Schemes>();
    const di = stubDi(editor);
    await expect(createNode(di, 'Not a node', {})).rejects.toThrow(/Unsupported node/);
  });

  it('imports and exports the index module graph structure', async () => {
    const editor = new NodeEditor<Schemes>();
    editor.use(new DataflowEngine<Schemes>());
    const di = stubDi(editor);

    const indexData = (guide as Record<string, { nodes: unknown[]; connections: unknown[] }>).index;
    await importEditor(di, indexData);

    expect(editor.getNodes().length).toBe(indexData.nodes.length);
    expect(editor.getConnections().length).toBe(indexData.connections.length);

    const exported = exportEditor(editor);
    expect(exported.nodes.length).toBe(indexData.nodes.length);
    expect(exported.connections.length).toBe(indexData.connections.length);

    const names = exported.nodes.map((n) => n.name).sort();
    const expectedNames = (indexData.nodes as { name: string }[]).map((n) => n.name).sort();
    expect(names).toEqual(expectedNames);
  });

  it('exports Circle texture serialized size from guide', async () => {
    const editor = new NodeEditor<Schemes>();
    editor.use(new DataflowEngine<Schemes>());
    const di = stubDi(editor);
    await importEditor(di, (guide as Record<string, unknown>).index as {
      nodes: { id: string; name: string; data: Record<string, unknown> }[];
      connections: unknown[];
    });

    const circle = editor.getNodes().find((n) => (n.constructor as { ID?: string }).ID === 'Circle texture');
    expect(circle).toBeTruthy();
    const serialized = circle!.serialize() as { size: number };
    expect(serialized.size).toBe(0.6);
  });
});

describe('Modules.getPorts', () => {
  it('reads input/output names from colored texture submodule', async () => {
    const subEditor = new NodeEditor<Schemes>();
    const colored = (guide as Record<string, { nodes: unknown[]; connections: unknown[] }>)['colored texture'];
    const di = stubDi(subEditor);
    await importEditor(di, colored);

    const { inputs, outputs } = Modules.getPorts(subEditor);
    expect(inputs).toContain('color');
    expect(outputs).toContain('texture');
  });
});