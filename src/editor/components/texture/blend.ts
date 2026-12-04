import { ClassicPreset } from 'rete';
import { CommonTexture } from '../../common/components/texture';
import Utils from '../../utils';
import sockets from '../../sockets';
import { DataflowNode } from 'rete-engine';
import type { DiContainer } from '../../di-container';

export class Blend extends CommonTexture implements DataflowNode {
    allocation: string[]
    width = 180
    height = 310

    static ID = 'blend'

    constructor(di: DiContainer) {
        super('Blend', di)
        this.allocation = ['Texture'];

        const inp1 = new ClassicPreset.Input(sockets.image, 'Image');
        const inp2 = new ClassicPreset.Input(sockets.image, 'Image');
        const inp3 = new ClassicPreset.Input(sockets.image, 'Mask')

        this.addInput('image1', inp1)
        this.addInput('image2', inp2)
        this.addInput('mask', inp3);
    }

    async data(inputs: Record<string, unknown[] | undefined>) {
        const image1 = inputs.image1 && Utils.isTexture(inputs.image1[0])
            ? inputs.image1[0]
            : Utils.createMockTexture('');
        const image2 = inputs.image2 && Utils.isTexture(inputs.image2[0])
            ? inputs.image2[0]
            : Utils.createMockTexture('');

        const result = Utils.createMockCanvas();
        result.blend(image1, image2, '0.5 * a + 0.5 * b');

        const image = await Utils.canvasToGpuTexture(result, this.id);
        this.updatePreview(image);

        return { image };
    }

    serialize() {
        return {}
    }
}
