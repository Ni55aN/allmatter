import { ClassicPreset, NodeEditor } from "rete";
import { DataflowEngine } from "rete-engine";
import { InputColor } from './components/input/color';
import { InputCurve } from './components/input/curve';
import { InputTexture } from './components/input/texture';
import { OutputNumber } from './components/output/number';
import { OutputColor } from './components/output/color';
import { OutputCurve } from './components/output/curve';
import { OutputTexture } from './components/output/texture';
import { InputNumber } from './components/input/number';
import type { Schemes } from './di-container';
import {
  collectModuleInternalHash,
  getCachedModuleExec,
  getOrCompileModule,
  moduleExecSignature,
  moduleRevision,
  setCachedModuleExec
} from './module-runtime-cache';


export type Module = {
  apply: (editor: NodeEditor<Schemes>) => Promise<void>;
  exec: (data: Record<string, any>) => Promise<any>;
};

export class Modules {
  constructor(
    private getData: (path: string) => unknown,
    private graph: (path: string, editor: NodeEditor<Schemes>) => Promise<void>
  ) { }

  public findModule = (path: string): null | Module => {
    const data = this.getData(path);
    if (!data) return null;

    return {
      apply: (editor: NodeEditor<Schemes>) => this.graph(path, editor),
      exec: async (inputData: Record<string, any>) => {
        const revision = moduleRevision(path, data);
        const compiled = await getOrCompileModule(path, revision, (editor) =>
          this.graph(path, editor)
        );

        const internalHash = collectModuleInternalHash(compiled.editor.getNodes());
        const signature = moduleExecSignature(inputData, internalHash);
        const cached = getCachedModuleExec(path, signature);
        if (cached) return cached;

        compiled.engine.reset();
        this.injectInputs(compiled.editor.getNodes(), inputData);

        const result = await this.retrieveOutputs(
          compiled.editor.getNodes(),
          compiled.engine
        );
        setCachedModuleExec(path, signature, result);
        return result;
      }
    };
  };

  private static isInputNode<S extends Schemes>(node: S['Node']): node is S['Node'] & { inputValue: any } {
    return node instanceof InputColor
      || node instanceof InputNumber
      || node instanceof InputCurve
      || node instanceof InputTexture
  }

  private injectInputs(nodes: Schemes["Node"][], inputData: Record<string, any>) {
    const inputNodes = nodes.filter(Modules.isInputNode)

    inputNodes.forEach((node) => {
      const key = (node.controls['name'] as ClassicPreset.InputControl<'text'>).value;
      if (key) {
        node.inputValue = inputData[key] && inputData[key][0];
      }
    });
  }

  private static isOutputNode<S extends Schemes>(node: S["Node"]): node is S['Node'] & { outputValue: any } {
    return node instanceof OutputNumber
      || node instanceof OutputColor
      || node instanceof OutputCurve
      || node instanceof OutputTexture
  }

  private async retrieveOutputs(nodes: Schemes["Node"][], engine: DataflowEngine<Schemes>) {
    const outputNodes = nodes.filter(Modules.isOutputNode)
    const outputs = await Promise.all(
      outputNodes.map(async (outNode) => {
        const data = await engine.fetch(outNode.id);

        const key = (outNode.controls['name'] as ClassicPreset.InputControl<'text'>).value

        if (!key) throw new Error('cannot get output node name')

        return [key, data.value] as const;
      })
    );

    return Object.fromEntries(outputs);
  }

  public static getPorts(editor: NodeEditor<Schemes>) {
    const nodes = editor.getNodes();
    const inputs = nodes
      .filter(Modules.isInputNode)
      .map((n) => (n.controls.name as ClassicPreset.InputControl<'text'>).value as string);
    const outputs = nodes
      .filter(Modules.isOutputNode)
      .map((n) => (n.controls.name as ClassicPreset.InputControl<'text'>).value as string);

    return {
      inputs,
      outputs
    };
  }
}