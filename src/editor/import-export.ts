import { NodeEditor, NodeId } from 'rete';
import type { DiContainer, Schemes } from './di-container';
import { createRegisteredNode } from './node-registry';
import { Connection } from './connections';
import { NodeFactory } from './components/types';
import { Node } from './types';

export async function createNode(di: DiContainer, name: string, data: Record<string, unknown>) {
  return createRegisteredNode(di, name, data);
}

type Data = {
  nodes: { id: NodeId, name: string, data: Record<string, unknown> }[]
  connections: { id: NodeId, source: string, target: string, sourceOutput: keyof Node['outputs'], targetInput: keyof Node['inputs'] }[]
}

export async function importEditor(di: DiContainer, data: Data) {
  const { nodes, connections } = data;

  for (const n of nodes) {
    const node = await createNode(di, n.name, n.data);
    node.id = n.id;
    await di.editor.addNode(node);
  }
  for (const c of connections) {
    const source = di.editor.getNode(c.source);
    const target = di.editor.getNode(c.target);

    if (
      source &&
      target &&
      source.outputs[c.sourceOutput] &&
      target.inputs[c.targetInput]
    ) {
      const conn = new Connection(source, c.sourceOutput, target, c.targetInput);

      await di.editor.addConnection(conn);
    }
  }
}

export function exportEditor(editor: NodeEditor<Schemes>) {
  const nodes = [];
  const connections = [];

  for (const n of editor.getNodes()) {
    nodes.push({
      id: n.id,
      name: (n.constructor as NodeFactory).ID,
      data: n.serialize()
    });
  }
  for (const c of editor.getConnections()) {
    connections.push({
      source: c.source,
      sourceOutput: c.sourceOutput,
      target: c.target,
      targetInput: c.targetInput
    });
  }

  return {
    nodes,
    connections
  };
}
