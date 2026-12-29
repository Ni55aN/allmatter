import './App.css'
import { Layout, MenuProps, message } from 'antd';
import styled from 'styled-components'
import { Workspace } from './components/Workspace';
import { useCallback, useEffect, useRef, useState } from 'react';
import { About } from './components/About';
import { TemplatePickerModal } from './components/TemplatePickerModal';
import type { BuiltinTemplate } from './projects/builtin-templates';
import { getAuthoringTextureSize, setAuthoringTextureSize } from './store';
import { EditorLog, useEditor } from './components/NodeEditor';
import { MaterialPreview } from './components/MaterialPreview';
import { MaterialPreviewWebGpu } from './components/material-preview-webgpu';
import { TextureViewer } from './components/TextureViewer';
import { Tour } from './tour';
import { InteractiveMenuItem } from './components/shared/InteractiveMenuItem';
import { Header } from './components/Header';
import { useProjectPicker } from './project-picker';
import { useProjectSaver } from './project-saver';
import { useMapsSaver } from './maps-saver';
import { Model } from './components/settings/Model';
import { TextureSize } from './components/settings/TextureSize';
import { GpuBackend } from './components/settings/GpuBackend';
import { Menu } from './components/Menu';
import type { ModulesApi } from './components/Modules';
import type { GpuBackendKind, GpuTexture } from './gpu/types';
import {
  isWebGpuAvailable,
  readStoredGpuBackend,
  writeStoredGpuBackend
} from './gpu/gpu-backend-preference';
import { clearReadbackRegistry } from './gpu/readback-registry';
import { clearLifecycleTracking } from './gpu/texture-lifecycle';
import { resetPreviewHosts } from './gpu/preview-host-registry';
import { clearModuleExecCache } from './editor/module-runtime-cache';
import { exportMaterialMapsAsCanvases, resetMaterialMapsState } from './gpu/material-maps-state';
import type { MaterialUiUpdate, MaterialViewportUpdate } from './gpu/material-viewport';
import { isCanvasMaterialViewport, isLegacyMaterialMapsUpdate } from './gpu/material-viewport';
import { invalidateNodePreviewReadbacks } from './gpu/node-preview-readback-batcher';
import { authoringReadbackSize } from './gpu/preview-readback-size';
import { clearStoredWorkspace } from './project-workspace-storage';

const Content = styled(Layout.Content)`
  flex: 1%;
  background: white;
  line-height: initial;
  padding: 0.5em;
`

type EditorSessionProps = {
  gpuBackend: GpuBackendKind
  modelName: string
  file: unknown
  onMaps: (maps: Record<string, HTMLCanvasElement>) => void
  log: EditorLog
  modulesRef: React.MutableRefObject<ModulesApi | null>
  onSchedulePipelineReady: (schedule: (dirtyNodeId?: string) => void) => void
}

function EditorSession({
  gpuBackend,
  modelName,
  file,
  onMaps,
  log,
  modulesRef,
  onSchedulePipelineReady
}: EditorSessionProps) {
  const [maps, setMaps] = useState<Record<string, HTMLCanvasElement>>({})
  const [gpuViewport, setGpuViewport] = useState<MaterialViewportUpdate | null>(null)
  const [preview, setPreview] = useState(() => document.createElement('canvas'))
  const [previewGpuTexture, setPreviewGpuTexture] = useState<GpuTexture | null>(null)

  const changeMaterial = useCallback((next: MaterialUiUpdate) => {
    if (isLegacyMaterialMapsUpdate(next)) {
      setMaps(next)
      setGpuViewport({ mode: 'canvas', maps: next })
      onMaps(next)
      const diffuse = next.diffuse
      if (diffuse && diffuse.width > 0 && diffuse.height > 0) {
        setPreview(diffuse)
        setPreviewGpuTexture(null)
      }
      return
    }
    if (isCanvasMaterialViewport(next)) {
      setMaps(next.maps)
      setGpuViewport(next)
      onMaps(next.maps)
      const diffuse = next.maps.diffuse
      if (diffuse && diffuse.width > 0 && diffuse.height > 0) {
        setPreview(diffuse)
        setPreviewGpuTexture(null)
      }
      return
    }
    setGpuViewport(next)
    if (next.maps.diffuse) {
      setPreviewGpuTexture(next.maps.diffuse)
    }
  }, [onMaps])

  const changePreview = useCallback((canvas: HTMLCanvasElement, texture?: GpuTexture | null) => {
    if (gpuBackend === 'webgpu' && texture) {
      setPreviewGpuTexture(texture)
      return
    }
    setPreviewGpuTexture(null)
    setPreview(canvas)
  }, [gpuBackend])

  const editor = useEditor({
    gpuBackend,
    changePreview,
    changeMaterial,
    log
  })

  useEffect(() => {
    setMaps({})
    setGpuViewport(null)
    setPreviewGpuTexture(null)
    clearLifecycleTracking();
    resetPreviewHosts();
    clearModuleExecCache();
    resetMaterialMapsState();
    clearReadbackRegistry();
  }, [gpuBackend]);

  useEffect(() => {
    modulesRef.current = editor.modules
  }, [editor.modules, modulesRef])

  useEffect(() => {
    onSchedulePipelineReady(editor.schedulePipeline)
  }, [editor.schedulePipeline, onSchedulePipelineReady])

  const fileLoadedRef = useRef<unknown>(null)
  useEffect(() => {
    if (!file || file === fileLoadedRef.current) return
    fileLoadedRef.current = file
    editor.modules.importModules(file)
  }, [file, editor.modules])

  return (
    <Workspace
      materialPreview={
        gpuBackend === 'webgpu' && gpuViewport ? (
          <MaterialPreviewWebGpu geometry={modelName} viewport={gpuViewport} />
        ) : (
          <MaterialPreview
            geometry={modelName}
            maps={maps}
            canvasTextureFlipY={true}
          />
        )
      }
      texturePreview={<TextureViewer canvas={preview} gpuTexture={previewGpuTexture} />}
      editor={editor.view}
    />
  )
}

function App() {
  const [openAbout, setOpenAbout] = useState(false)
  const [templatePickerOpen, setTemplatePickerOpen] = useState(false)
  const schedulePipelineRef = useRef<(dirtyNodeId?: string) => void>(() => undefined)
  const onSchedulePipelineReady = useCallback((schedule: (dirtyNodeId?: string) => void) => {
    schedulePipelineRef.current = schedule
  }, [])
  const onTextureSizeChange = useCallback((size: number) => {
    setAuthoringTextureSize(size)
    resetMaterialMapsState()
    clearReadbackRegistry()
    invalidateNodePreviewReadbacks()
    schedulePipelineRef.current()
  }, [])
  const [modelName, setModelName] = useState('cube')
  const [gpuBackend, setGpuBackend] = useState<GpuBackendKind>(readStoredGpuBackend)
  const [tour] = useState(new Tour())
  const [open, file] = useProjectPicker()
  const [save] = useProjectSaver('project.json')
  const [saveTextures] = useMapsSaver('allmatter_[name].png')
  const [messageApi, contextHolder] = message.useMessage()
  const [maps, setMaps] = useState<Record<string, any>>({})
  const modulesRef = useRef<ModulesApi | null>(null)

  const log = useCallback<EditorLog>((text, type) => {
    if (type === 'error') messageApi.error(text)
  }, [messageApi])

  const openBuiltinTemplate = useCallback(async (template: BuiltinTemplate) => {
    if (!modulesRef.current) {
      messageApi.warning('Editor is not ready yet')
      return
    }
    clearStoredWorkspace()
    setMaps({})
    try {
      await modulesRef.current.importModules(template.modules)
    } catch (err) {
      console.error('[template] import failed', err)
      messageApi.error('Failed to load template')
    }
  }, [messageApi])

  const requestGpuBackend = (next: GpuBackendKind) => {
    if (next === gpuBackend) return
    if (next === 'webgpu' && !isWebGpuAvailable()) {
      messageApi.error('WebGPU is not available in this browser')
      return
    }
    writeStoredGpuBackend(next)
    setGpuBackend(next)
    setMaps({})
  }

  const items: MenuProps['items'] = [
    {
      label: 'Project',
      key: 'project',
      children: [
        {
          label: 'New',
          key: 'new',
          onClick() {
            void modulesRef.current?.clear()
            clearStoredWorkspace()
          }
        },
        {
          label: 'Open',
          key: 'open',
          onClick() {
            open()
          }
        },
        {
          label: 'Open from template',
          key: 'open-template',
          onClick() {
            setTemplatePickerOpen(true)
          }
        },
        {
          label: 'Save',
          key: 'save',
          onClick() {
            if (modulesRef.current) save(modulesRef.current.list)
          }
        },
        {
          label: 'Export maps',
          key: 'export maps',
          onClick: () => {
            void (async () => {
              if (gpuBackend === 'webgpu') {
                const size = authoringReadbackSize(getAuthoringTextureSize());
                const exportMaps = await exportMaterialMapsAsCanvases(size, size);
                saveTextures(exportMaps);
                return;
              }
              saveTextures(maps);
            })();
          }
        },
      ]
    },
    {
      label: 'Edit',
      key: 'edit',
      children: [
        {
          label: (
            <InteractiveMenuItem label="Texture size">
              <TextureSize min={8} max={12} onChange={onTextureSizeChange} />
            </InteractiveMenuItem>
          ),
          style: { height: 'auto' },
          key: 'texture-size'
        },
        {
          label: (
            <InteractiveMenuItem label="3D model">
              <Model onChange={setModelName} />
            </InteractiveMenuItem>
          ),
          style: { height: 'auto' },
          key: '3d-model'
        },
        {
          label: (
            <InteractiveMenuItem label="GPU API">
              <GpuBackend value={gpuBackend} onChange={requestGpuBackend} />
            </InteractiveMenuItem>
          ),
          style: { height: 'auto' },
          key: 'gpu-api'
        }
      ]
    },
    {
      label: 'Help',
      key: 'help',
      children: [
        {
          label: 'Guide',
          key: 'guide',
          onClick() {
            tour.start()
          }
        },
        {
          label: 'About',
          key: 'about',
          onClick() {
            setOpenAbout(true)
          }
        }
      ]
    }
  ]

  return (
    <Layout style={{ display: 'flex', height: '100vh' }}>
      {contextHolder}
      <Header
        menu={<Menu mode="horizontal" items={items} data-tour="menu" />}
      />
      <Content>
        <EditorSession
          key={gpuBackend}
          gpuBackend={gpuBackend}
          modelName={modelName}
          onSchedulePipelineReady={onSchedulePipelineReady}
          file={file}
          onMaps={setMaps}
          log={log}
          modulesRef={modulesRef}
        />
      </Content>
      <About open={openAbout} hide={() => setOpenAbout(false)} />
      <TemplatePickerModal
        open={templatePickerOpen}
        onClose={() => setTemplatePickerOpen(false)}
        onSelect={openBuiltinTemplate}
      />
    </Layout>
  )
}

export default App