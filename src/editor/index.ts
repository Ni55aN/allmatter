import { NodeEditor } from 'rete';
import { DataflowEngine } from 'rete-engine';
import { AreaExtensions, AreaPlugin } from 'rete-area-plugin';
import { AutoArrangePlugin, Presets as ArrangePresets } from 'rete-auto-arrange-plugin'
import { ConnectionPlugin, Presets as ConnectionPresets } from 'rete-connection-plugin';
import { ContextMenuExtra, ContextMenuPlugin, Presets as ContextMenuPresets } from 'rete-context-menu-plugin';
import { ReactArea2D, ReactPlugin, Presets } from 'rete-react-plugin';
import { createRoot } from "react-dom/client";
import * as Nodes from './components';
import { Preview } from './controls/preview';
import { PreviewUI } from './controls/PreviewUI';
import { ColorPicker } from './controls/color-picker';
import { ColorPickerUI } from './controls/ColorPickerUI';
import { importEditor } from './import-export';
import { Modules } from './modules';
import type { Node } from './types';
import type { DiContainer, Schemes } from './di-container';
import type { GpuBackendKind } from '../gpu/types';
import type { MaterialUiUpdate } from '../gpu/material-viewport';
import { textureGateway } from '../gpu/texture-gateway';
import {
  bumpProcessGeneration,
  disposeAllTrackedTextures,
  flushPendingTextureDisposals,
  hasTrackedTextures
} from '../gpu/texture-lifecycle';
import { clearModuleExecCache } from './module-runtime-cache';
import { resetMaterialMapsState } from '../gpu/material-maps-state';
import {
  beginTexturePipelinePass,
  endTexturePipelinePass,
  recordTexturePipelineNode,
  texturePipelineTimingActive,
  timeTexturePipelinePhase
} from './texture-pipeline-timing';
import {
  TexturePipelineScheduler,
  type PipelineInvalidation
} from './texture-pipeline-scheduler';
import { beginPipelinePass, endPipelinePass } from './pipeline-idle';
import { flushNodePreviewReadbacks, requestNodePreviewFlush } from '../gpu/node-preview-readback-batcher';
import {
  beginGpuPresentCoalesce,
  endGpuPresentCoalesce,
  flushGpuPresentCoalesce
} from '../gpu/pipeline-gpu-present';
import { drainMaterialMapsUpdates } from '../gpu/material-maps-pending';
import { clearReadbackRegistry } from '../gpu/readback-registry';
import { flushDirtyVisiblePreviews, resetPreviewHosts } from '../gpu/preview-host-registry';
import { nodePreviewReadbackSize } from '../gpu/preview-readback-size';
import { getAuthoringTextureSize } from '../store';
import { getConnectionSockets } from './utils';

function nodeTimingLabel(node: Node | undefined): string {
  if (!node) return 'unknown';
  const label = (node as { label?: string }).label;
  if (label) return label;
  const ctor = node.constructor as { ID?: string };
  return ctor.ID ?? String(node.id);
}

export { processSocket as socket } from './process-socket';

export type { DiContainer, Schemes } from './di-container';

type AreaExtra = ReactArea2D<Schemes> | ContextMenuExtra;

export async function createEditor(
  container: HTMLElement,
  getModuleData: () => any,
  updateMaterial: (update: MaterialUiUpdate) => void,
  updatePreview: (texture: { canvas: HTMLCanvasElement; texture?: unknown }) => void,
  log: (message: string, type: "info" | "error") => void,
  gpuBackend: GpuBackendKind = 'webgl2',
  onGraphDocumentChange?: () => void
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

  await textureGateway.init(gpuBackend);

  let deviceLostUnsubscribe: (() => void) | undefined;
  if (gpuBackend === 'webgpu' && textureGateway.onDeviceLost) {
    deviceLostUnsubscribe = textureGateway.onDeviceLost((info) => {
      log(
        `WebGPU device lost (${info.reason ?? 'unknown'}). Resetting pipeline for recovery.`,
        'error'
      );
      resetPreviewHosts();
      clearReadbackRegistry();
      resetMaterialMapsState();
      clearModuleExecCache();
      engine.reset();
    });
  }
  void deviceLostUnsubscribe;

  async function runProcessPass(invalidation: PipelineInvalidation) {
    if (gpuBackend === 'webgpu') {
      await textureGateway.init('webgpu');
    }
    beginPipelinePass();
    beginGpuPresentCoalesce();
    try {
    const coldPass = invalidation === 'cold';

    if (texturePipelineTimingActive()) {
      beginTexturePipelinePass(gpuBackend, { incremental: !coldPass, dirtyNodeId: coldPass ? undefined : invalidation });
    }

    if (coldPass) {
      bumpProcessGeneration();
      await timeTexturePipelinePhase('disposeTextures', async () => {
        if (hasTrackedTextures()) {
          await textureGateway.waitForGpuPresentation?.();
        }
        clearModuleExecCache();
        disposeAllTrackedTextures();
        // D11: Free old GPU textures immediately after queue fence to avoid 2× VRAM peak on 4K.
        textureGateway.flushPendingGpuDestroys?.();
        resetMaterialMapsState();
      });
      await timeTexturePipelinePhase('reset', async () => {
        engine.reset();
      });
    } else {
      await timeTexturePipelinePhase('reset', async () => {
        engine.reset(invalidation);
      });
    }

    const outputs = editor
      .getNodes()
      .filter((n) => n instanceof Nodes.OutputMaterial);

    await timeTexturePipelinePhase('dataflow', async () => {
      textureGateway.beginGpuBatch?.();
      try {
        for (const output of outputs) {
          await engine.fetch(output.id);
        }
      } finally {
        textureGateway.endGpuBatch?.();
      }
    });
    } finally {
      await flushGpuPresentCoalesce();
      await drainMaterialMapsUpdates();
      const previewSize = nodePreviewReadbackSize(getAuthoringTextureSize());
      await flushDirtyVisiblePreviews(previewSize);
      await flushGpuPresentCoalesce();
      endGpuPresentCoalesce();
      endPipelinePass();
      requestNodePreviewFlush();
      await flushNodePreviewReadbacks();
      if (invalidation === 'cold') {
        clearReadbackRegistry();
      }
      flushPendingTextureDisposals();
      if (texturePipelineTimingActive()) {
        endTexturePipelinePass();
      }
    }
  }

  const pipeline = new TexturePipelineScheduler(runProcessPass, log);

  const modules = new Modules(
    (path) => getModuleData()[path] as unknown,
    async (path, editor) => {
      const data = getModuleData()[path];

      if (!data) throw new Error("cannot find module");
      await importEditor(
        {
          process: () => undefined,
          commitPipeline: () => Promise.resolve(),
          editGraph: async (fn) => fn(),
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
    process: (id) => {
      pipeline.schedule(id);
      onGraphDocumentChange?.();
    },
    commitPipeline: () => pipeline.commit(),
    editGraph: async (fn) => {
      const result = await pipeline.editGraph(fn);
      onGraphDocumentChange?.();
      return result;
    },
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
    if (
      [
        'connectioncreated',
        'connectionremoved',
        'nodecreated',
        'noderemoved'
      ].includes(context.type)
    ) {
      pipeline.onTopologyChanged();
      onGraphDocumentChange?.();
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
    schedulePipeline: (id?: string) => pipeline.schedule(id),
    commitPipeline: () => pipeline.commit(),
    destroy: () => area.destroy(),
    layout: () => arrange.layout(),
    zoomAt
  }
}
