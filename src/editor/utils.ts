import { ClassicPreset } from "rete";
import { BaseSchemes, NodeEditor, NodeId } from "rete";
import type { TextureCanvas } from '../gpu/types';
import {
  GpuTexture,
  textureGateway
} from '../gpu/texture-gateway';
import { readTextureToCanvasElement } from '../gpu/readback-registry';
import { commitNodeOutput } from '../gpu/texture-lifecycle';
import { getAuthoringTextureSize } from '../store'
import type { Schemes } from './di-container';
import { Socket } from './sockets';

export default {
    isTexture(value: unknown): value is GpuTexture {
        return textureGateway.isTexture(value);
    },
    createEmptyTexture(type: import('../gpu/types').EmptyTexturePreset) {
        return textureGateway.createEmptyTexture(type);
    },
    createMockCanvas() {
        const size = getAuthoringTextureSize();
        return new textureGateway.Canvas(size, size);
    },
    createMockTexture(type: import('../gpu/types').EmptyTexturePreset) {
        return this.createEmptyTexture(type);
    },
    async textureToCanvasElement(texture: GpuTexture): Promise<HTMLCanvasElement> {
        const w = getAuthoringTextureSize();
        const h = w;
        return readTextureToCanvasElement(texture, w, h);
    },
    async canvasToGpuTexture(canvas: TextureCanvas, ownerNodeId?: string): Promise<GpuTexture> {
        const result = canvas.toTexture();
        let texture: GpuTexture;
        if (
            result !== null &&
            typeof result === 'object' &&
            'then' in result &&
            typeof (result as Promise<GpuTexture>).then === 'function'
        ) {
            texture = await result;
        } else {
            texture = result as GpuTexture;
        }
        if (ownerNodeId) {
            commitNodeOutput(ownerNodeId, texture);
        }
        textureGateway.releaseCanvas?.(canvas);
        return texture;
    }
}

export async function removeConnections(
    editor: NodeEditor<BaseSchemes>,
    nodeId: NodeId
) {
    for (const c of [...editor.getConnections()]) {
        if (c.source === nodeId || c.target === nodeId) {
            await editor.removeConnection(c.id);
        }
    }
}

export async function clearEditor(editor: NodeEditor<BaseSchemes>) {
    for (const c of [...editor.getConnections()]) {
        await editor.removeConnection(c.id);
    }
    for (const n of [...editor.getNodes()]) {
        await editor.removeNode(n.id);
    }
}

type Input = ClassicPreset.Input<Socket>;
type Output = ClassicPreset.Output<Socket>;

export function getConnectionSockets(
    editor: NodeEditor<Schemes>,
    connection: Schemes["Connection"]
) {
    const source = editor.getNode(connection.source);
    const target = editor.getNode(connection.target);

    const output =
        source &&
        (source.outputs as Record<string, Input>)[connection.sourceOutput];
    const input =
        target && (target.inputs as unknown as Record<string, Output>)[connection.targetInput];

    return {
        source: output?.socket,
        target: input?.socket
    };
}
