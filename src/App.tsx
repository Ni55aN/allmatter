import './App.css'
import { Layout, MenuProps, message } from 'antd';
import styled from 'styled-components'
import { Workspace } from './components/Workspace';
import { useCallback, useEffect, useRef, useState } from 'react';
import { About } from './components/About';
import { legacyStore } from './store';
import { EditorLog, useEditor } from './components/NodeEditor';
import { MaterialPreview } from './components/MaterialPreview';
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
import type { GpuBackendKind } from './gpu/types';
import {
  isWebGpuAvailable,
  readStoredGpuBackend,
  writeStoredGpuBackend
} from './gpu/gpu-backend-preference';

const Content = styled(Layout.Content)`
  flex: 1%;
  background: white;
  line-height: initial;
  padding: 0.5em;
`

type EditorSessionProps = {
  gpuBackend: GpuBackendKind
  textureSize: number
  modelName: string
  file: unknown
  onMaps: (maps: Record<string, any>) => void
  log: EditorLog
  modulesRef: React.MutableRefObject<ModulesApi | null>
}

function EditorSession({
  gpuBackend,
  textureSize,
  modelName,
  file,
  onMaps,
  log,
  modulesRef
}: EditorSessionProps) {
  const [maps, setMaps] = useState<Record<string, any>>({})
  const [preview, setPreview] = useState(() => document.createElement('canvas'))

  const changeMaterial = useCallback((next: Record<string, any>) => {
    setMaps(next)
    onMaps(next)
  }, [onMaps])

  const editor = useEditor({
    gpuBackend,
    changePreview: setPreview,
    changeMaterial,
    log
  })

  useEffect(() => {
    modulesRef.current = editor.modules
  }, [editor.modules, modulesRef])

  const processRef = useRef(editor.process)
  processRef.current = editor.process

  useEffect(() => {
    legacyStore.textureSize = textureSize
    processRef.current()
  }, [textureSize])

  const fileLoadedRef = useRef<unknown>(null)
  useEffect(() => {
    if (!file || file === fileLoadedRef.current) return
    fileLoadedRef.current = file
    editor.modules.importModules(file)
  }, [file, editor.modules])

  return (
    <Workspace
      materialPreview={
        <MaterialPreview
          geometry={modelName}
          maps={maps}
          canvasTextureFlipY
        />
      }
      texturePreview={<TextureViewer canvas={preview} />}
      editor={editor.view}
    />
  )
}

function App() {
  const [openAbout, setOpenAbout] = useState(false)
  const [textureSize, setTextureSize] = useState(legacyStore.textureSize)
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
            modulesRef.current?.clear()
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
            saveTextures(maps)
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
              <TextureSize min={8} max={12} onChange={setTextureSize} />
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
          textureSize={textureSize}
          modelName={modelName}
          file={file}
          onMaps={setMaps}
          log={log}
          modulesRef={modulesRef}
        />
      </Content>
      <About open={openAbout} hide={() => setOpenAbout(false)} />
    </Layout>
  )
}

export default App