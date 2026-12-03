import { ClassicPreset } from 'rete';
import type { GpuTexture } from '../../gpu/texture-gateway';

export class Preview extends ClassicPreset.Control {
    texture: null | GpuTexture = null

    constructor(public onUpdate: () => void, public onClick: (texture: { canvas: HTMLCanvasElement }) => void) {
        super()
    }

    setTexture(texture: GpuTexture) {
        this.texture = texture
        this.onUpdate()
    }
}
