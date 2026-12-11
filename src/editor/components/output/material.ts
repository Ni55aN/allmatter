import { ClassicPreset } from 'rete';
import { GpuTexture } from '../../../gpu/texture-gateway';
import Utils from '../../utils';
import sockets from '../../sockets';
import { DataflowNode } from 'rete-engine';
import type { DiContainer } from '../../di-container';
import {
    mockTextureForSlot,
    resolveMaterialMaps,
    resolveMaterialViewportMaps,
    usesGpuMaterialViewport,
    type MaterialMapSlot
} from '../../../gpu/material-maps-state';
import {
    recordTexturePipelinePhase,
    texturePipelineTimingActive
} from '../../texture-pipeline-timing';
import { getAuthoringTextureSize } from '../../../store';
import { authoringReadbackSize } from '../../../gpu/preview-readback-size';
import { trackMaterialViewportUpdate } from '../../../gpu/material-maps-pending';

type Inputs = {
    diffuse?: GpuTexture[]
    normal?: GpuTexture[]
    rough?: GpuTexture[]
    metal?: GpuTexture[]
    emis?: GpuTexture[]
    disp?: GpuTexture[]
    alpha?: GpuTexture[]
}

function pickTexture(inputs: Inputs, key: keyof Inputs, slot: MaterialMapSlot): GpuTexture {
    const row = inputs[key];
    if (!row) return mockTextureForSlot(slot);
    let candidate: unknown = row;
    if (Array.isArray(candidate)) candidate = candidate[0];
    if (Array.isArray(candidate)) candidate = candidate[0];
    if (Utils.isTexture(candidate)) return candidate;
    return mockTextureForSlot(slot);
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
        const slots: { slot: MaterialMapSlot; texture: GpuTexture }[] = [
            { slot: 'diffuse', texture: pickTexture(inputs, 'diffuse', 'diffuse') },
            { slot: 'normal', texture: pickTexture(inputs, 'normal', 'normal') },
            { slot: 'roughness', texture: pickTexture(inputs, 'rough', 'roughness') },
            { slot: 'metalness', texture: pickTexture(inputs, 'metal', 'metalness') },
            { slot: 'emissive', texture: pickTexture(inputs, 'emis', 'emissive') },
            { slot: 'displacement', texture: pickTexture(inputs, 'disp', 'displacement') },
            { slot: 'alpha', texture: pickTexture(inputs, 'alpha', 'alpha') }
        ];

        try {
            const readbackStart = texturePipelineTimingActive() ? performance.now() : 0;
            const readback = authoringReadbackSize(getAuthoringTextureSize());
            const slotRows = slots.map(({ slot, texture }) => ({ slot, texture }));

            if (usesGpuMaterialViewport()) {
                const viewportPromise = resolveMaterialViewportMaps(slotRows, readback, readback).then(
                    (viewport) => {
                        if (texturePipelineTimingActive()) {
                            recordTexturePipelinePhase(
                                'outputReadback',
                                performance.now() - readbackStart
                            );
                            const uiStart = performance.now();
                            this.di.updateMaterial(viewport);
                            recordTexturePipelinePhase('updateMaterial', performance.now() - uiStart);
                        } else {
                            this.di.updateMaterial(viewport);
                        }
                        return viewport;
                    }
                );
                trackMaterialViewportUpdate(viewportPromise);
                viewportPromise.catch((err) =>
                    console.error('[Output material] material viewport failed', err)
                );
            } else {
                const mapsPromise = resolveMaterialMaps(slotRows, readback, readback).then((maps) => {
                    if (texturePipelineTimingActive()) {
                        recordTexturePipelinePhase(
                            'outputReadback',
                            performance.now() - readbackStart
                        );
                        const uiStart = performance.now();
                        this.di.updateMaterial(maps);
                        recordTexturePipelinePhase('updateMaterial', performance.now() - uiStart);
                    } else {
                        this.di.updateMaterial(maps);
                    }
                    return maps;
                });
                trackMaterialViewportUpdate(
                    mapsPromise.then((maps) => ({ mode: 'canvas' as const, maps }))
                );
                mapsPromise.catch((err) =>
                    console.error('[Output material] readback failed', err)
                );
            }
        } catch (err) {
            console.error('[Output material] setup failed', err);
        }

        return {}
    }

    serialize() {
        return {}
    }
}