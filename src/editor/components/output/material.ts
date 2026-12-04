import { ClassicPreset } from 'rete';
import { GpuTexture } from '../../../gpu/texture-gateway';
import Utils from '../../utils';
import sockets from '../../sockets';
import { DataflowNode } from 'rete-engine';
import { DiContainer } from '../../index';
import {
    recordTexturePipelinePhase,
    texturePipelineTimingActive
} from '../../texture-pipeline-timing';

type Inputs = {
    diffuse?: GpuTexture[]
    normal?: GpuTexture[]
    rough?: GpuTexture[]
    metal?: GpuTexture[]
    emis?: GpuTexture[]
    disp?: GpuTexture[]
    alpha?: GpuTexture[]
}

export class OutputMaterial extends ClassicPreset.Node implements DataflowNode {
    allocation: string[]
    width = 180
    height = 295

    static ID = 'Output material'

    constructor(private di: DiContainer) {
        super('Output material')
        this.allocation = ['Output'];

        const inp1 = new ClassicPreset.Input(sockets.image, 'Diffuse');
        const inp2 = new ClassicPreset.Input(sockets.image, 'Normal');
        const inp3 = new ClassicPreset.Input(sockets.image, 'Roughness');
        const inp4 = new ClassicPreset.Input(sockets.image, 'Metalness');
        const inp5 = new ClassicPreset.Input(sockets.image, 'Emissive');
        const inp6 = new ClassicPreset.Input(sockets.image, 'Displacement');
        const inp7 = new ClassicPreset.Input(sockets.image, 'Alpha');

        this.addInput('diffuse', inp1)
        this.addInput('normal', inp2)
        this.addInput('rough', inp3)
        this.addInput('metal', inp4)
        this.addInput('emis', inp5)
        this.addInput('disp', inp6)
        this.addInput('alpha', inp7);
    }

    async data(inputs: Inputs) {
        const diffuse = inputs['diffuse'] && Utils.isTexture(inputs['diffuse'][0])
            ? inputs['diffuse'][0]
            : Utils.createMockTexture('');
        const normal = inputs['normal'] && Utils.isTexture(inputs['normal'][0])
            ? inputs['normal'][0]
            : Utils.createMockTexture('normal');
        const roughness = inputs['rough'] && Utils.isTexture(inputs['rough'][0])
            ? inputs['rough'][0]
            : Utils.createMockTexture('');
        const metalness = inputs['metal'] && Utils.isTexture(inputs['metal'][0])
            ? inputs['metal'][0]
            : Utils.createMockTexture('');
        const emissive = inputs['emis'] && Utils.isTexture(inputs['emis'][0])
            ? inputs['emis'][0]
            : Utils.createMockTexture('');
        const displacement = inputs['disp'] && Utils.isTexture(inputs['disp'][0])
            ? inputs['disp'][0]
            : Utils.createMockTexture('');
        const alpha = inputs['alpha'] && Utils.isTexture(inputs['alpha'][0])
            ? inputs['alpha'][0]
            : Utils.createMockTexture('white');

        try {
            const readbackStart = texturePipelineTimingActive() ? performance.now() : 0;
            const maps = {
                diffuse: await Utils.textureToCanvasElement(diffuse),
                normal: await Utils.textureToCanvasElement(normal),
                roughness: await Utils.textureToCanvasElement(roughness),
                metalness: await Utils.textureToCanvasElement(metalness),
                emissive: await Utils.textureToCanvasElement(emissive),
                displacement: await Utils.textureToCanvasElement(displacement),
                alpha: await Utils.textureToCanvasElement(alpha)
            };
            if (texturePipelineTimingActive()) {
                recordTexturePipelinePhase('outputReadback', performance.now() - readbackStart);
                const uiStart = performance.now();
                this.di.updateMaterial(maps);
                recordTexturePipelinePhase('updateMaterial', performance.now() - uiStart);
            } else {
                this.di.updateMaterial(maps);
            }
        } catch (err) {
            console.error('[Output material] readback failed', err);
        }

        return {}
    }

    serialize() {
        return {}
    }
}
