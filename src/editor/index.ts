import { ClassicPreset, GetSchemes, NodeEditor } from 'rete';
import { DataflowEngine } from 'rete-engine';
// @ts-ignore
import { saveAs } from 'file-saver';
import { AreaExtensions, AreaPlugin } from 'rete-area-plugin';
import { AutoArrangePlugin, Presets as ArrangePresets } from 'rete-auto-arrange-plugin'
import { ConnectionPlugin, Presets as ConnectionPresets } from 'rete-connection-plugin';
import { ContextMenuExtra, ContextMenuPlugin, Presets as ContextMenuPresets } from 'rete-context-menu-plugin';
import { ReactArea2D, ReactPlugin, Presets } from 'rete-react-plugin';
import { debounce } from 'lodash';
import { createRoot } from "react-dom/client";
import * as Nodes from './components';
import { Preview } from './controls/preview';
import { PreviewUI } from './controls/PreviewUI';
import { ColorPicker } from './controls/color-picker';
import { ColorPickerUI } from './controls/ColorPickerUI';
import { importEditor } from './import-export';
import { Modules } from './modules';
import { ConnProps, Node } from './types'
import type { GpuBackendKind } from '../gpu/types';
import { textureGateway } from '../gpu/texture-gateway';
import {
  beginTexturePipelinePass,
  endTexturePipelinePass,
  recordTexturePipelineNode,
  texturePipelineTimingActive,
  timeTexturePipelinePhase
} from './texture-pipeline-timing';
import { getConnectionSockets } from './utils';

function nodeTimingLabel(node: Node | undefined): string {
  if (!node) return 'unknown';
  const label = (node as { label?: string }).label;
  if (label) return label;
  const ctor = node.constructor as { ID?: string };
  return ctor.ID ?? String(node.id);
}

export const socket = new ClassicPreset.Socket("socket");

export type Schemes = GetSchemes<Node, ConnProps>;

type AreaExtra = ReactArea2D<Schemes> | ContextMenuExtra;

export type DiContainer = {
  updateControl: (id: string) => void
  updateNode: (id: string) => void
  updatePreview: (texture: { canvas: HTMLCanvasElement }) => void
  process: () => void
  updateMaterial: (maps: Record<string, HTMLCanvasElement>) => void
  log: (message: string, type: 'info' | 'error') => void
  editor: NodeEditor<Schemes>
  modules: Modules
}

export async function createEditor(
  container: HTMLElement,
  getModuleData: () => any,
  updateMaterial: (maps: Record<string, any>) => void,
  updatePreview: (texture: { canvas: HTMLCanvasElement }) => void,
  log: (message: string, type: "info" | "error") => void,
  gpuBackend: GpuBackendKind = 'webgl2'
) {
  const editor = new NodeEditor<Schemes>();
  const area = new AreaPlugin<Schemes, AreaExtra>(container);
  const connection = new ConnectionPlugin<Schemes, AreaExtra>();
  const render = new ReactPlugin<Schemes, AreaExtra>({ createRoot });
  const arrange = new AutoArrangePlugin<Schemes>();
  const engine = new DataflowEngine<Schemes>();

  if (texturePipelineTimingActive()) {
    const fetchUpstream = engine.fetch.bind(engine);
    const fetchWithTiming = async (node: string | Node) => {
      const nodeId = typeof node === 'string' ? node : node.id;
      const t0 = performance.now();
      try {
        return await fetchUpstream(node);
      } finally {
        recordTexturePipelineNode(nodeTimingLabel(editor.getNode(nodeId)), performance.now() - t0);
      }
    };
    engine.fetch = fetchWithTiming as typeof engine.fetch;
  }

  textureGateway.clearCache();
  await textureGateway.init(gpuBackend);

  let processTail: Promise<void> = Promise.resolve();
  let processQueued = false;

  async function runProcessPass() {
    if (texturePipelineTimingActive()) {
      beginTexturePipelinePass(gpuBackend);
    }

    await timeTexturePipelinePhase('reset', async () => {
      engine.reset();
    });
    await timeTexturePipelinePhase('disposeTextures', async () => {
      textureGateway.disposeTextures();
    });

    const outputs = editor
      .getNodes()
      .filter((n) => n instanceof Nodes.OutputMaterial);

    await timeTexturePipelinePhase('dataflow', async () => {
      for (const output of outputs) {
        await engine.fetch(output.id);
      }
    });

    if (texturePipelineTimingActive()) {
      endTexturePipelinePass();
    }
  }

  function scheduleProcess() {
    if (processQueued) return;
    processQueued = true;
    processTail = processTail
      .then(async () => {
        processQueued = false;
        await runProcessPass();
      })
      .catch((err) => {
        processQueued = false;
        log(err instanceof Error ? err.message : String(err), 'error');
      });
  }

  const process = debounce(scheduleProcess, 500);
  const modules = new Modules(
    (path) => getModuleData()[path],
    async (path, editor) => {
      const data = getModuleData()[path];

      if (!data) throw new Error("cannot find module");
      await importEditor(
        {
          process: () => null,
          updatePreview: () => null,
          updateMaterial: () => null,
          updateNode: () => null,
          updateControl: () => null,
          log,
          editor,
          modules
        },
        data
      );
    }
  );

  const di: DiContainer = {
    process,
    updatePreview,
    updateMaterial,
    log,
    updateNode: (id) => area.update('node', id),
    updateControl: (id) => area.update('control', id),
    editor,
    modules
  }
  const contextMenu = new ContextMenuPlugin<Schemes>({
    items: ContextMenuPresets.classic.setup([
      ["Input", [
        ["Number", () => new Nodes.InputNumber(di, { name: '', number: 1 })],
        ["Texture", () => new Nodes.InputTexture(di, { name: '' })],
        ["Curve", () => new Nodes.InputCurve(di, { name: '' })],
        ["Color", () => new Nodes.InputColor(di, { name: '', defaultColor: 'white' })]
      ]],
      ["Generator", [
        ["Brick", () => new Nodes.Brick(di)],
        ["Circle", () => new Nodes.Circle(di, { size: 0.5 })],
        ["Noise", () => new Nodes.Noise(di)]
      ]],
      ["Math", [
        ["Number", () => new Nodes.NumberNode(di, { value: 0 })],
        ["Add", () => new Nodes.Add()],
        ["Subtract", () => new Nodes.Subtract()],
        ["Distance", () => new Nodes.Distance()],
        ["Divide", () => new Nodes.Divide()],
        ["Multiply", () => new Nodes.Multiply()],
        ["Pow", () => new Nodes.Pow(di, { pow: 2 })]
      ]],
      ["Texture", [
        ["Blend", () => new Nodes.Blend(di)],
        ["Blur", () => new Nodes.Blur(di, { radius: 1 })],
        ["Invert", () => new Nodes.Invert(di)],
        ["Lightness", () => new Nodes.Lightness(di, { scalar: 1 })],
        ["Normal map", () => new Nodes.NormalMap(di, { scale: 1 })],
        ["Gradient", () => new Nodes.Gradient(di)],
        ["Transform", () => new Nodes.Transform(di, { x: 0, y: 0, repeat: 0 })],
      ]],
      ["Module", () => new Nodes.ModuleNode(di, { path: 'path to module..' })],
      ["Material", () => new Nodes.OutputMaterial(di)],
      ["Output", [
        ["Number", () => new Nodes.OutputNumber({ name: ' ' })],
        ["Texture", () => new Nodes.OutputTexture({ name: '' })],
        ["Curve", () => new Nodes.OutputCurve({ name: '' })],
        ["Color", () => new Nodes.OutputColor({ name: '' })]
      ]]
    ])
  });
  area.use(contextMenu);

  AreaExtensions.selectableNodes(area, AreaExtensions.selector(), {
    accumulating: AreaExtensions.accumulateOnCtrl()
  });

  render.addPreset(Presets.contextMenu.setup({ delay: 200 }));
  render.addPreset(Presets.classic.setup({
    customize: {
      control(data) {
        if (data.payload instanceof ColorPicker) return ColorPickerUI
        if (data.payload instanceof Preview) return PreviewUI
        return Presets.classic.InputControl as any
      },
    }
  }));

  connection.addPreset(ConnectionPresets.classic.setup());

  arrange.addPreset(ArrangePresets.classic.setup());

  editor.use(engine);
  editor.use(area);
  area.use(connection);
  area.use(render);
  area.use(arrange);

  AreaExtensions.simpleNodesOrder(area);
  AreaExtensions.showInputControl(area);

  editor.addPipe((context) => {
    if (["connectioncreated", "connectionremoved"].includes(context.type)) {
      process();
    }
    return context;
  });
  editor.addPipe((context) => {
    if (context.type === "connectioncreate") {
      const { data } = context;
      const { source, target } = getConnectionSockets(editor, data);

      if (!source || !target || !source.isCompatibleWith(target)) {
        log("Sockets are not compatible", "error");
        return;
      }
    }
    return context;
  });

  function zoomAt() {
    AreaExtensions.zoomAt(area, editor.getNodes())
  }

  return {
    di,
    editor,
    process,
    destroy: () => area.destroy(),
    layout: () => arrange.layout(),
    zoomAt
  }
}
