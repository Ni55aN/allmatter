import { debounce } from 'lodash';
import { useCallback, useEffect, useMemo, useRef } from 'react';
import styled from 'styled-components';
import { useRete } from 'rete-react-plugin';
import { getDefaultBuiltinTemplate } from '../projects/builtin-templates';
import {
  readStoredWorkspace,
  writeStoredWorkspace
} from '../project-workspace-storage';
import { resetMaterialMapsState } from '../gpu/material-maps-state';
import { clearReadbackRegistry } from '../gpu/readback-registry';
import { invalidateNodePreviewReadbacks } from '../gpu/node-preview-readback-batcher';
import { ModulesApi, useModules } from './Modules';
import { createEditor } from '../editor';
import type { GpuBackendKind, GpuTexture } from '../gpu/types';
import type { MaterialUiUpdate } from '../gpu/material-viewport';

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
  changePreview: (canvas: HTMLCanvasElement, texture?: GpuTexture | null) => void
  changeMaterial: (update: MaterialUiUpdate) => void
  log: EditorLog
}) {
  const logRef = useRef(log)
  logRef.current = log

  const modulesRef = useRef<ModulesApi | null>(null)
  const editorRef = useRef<Awaited<ReturnType<typeof createEditor>> | null>(null)

  const persistWorkspace = useMemo(
    () =>
      debounce(() => {
        const snap = modulesRef.current?.snapshot();
        if (snap) writeStoredWorkspace(snap);
      }, 800),
    []
  );

  const changeMaterialRef = useRef(changeMaterial)
  changeMaterialRef.current = changeMaterial

  const { api: modules, view: modulesView } = useModules({
    onWorkspaceChange: () => persistWorkspace(),
    onImportStart: () => {
      changeMaterialRef.current({} as import('../gpu/material-maps-state').MaterialMaps)
      resetMaterialMapsState()
      clearReadbackRegistry()
      invalidateNodePreviewReadbacks()
    },
    async opened() {
      const editor = editorRef.current
      if (!editor) return

      await editor.layout()
      editor.zoomAt()
      await editor.commitPipeline()
    }
  })
  modulesRef.current = modules

  const create = useCallback((container: HTMLElement) => createEditor(
    container,
    () => modulesRef.current!.list,
    changeMaterial,
    texture => {
      if (changePreviewRef.current) {
        changePreviewRef.current(texture.canvas, texture.texture as GpuTexture | null | undefined)
      }
    },
    (text, type) => logRef.current(text, type),
    gpuBackend,
    () => persistWorkspace()
  ), [changeMaterial, gpuBackend, persistWorkspace])
  const [container, editor] = useRete(create)
  editorRef.current = editor ?? null

  const changePreviewRef = useRef<(canvas: HTMLCanvasElement, texture?: GpuTexture | null) => void>()

  useEffect(() => {
    changePreviewRef.current = changePreview
  }, [changePreview])

  useEffect(() => {
    if (!editor) return
    modules.setDI(editor.di)
    const stored = readStoredWorkspace()
    void modules.importModules(
      stored ?? getDefaultBuiltinTemplate().modules
    )
  }, [editor])

  useEffect(() => {
    const flush = () => {
      persistWorkspace.flush();
      const snap = modulesRef.current?.snapshot();
      if (snap && Object.keys(snap).length > 0) {
        writeStoredWorkspace(snap);
      }
    };
    window.addEventListener('beforeunload', flush);
    return () => {
      window.removeEventListener('beforeunload', flush);
      persistWorkspace.flush();
    };
  }, [persistWorkspace])

  const schedulePipeline = useCallback((dirtyNodeId?: string) => {
    editor?.schedulePipeline(dirtyNodeId)
  }, [editor])

  const view = useMemo(() => (
    <Container>
      <EditorContainer ref={container} data-tour="node-editor"></EditorContainer>
      {modulesView}
    </Container>
  ), [container, modulesView])

  return useMemo(() => ({
    modules,
    schedulePipeline,
    view
  }), [modules, schedulePipeline, view])
}