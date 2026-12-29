import { ClassicPreset } from 'rete';
import type { GpuTexture } from '../../../gpu/texture-gateway';
import sockets from '../../sockets';
import { Preview } from '../../controls/preview';
import Utils from '../../utils';
import type { DiContainer } from '../../di-container';

export class CommonTexture extends ClassicPreset.Node {

    constructor(label: string, di: DiContainer) {
        super(label)

        const out = new ClassicPreset.Output(sockets.image, 'Image');
        const ctrl: Preview = new Preview(() => di.updateControl(ctrl.id), di.updatePreview)

        this.addControl('preview', ctrl)
        this.addOutput('image', out);
    }

    updatePreview(texture: GpuTexture) {
        if (!Utils.isTexture(texture))
            throw new Error('Expected GPU texture handle');

        (this.controls['preview'] as Preview).setTexture(texture)
    }
}
