import { ClassicPreset } from 'rete';
import { DataflowEngine } from 'rete-engine';
import { NodeEditor } from 'rete';
import { describe, expect, it } from 'vitest';

/**
 * Documents DataflowEngine.reset(nodeId) semantics used for A1:
 * clears the node and all downstream targets (not upstream).
 */
class NumberNode extends ClassicPreset.Node {
  value: number;
  static ID = 'num';
  constructor(value: number) {
    super('Number');
    this.value = value;
    this.addOutput('value', new ClassicPreset.Output(new ClassicPreset.Socket('num'), 'Value'));
  }
  data() {
    return { value: this.value };
  }
}

class AddNode extends ClassicPreset.Node {
  static ID = 'add';
  calls = 0;
  constructor() {
    super('Add');
    this.addInput('a', new ClassicPreset.Input(new ClassicPreset.Socket('num'), 'A'));
    this.addInput('b', new ClassicPreset.Input(new ClassicPreset.Socket('num'), 'B'));
    this.addOutput('sum', new ClassicPreset.Output(new ClassicPreset.Socket('num'), 'Sum'));
  }
  data(inputs: { a?: number[]; b?: number[] }) {
    this.calls += 1;
    const a = inputs.a?.[0] ?? 0;
    const b = inputs.b?.[0] ?? 0;
    return { sum: a + b };
  }
}

type MiniSchemes = {
  Node: NumberNode | AddNode;
  Connection: ClassicPreset.Connection<NumberNode, AddNode>;
};

describe('DataflowEngine.reset (rete-engine contract)', () => {
  it('reset(changed node) invalidates downstream fetch only', async () => {
    const editor = new NodeEditor<MiniSchemes>();
    const engine = new DataflowEngine<MiniSchemes>();
    editor.use(engine);

    const a = new NumberNode(1);
    const b = new NumberNode(2);
    const sum = new AddNode();
    await editor.addNode(a);
    await editor.addNode(b);
    await editor.addNode(sum);
    await editor.addConnection(new ClassicPreset.Connection(a, 'value', sum, 'a'));
    await editor.addConnection(new ClassicPreset.Connection(b, 'value', sum, 'b'));

    await engine.fetch(sum.id);
    expect(sum.calls).toBe(1);

    await engine.fetch(sum.id);
    expect(sum.calls).toBe(1);

    b.value = 5;
    engine.reset(b.id);

    await engine.fetch(sum.id);
    expect(sum.calls).toBe(2);
  });
});