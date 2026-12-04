/** Opaque GPU texture handle — not tied to WebGL or WebGPU concrete types. */
export type GpuTexture = unknown;

export type GpuBackendKind = 'webgl' | 'webgl2' | 'webgpu';

export type EmptyTexturePreset = '' | 'normal' | 'white';

/** WebGL returns sync canvas; WebGPU readback may be async. */
export type TextureReadback = HTMLCanvasElement | Promise<HTMLCanvasElement>;

export interface TextureCanvas {
  blur(texture: GpuTexture, radius?: number): TextureCanvas;
  drawTexture(
    texture: GpuTexture,
    x: number | number[],
    y?: number,
    w?: number,
    h?: number
  ): TextureCanvas | Promise<TextureCanvas>;
  noise(): TextureCanvas;
  drawCircle(r?: number): TextureCanvas;
  drawBricks(count?: number, margin?: number): TextureCanvas;
  fillStyle(color: number[]): TextureCanvas;
  blend(texture: GpuTexture, b: unknown, expression: string): TextureCanvas;
  transform(texture: GpuTexture, tx?: number, ty?: number, repeat?: number): TextureCanvas;
  normalMap(texture: GpuTexture, scale?: number): TextureCanvas;
  toTexture(): GpuTexture | Promise<GpuTexture>;
  toCanvas(w: number, h: number): TextureReadback;
}

export type TextureCanvasConstructor = new (
  w: number,
  h: number,
  clearColor?: number[]
) => TextureCanvas;

export async function resolveTextureReadback(
  readback: TextureReadback
): Promise<HTMLCanvasElement> {
  if (
    readback !== null &&
    typeof readback === 'object' &&
    'then' in readback &&
    typeof (readback as Promise<HTMLCanvasElement>).then === 'function'
  ) {
    return await readback;
  }
  return readback as HTMLCanvasElement;
}