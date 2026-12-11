import { ClassicPreset } from 'rete';
import type { GpuTexture } from '../../gpu/texture-gateway';

export class Preview extends ClassicPreset.Control {
    texture: null | GpuTexture = null
    /** Bumped when GPU output changes — Rete control identity is stable. */
    revision = 0

    constructor(public onUpdate: () => void, public onClick: (texture: { canvas: HTMLCanvasElement }) => void) {
        super()
    }

    setTexture(texture: GpuTexture) {
        this.texture = texture
        this.revision += 1
        this.onUpdate()
    }
}
