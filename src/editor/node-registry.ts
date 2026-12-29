import { Presets as ContextMenuPresets } from 'rete-context-menu-plugin';
import * as Nodes from './components';
import type { DiContainer } from './di-container';
import type { Node } from './types';

type NodeFactoryFn = (di: DiContainer, data: Record<string, unknown>) => Node | Promise<Node>;

type NodeEntry = {
  readonly id: string;
  readonly label: string;
  readonly category?: string;
  readonly create: NodeFactoryFn;
  readonly createDefault: (di: DiContainer) => Node;
};

/**
 * Single source of truth for all registered node types (used by both import and context menu).
 */
const NODE_ENTRIES: readonly NodeEntry[] = [
  { id: Nodes.InputNumber.ID, category: 'Input', label: 'Number', create: (di, d) => new Nodes.InputNumber(di, d as never), createDefault: (di) => new Nodes.InputNumber(di, { name: '', number: 1 }) },
  { id: Nodes.InputTexture.ID, category: 'Input', label: 'Texture', create: (di, d) => new Nodes.InputTexture(di, d as never), createDefault: (di) => new Nodes.InputTexture(di, { name: '' }) },
  { id: Nodes.InputCurve.ID, category: 'Input', label: 'Curve', create: (di, d) => new Nodes.InputCurve(di, d as never), createDefault: (di) => new Nodes.InputCurve(di, { name: '' }) },
  { id: Nodes.InputColor.ID, category: 'Input', label: 'Color', create: (di, d) => new Nodes.InputColor(di, d as never), createDefault: (di) => new Nodes.InputColor(di, { name: '', defaultColor: 'white' }) },

  { id: Nodes.Brick.ID, category: 'Generator', label: 'Brick', create: (di) => new Nodes.Brick(di), createDefault: (di) => new Nodes.Brick(di) },
  { id: Nodes.Circle.ID, category: 'Generator', label: 'Circle', create: (di, d) => new Nodes.Circle(di, d as never), createDefault: (di) => new Nodes.Circle(di, { size: 0.5 }) },
  { id: Nodes.Noise.ID, category: 'Generator', label: 'Noise', create: (di) => new Nodes.Noise(di), createDefault: (di) => new Nodes.Noise(di) },

  { id: Nodes.NumberNode.ID, category: 'Math', label: 'Number', create: (di, d) => new Nodes.NumberNode(di, d as never), createDefault: (di) => new Nodes.NumberNode(di, { value: 0 }) },
  { id: Nodes.Add.ID, category: 'Math', label: 'Add', create: () => new Nodes.Add(), createDefault: () => new Nodes.Add() },
  { id: Nodes.Subtract.ID, category: 'Math', label: 'Subtract', create: () => new Nodes.Subtract(), createDefault: () => new Nodes.Subtract() },
  { id: Nodes.Distance.ID, category: 'Math', label: 'Distance', create: () => new Nodes.Distance(), createDefault: () => new Nodes.Distance() },
  { id: Nodes.Divide.ID, category: 'Math', label: 'Divide', create: () => new Nodes.Divide(), createDefault: () => new Nodes.Divide() },
  { id: Nodes.Multiply.ID, category: 'Math', label: 'Multiply', create: () => new Nodes.Multiply(), createDefault: () => new Nodes.Multiply() },
  { id: Nodes.Pow.ID, category: 'Math', label: 'Pow', create: (di, d) => new Nodes.Pow(di, d as never), createDefault: (di) => new Nodes.Pow(di, { pow: 2 }) },

  { id: Nodes.Blend.ID, category: 'Texture', label: 'Blend', create: (di) => new Nodes.Blend(di), createDefault: (di) => new Nodes.Blend(di) },
  { id: Nodes.Blur.ID, category: 'Texture', label: 'Blur', create: (di, d) => new Nodes.Blur(di, d as never), createDefault: (di) => new Nodes.Blur(di, { radius: 1 }) },
  { id: Nodes.Invert.ID, category: 'Texture', label: 'Invert', create: (di) => new Nodes.Invert(di), createDefault: (di) => new Nodes.Invert(di) },
  { id: Nodes.Lightness.ID, category: 'Texture', label: 'Lightness', create: (di, d) => new Nodes.Lightness(di, d as never), createDefault: (di) => new Nodes.Lightness(di, { scalar: 1 }) },
  { id: Nodes.NormalMap.ID, category: 'Texture', label: 'Normal map', create: (di, d) => new Nodes.NormalMap(di, d as never), createDefault: (di) => new Nodes.NormalMap(di, { scale: 1 }) },
  { id: Nodes.Gradient.ID, category: 'Texture', label: 'Gradient', create: (di) => new Nodes.Gradient(di), createDefault: (di) => new Nodes.Gradient(di) },
  { id: Nodes.Transform.ID, category: 'Texture', label: 'Transform', create: (di, d) => new Nodes.Transform(di, d as never), createDefault: (di) => new Nodes.Transform(di, { x: 0, y: 0, repeat: 0 }) },

  {
    id: Nodes.ModuleNode.ID,
    label: 'Module',
    create: async (di, d) => {
      const node = new Nodes.ModuleNode(di, d as never);
      await node.update();
      return node;
    },
    createDefault: (di) => new Nodes.ModuleNode(di, { path: 'path to module..' })
  },
  { id: Nodes.OutputMaterial.ID, label: 'Material', create: (di) => new Nodes.OutputMaterial(di), createDefault: (di) => new Nodes.OutputMaterial(di) },

  { id: Nodes.OutputNumber.ID, category: 'Output', label: 'Number', create: (_, d) => new Nodes.OutputNumber(d as never), createDefault: () => new Nodes.OutputNumber({ name: ' ' }) },
  { id: Nodes.OutputTexture.ID, category: 'Output', label: 'Texture', create: (_, d) => new Nodes.OutputTexture(d as never), createDefault: () => new Nodes.OutputTexture({ name: '' }) },
  { id: Nodes.OutputCurve.ID, category: 'Output', label: 'Curve', create: (_, d) => new Nodes.OutputCurve(d as never), createDefault: () => new Nodes.OutputCurve({ name: '' }) },
  { id: Nodes.OutputColor.ID, category: 'Output', label: 'Color', create: (_, d) => new Nodes.OutputColor(d as never), createDefault: () => new Nodes.OutputColor({ name: '' }) }
];

const NODE_FACTORIES = new Map<string, NodeFactoryFn>(
  NODE_ENTRIES.map((entry) => [entry.id, entry.create])
);

export async function createRegisteredNode(
  di: DiContainer,
  name: string,
  data: Record<string, unknown>
): Promise<Node> {
  const factory = NODE_FACTORIES.get(name);
  if (!factory) throw new Error(`Unsupported node '${name}'`);
  return await factory(di, data);
}

export function createContextMenuItems(di: DiContainer) {
  const categories = new Map<string, [string, () => Node][]>();
  const menu: Array<[string, () => Node] | [string, [string, () => Node][]]> = [];

  for (const entry of NODE_ENTRIES) {
    const item: [string, () => Node] = [entry.label, () => entry.createDefault(di)];
    if (!entry.category) {
      menu.push(item);
      continue;
    }
    let group = categories.get(entry.category);
    if (!group) {
      group = [];
      categories.set(entry.category, group);
      menu.push([entry.category, group]);
    }
    group.push(item);
  }

  return ContextMenuPresets.classic.setup(menu);
}
