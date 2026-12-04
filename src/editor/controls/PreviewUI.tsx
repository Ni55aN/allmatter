import { useEffect, useRef, useState } from 'react'
import { Preview } from './preview'
import type { GpuTexture } from '../../gpu/texture-gateway'
import { readTextureToCanvasElement } from '../../gpu/readback-registry'
import {
  getAuthoringTextureSize,
  subscribeAuthoringTextureSize
} from '../../store';
import {
  NODE_PREVIEW_DISPLAY_CSS_PX,
  nodePreviewReadbackSize
} from '../../gpu/preview-readback-size';
import { scheduleNodePreviewReadback } from '../../gpu/node-preview-readback-batcher';
import { whenPipelineIdle } from '../pipeline-idle';

export function PreviewUI(props: { data: Preview }) {
    const width = NODE_PREVIEW_DISPLAY_CSS_PX
    const height = NODE_PREVIEW_DISPLAY_CSS_PX
    const ref = useRef<HTMLDivElement>(null)
    const visibleRef = useRef(true)
    const displayedCanvasRef = useRef<HTMLCanvasElement | null>(null)
    const [authoringSize, setAuthoringSize] = useState(getAuthoringTextureSize)

    useEffect(() => subscribeAuthoringTextureSize(() => {
        setAuthoringSize(getAuthoringTextureSize())
    }), [])

    useEffect(() => {
        const texture = props.data.texture
        const root = ref.current
        if (!root) return

        let cancelled = false

        const show = (canvas: HTMLCanvasElement) => {
            if (cancelled || !ref.current || !visibleRef.current) return
            const expected = nodePreviewReadbackSize(authoringSize)
            if (canvas.width !== expected || canvas.height !== expected) {
                console.warn(
                    `[PreviewUI] readback ${canvas.width}×${canvas.height}, expected ${expected}×${expected} (Texture size)`
                )
            }
            canvas.style.width = '100%'
            displayedCanvasRef.current = canvas
            ref.current.innerHTML = ''
            ref.current.appendChild(canvas)
        }

        const queueReadback = () => {
            if (cancelled || !texture || !visibleRef.current) return
            scheduleNodePreviewReadback(texture, show)
        }

        const observer = new IntersectionObserver(
            (entries) => {
                visibleRef.current = Boolean(entries[0]?.isIntersecting)
                if (visibleRef.current) {
                    whenPipelineIdle().then(queueReadback)
                }
            },
            { root: null, threshold: 0.05 }
        )
        observer.observe(root)
        whenPipelineIdle().then(queueReadback)

        return () => {
            cancelled = true
            displayedCanvasRef.current = null
            observer.disconnect()
        }
    }, [props.data.texture, authoringSize])

    return (
        <div
            ref={ref}
            style={{ width: `${width}px`, height: `${height}px` }}
            onPointerDown={e => {
                e.stopPropagation()
                if (!props.data.texture) {
                    props.data.onClick({ canvas: document.createElement('canvas') })
                    return
                }
                const shown = displayedCanvasRef.current
                if (shown && shown.width > 0 && shown.height > 0) {
                    props.data.onClick({ canvas: shown })
                    return
                }
                const size = nodePreviewReadbackSize(getAuthoringTextureSize())
                readTextureToCanvasElement(props.data.texture, size, size)
                    .then((canvas) => props.data.onClick({ canvas }))
                    .catch((err) => console.error('[PreviewUI] texture click canvas failed', err))
            }}
        />
    )
}