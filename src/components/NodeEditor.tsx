import { useCallback, useEffect, useMemo, useRef } from 'react';
import styled from 'styled-components';
import { useRete } from 'rete-react-plugin';
import guideEditor from '../assets/projects/guide.json'
import { ModulesApi, useModules } from './Modules';
import { createEditor } from '../editor';
import type { GpuBackendKind } from '../gpu/types';

const Container = styled.div`
  width: 100%;
  height: 100%;
  position: relative;
`

const EditorContainer = styled.div`
  width: 100%;
  height: 100%;
  position: relative;

  input[type="color"] {
    border-radius: 0;
    padding: 0 2px;
    width: 140px;
    height: 140px;
  }
`

export type EditorLog = (text: string, type: 'info' | 'error') => void

export function useEditor({
  gpuBackend,
  changePreview,
  changeMaterial,
  log
}: {
  gpuBackend: GpuBackendKind
  changePreview: (canvas: HTMLCanvasElement) => void
  changeMaterial: (maps: Record<string, any>) => void
  log: EditorLog
}) {
  const logRef = useRef(log)
  logRef.current = log

  const modulesRef = useRef<ModulesApi | null>(null)
  const editorRef = useRef<Awaited<ReturnType<typeof createEditor>> | null>(null)

  const { api: modules, view: modulesView } = useModules({
    async opened() {
      const editor = editorRef.current
      if (!editor) return

      await editor.layout()
      editor.zoomAt()
      editor.process()
    }
  })
  modulesRef.current = modules

  const create = useCallback((container: HTMLElement) => createEditor(
    container,
    () => modulesRef.current!.list,
    changeMaterial,
    texture => {
      if (changePreviewRef.current) changePreviewRef.current(texture.canvas)
    },
    (text, type) => logRef.current(text, type),
    gpuBackend
  ), [changeMaterial, gpuBackend])
  const [container, editor] = useRete(create)
  editorRef.current = editor ?? null

  const changePreviewRef = useRef<(canvas: HTMLCanvasElement) => void>()

  useEffect(() => {
    changePreviewRef.current = changePreview
  }, [changePreview])

  useEffect(() => {
    if (!editor) return
    modules.setDI(editor.di)
    modules.importModules(guideEditor)
  }, [editor])

  const process = useCallback(() => {
    editor?.process()
  }, [editor])

  const view = useMemo(() => (
    <Container>
      <EditorContainer ref={container} data-tour="node-editor"></EditorContainer>
      {modulesView}
    </Container>
  ), [container, modulesView])

  return useMemo(() => ({
    modules,
    process,
    view
  }), [modules, process, view])
}