import { useEffect, useRef } from 'react'
import { Preview } from './preview'
import type { GpuTexture } from '../../gpu/texture-gateway'
import { resolveTextureReadback, textureGateway } from '../../gpu/texture-gateway'
import { legacyStore } from '../../store';

export function PreviewUI(props: { data: Preview }) {
    const width = 140
    const height = 140
    const ref = useRef<HTMLDivElement>(null)

    async function texture2canvas(texture: GpuTexture, w: number, h: number): Promise<HTMLCanvasElement> {
        const canvas = new textureGateway.Canvas(w, h);
        await Promise.resolve(canvas.drawTexture(texture, 0, 0, w, h));
        return resolveTextureReadback(canvas.toCanvas(w, h));
    }

    useEffect(() => {
        if (!props.data.texture) return
        const node = ref.current
        if (!node) return
        const size = legacyStore.textureSize
        let cancelled = false
        texture2canvas(props.data.texture, size, size)
            .then((canvas) => {
                if (cancelled || !ref.current) return
                canvas.style.width = '100%'
                ref.current.innerHTML = ''
                ref.current.appendChild(canvas)
            })
            .catch((err) => {
                if (cancelled) return
                console.error('[PreviewUI] texture readback failed', err)
            })
        return () => {
            cancelled = true
        }
    }, [props.data.texture])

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
                texture2canvas(props.data.texture, legacyStore.textureSize, legacyStore.textureSize)
                    .then((canvas) => props.data.onClick({ canvas }))
                    .catch((err) => console.error('[PreviewUI] texture readback failed', err))
            }}
        />
    )
}