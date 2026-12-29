import { NodeEditor } from 'rete';
import { DataflowEngine } from 'rete-engine';
import { AreaExtensions, AreaPlugin } from 'rete-area-plugin';
import { AutoArrangePlugin, Presets as ArrangePresets } from 'rete-auto-arrange-plugin'
import { ConnectionPlugin, Presets as ConnectionPresets } from 'rete-connection-plugin';
import { ContextMenuExtra, ContextMenuPlugin } from 'rete-context-menu-plugin';
import { createContextMenuItems } from './node-registry';
import { ReactArea2D, ReactPlugin, Presets } from 'rete-react-plugin';
import { createRoot } from "react-dom/client";
import * as Nodes from './components';
import { Preview, type PreviewClickPayload } from './controls/preview';
import { PreviewUI } from './controls/PreviewUI';
import { ColorPicker } from './controls/color-picker';
import { ColorPickerUI } from './controls/ColorPickerUI';
import { importEditor } from './import-export';
import { Modules } from './modules';
import type { Node } from './types';
import type { DiContainer, Schemes } from './di-container';
import type { GpuBackendKind } from '../gpu/types';
import type { MaterialViewportUpdate } from '../gpu/material-viewport';
import { textureGateway } from '../gpu/texture-gateway';
import { flushPendingTextureDisposals } from '../gpu/texture-lifecycle';
import { configurePipelineSessionModuleReset, pipelineSession } from '../gpu/pipeline-session';
import { clearModuleRuntimeCache } from './module-runtime-cache';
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
import { drainMaterialMapsUpdates } from '../gpu/material-maps-pending';
import { clearReadbackRegistry } from '../gpu/readback-registry';
import {
  configurePreviewHostSizeGetter,
  flushDirtyVisiblePreviews
} from '../gpu/preview-host-registry';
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
  updateMaterial: (update: MaterialViewportUpdate) => void,
  updatePreview: (texture: PreviewClickPayload) => void,
  log: (message: string, type: "info" | "error") => void,
  gpuBackend: GpuBackendKind = 'webgl2',
  onGraphDocumentChange?: () => void
) {
  configurePreviewHostSizeGetter(getAuthoringTextureSize);
  configurePipelineSessionModuleReset(clearModuleRuntimeCache);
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
      pipelineSession.resetForDeviceLost();
      engine.reset();
    });
  }

  async function runProcessPass(invalidation: PipelineInvalidation) {
    if (gpuBackend === 'webgpu') {
      await textureGateway.init('webgpu');
    }
    beginPipelinePass();
    try {
      const coldPass = invalidation === 'cold';

      if (texturePipelineTimingActive()) {
        beginTexturePipelinePass(gpuBackend, {
          incremental: !coldPass,
          dirtyNodeId: coldPass ? undefined : invalidation
        });
      }

      if (coldPass) {
        await timeTexturePipelinePhase('disposeTextures', async () => {
          await pipelineSession.runColdCleanup();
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
      try {
        await drainMaterialMapsUpdates();
        const previewSize = nodePreviewReadbackSize(getAuthoringTextureSize());
        await flushDirtyVisiblePreviews(previewSize);
      } finally {
        endPipelinePass();
        if (invalidation === 'cold') {
          clearReadbackRegistry();
        }
        flushPendingTextureDisposals();
        if (texturePipelineTimingActive()) {
          endTexturePipelinePass();
        }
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
    items: createContextMenuItems(di)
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
    destroy: () => {
      deviceLostUnsubscribe?.();
      pipeline.dispose();
      area.destroy();
    },
    layout: () => arrange.layout(),
    zoomAt
  }
}
