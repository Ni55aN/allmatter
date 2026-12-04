import { useCallback, useMemo, useRef, useState } from 'react';
import styled from 'styled-components';
import { ModuleItem } from './ModuleItem';
import { exportEditor, importEditor } from '../editor/import-export';
import { DiContainer } from '../editor';
import { Button } from 'antd';

const Styles = styled.div`
  position: absolute;
  left: 12px;
  top: 12px;
  font-family: Gill Sans, sans-serif;
  display: grid;
  gap: 1em;
`

const initialData = () => ({ nodes: [], connections: [] });

export type ModulesApi = ReturnType<typeof useModules>['api']

export function useModules({
  opened,
  onWorkspaceChange,
  onImportStart
}: {
  opened: () => void;
  onWorkspaceChange?: () => void;
  onImportStart?: () => void;
}) {
    const [list, setList] = useState<Record<string, any>>({})
    const listRef = useRef<Record<string, any>>({})
    const diRef = useRef<DiContainer>()
    const current = useRef<null | string>(null)
    const sorted = Object.keys(list).sort((a, b) => a < b ? -1 : 1)

    function getEditor() {
        if (!diRef.current?.editor) throw new Error('editor')

        return diRef.current?.editor
    }
    const sync = useCallback(function sync() {
        if (!current.current) return

        listRef.current[current.current] = exportEditor(getEditor());
    }, [])

    const snapshot = useCallback(function snapshot() {
        sync();
        return { ...listRef.current };
    }, [sync])

    const notifyWorkspaceChange = useCallback(() => {
        onWorkspaceChange?.();
    }, [onWorkspaceChange])

    const rename = useCallback(function rename(from: string, to: string) {
        const item = listRef.current[from];

        delete listRef.current[from]
        listRef.current[to] = item

        if (current.current === from) current.current = to
        setList({ ...listRef.current })
        notifyWorkspaceChange()
    }, [notifyWorkspaceChange])

    const openModule = useCallback(async function openModule(name: string) {
        sync()
        current.current = name

        if (!diRef.current) throw new Error('diRef.current')

        await diRef.current.editGraph(async () => {
            await diRef.current!.editor.clear()
            await importEditor(diRef.current!, listRef.current[name])
        })
        opened()
    }, [opened, sync])

    const addModule = useCallback(function addModule(name?: string, data?: any) {
        name = name || 'module' + Object.keys(listRef.current).length;
        data = data || initialData();

        listRef.current[name] = data
        setList({ ...listRef.current })
        notifyWorkspaceChange()
    }, [notifyWorkspaceChange])

    const getCurrent = useCallback(function getCurrent() {
        if (!current.current) return null
        return listRef.current[current.current];
    }, [])

    const clear = useCallback(async function clear() {
        Object.keys(listRef.current).map(name => delete listRef.current[name])

        current.current = null

        await getEditor().clear()
        setList(listRef.current)
        notifyWorkspaceChange()
    }, [notifyWorkspaceChange])

    const setDI = useCallback((di: DiContainer) => {
        diRef.current = di
    }, [])

    const importModules = useCallback(async function importModules(target: Record<string, any>) {
        if (!diRef.current) throw new Error('diRef.current')

        onImportStart?.()
        const first = Object.keys(target)[0]

        await diRef.current.editGraph(async () => {
            Object.keys(listRef.current).forEach((name) => delete listRef.current[name])
            current.current = null
            await getEditor().clear()
            Object.entries(target).forEach(([name, data]) => {
                listRef.current[name] = data
            })
            setList({ ...listRef.current })
        })

        if (first) await openModule(first)
        notifyWorkspaceChange()
    }, [openModule, notifyWorkspaceChange, onImportStart])

    const api = useMemo(() => ({
        get list() {
            sync();
            return listRef.current;
        },
        setDI,
        addModule,
        rename,
        openModule,
        sync,
        snapshot,
        getCurrent,
        clear,
        importModules
    }), [list, setDI, addModule, rename, openModule, sync, snapshot, getCurrent, clear, importModules])

    const view = useMemo(() => (
        <Styles>
            {sorted.map(name => (
                <ModuleItem
                    key={name}
                    name={name}
                    rename={args => rename(args.from, args.to)}
                    select={name => openModule(name)}
                >
                    {name}
                </ModuleItem>
            ))}
            <Button onClick={() => addModule()} size='small'>+</Button>
        </Styles>
    ), [sorted, rename, openModule, addModule])

    return { api, view }
}