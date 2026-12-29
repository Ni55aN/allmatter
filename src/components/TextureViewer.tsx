import { useEffect, useRef } from 'react';
import styled from 'styled-components'
import type { GpuTexture } from '../gpu/types';
import { textureGateway } from '../gpu/texture-gateway';

function extractPointerCoords(e: MouseEvent | TouchEvent): [number, number] {
  if (typeof TouchEvent !== 'undefined' && e instanceof TouchEvent && e.touches[0]) {
    return [e.touches[0].clientX, e.touches[0].clientY];
  }
  const me = e as MouseEvent;
  return [me.clientX, me.clientY];
}

export class TexturePreview {
  scale = 1
  position: [number, number] = [0, 0];
  mouse: null | [number, number] = null;
  private sourceCanvas: HTMLCanvasElement | null = null;
  private readonly viewCanvas: HTMLCanvasElement;
  private readonly ctx: CanvasRenderingContext2D | null;
  private readonly boundDown: (e: MouseEvent | TouchEvent) => void;
  private readonly boundMove: (e: MouseEvent | TouchEvent) => void;
  private readonly boundUp: () => void;
  private readonly boundWheel: (e: WheelEvent) => void;

  constructor(private el: HTMLElement) {
    this.viewCanvas = document.createElement('canvas');
    this.viewCanvas.style.width = '100%';
    this.viewCanvas.style.height = '100%';
    this.viewCanvas.style.display = 'block';
    this.ctx = this.viewCanvas.getContext('2d');
    this.el.replaceChildren(this.viewCanvas);

    this.boundDown = (e) => this.handleDown(e);
    this.boundMove = (e) => this.handleMove(e);
    this.boundUp = () => this.handleUp();
    this.boundWheel = (e) => {
      const d = 0.2 * Math.sign(-e.deltaY);
      this.scale = Math.max(0.1, this.scale * (1 + d));
      this.draw();
    };

    this.handleEvents();
    this.resize();
  }

  handleEvents() {
    this.el.addEventListener('wheel', this.boundWheel, { passive: true });
    this.el.addEventListener('mousedown', this.boundDown);
    window.addEventListener('mousemove', this.boundMove);
    window.addEventListener('mouseup', this.boundUp);

    this.el.addEventListener('touchstart', this.boundDown, { passive: true });
    this.el.addEventListener('touchmove', this.boundMove, { passive: false });
    this.el.addEventListener('touchend', this.boundUp);
    this.el.addEventListener('touchcancel', this.boundUp);
  }

  destroy() {
    this.el.removeEventListener('wheel', this.boundWheel);
    this.el.removeEventListener('mousedown', this.boundDown);
    window.removeEventListener('mousemove', this.boundMove);
    window.removeEventListener('mouseup', this.boundUp);

    this.el.removeEventListener('touchstart', this.boundDown);
    this.el.removeEventListener('touchmove', this.boundMove);
    this.el.removeEventListener('touchend', this.boundUp);
    this.el.removeEventListener('touchcancel', this.boundUp);
  }

  extractCoords(e: MouseEvent | TouchEvent): [number, number] {
    return extractPointerCoords(e);
  }

  handleDown(e: MouseEvent | TouchEvent) {
    this.mouse = this.extractCoords(e);
  }

  handleMove(e: MouseEvent | TouchEvent) {
    if (!this.mouse) return;
    e.preventDefault();
    const [x, y] = this.extractCoords(e);

    this.position[0] += x - this.mouse[0];
    this.position[1] += y - this.mouse[1];
    this.mouse = [x, y];
    this.draw();
  }

  handleUp() {
    this.mouse = null;
  }

  update(canvas: HTMLCanvasElement) {
    this.sourceCanvas = canvas;
    this.draw();
  }

  resize() {
    const w = Math.max(1, this.el.clientWidth);
    const h = Math.max(1, this.el.clientHeight);
    if (this.viewCanvas.width !== w) this.viewCanvas.width = w;
    if (this.viewCanvas.height !== h) this.viewCanvas.height = h;
    this.draw();
  }

  private draw() {
    const ctx = this.ctx;
    const src = this.sourceCanvas;
    const vw = this.viewCanvas.width;
    const vh = this.viewCanvas.height;
    if (!ctx || vw < 1 || vh < 1) return;
    ctx.clearRect(0, 0, vw, vh);
    if (!src || src.width < 1 || src.height < 1) return;

    const pattern = ctx.createPattern(src, 'repeat');
    if (!pattern) return;

    const baseScale = vw > vh ? vh / src.height : vw / src.width;
    const effectiveScale = baseScale * this.scale;
    const matrix = new DOMMatrix()
      .translate(this.position[0], this.position[1])
      .scale(effectiveScale, effectiveScale);
    pattern.setTransform(matrix);

    ctx.fillStyle = pattern;
    ctx.fillRect(0, 0, vw, vh);
  }
}

const Styles = styled.div`
  width: 100%;
  height: 100%;
`

export function TextureViewer({
  canvas,
  gpuTexture
}: {
  canvas: HTMLCanvasElement;
  gpuTexture?: GpuTexture | null;
}) {
  const ref = useRef<HTMLDivElement>(null)
  const preview = useRef<TexturePreview>()
  const webgpuCanvasRef = useRef<HTMLCanvasElement | null>(null)
  const gpuTextureRef = useRef<GpuTexture | null | undefined>(gpuTexture)
  const canvasRef = useRef<HTMLCanvasElement>(canvas)
  gpuTextureRef.current = gpuTexture
  canvasRef.current = canvas
  const panZoomRef = useRef<{ scale: number; x: number; y: number; mouse: null | [number, number] }>({
    scale: 1,
    x: 0,
    y: 0,
    mouse: null
  })
  const isWebGpuDirect = Boolean(
    gpuTexture &&
    textureGateway.getBackendKind() === 'webgpu' &&
    textureGateway.presentRepeatedTexture
  );

  const drawWebGpu = useRef<() => void>(() => undefined)

  useEffect(() => {
    if (!isWebGpuDirect || !ref.current) {
      if (webgpuCanvasRef.current) {
        textureGateway.unconfigureDisplayCanvas?.(webgpuCanvasRef.current);
        webgpuCanvasRef.current = null;
      }
      drawWebGpu.current = () => undefined;
      return;
    }
    const container = ref.current;
    let viewCanvas = webgpuCanvasRef.current;
    if (!viewCanvas || viewCanvas.parentElement !== container) {
      if (viewCanvas) {
        textureGateway.unconfigureDisplayCanvas?.(viewCanvas);
      }
      viewCanvas = document.createElement('canvas');
      viewCanvas.style.width = '100%';
      viewCanvas.style.height = '100%';
      viewCanvas.style.display = 'block';
      webgpuCanvasRef.current = viewCanvas;
      container.replaceChildren(viewCanvas);
    }

    const state = panZoomRef.current;
    const draw = () => {
      const activeTexture = gpuTextureRef.current;
      if (!viewCanvas || !activeTexture) return;
      const w = Math.max(1, container.clientWidth);
      const h = Math.max(1, container.clientHeight);
      textureGateway.presentRepeatedTexture?.(activeTexture, viewCanvas, w, h, state.x, state.y, state.scale);
    };
    drawWebGpu.current = draw;

    const onWheel = (e: WheelEvent) => {
      state.scale = Math.max(0.1, state.scale * (1 + 0.2 * Math.sign(-e.deltaY)));
      draw();
    };
    const onDown = (e: MouseEvent | TouchEvent) => {
      state.mouse = extractPointerCoords(e);
    };
    const onMove = (e: MouseEvent | TouchEvent) => {
      if (!state.mouse) return;
      e.preventDefault();
      const [x, y] = extractPointerCoords(e);
      state.x += x - state.mouse[0];
      state.y += y - state.mouse[1];
      state.mouse = [x, y];
      draw();
    };
    const onUp = () => {
      state.mouse = null;
    };

    container.addEventListener('wheel', onWheel, { passive: true });
    container.addEventListener('mousedown', onDown);
    window.addEventListener('mousemove', onMove);
    window.addEventListener('mouseup', onUp);
    container.addEventListener('touchstart', onDown, { passive: true });
    container.addEventListener('touchmove', onMove, { passive: false });
    container.addEventListener('touchend', onUp);
    container.addEventListener('touchcancel', onUp);
    window.addEventListener('resize', draw);
    draw();

    return () => {
      state.mouse = null;
      drawWebGpu.current = () => undefined;
      container.removeEventListener('wheel', onWheel);
      container.removeEventListener('mousedown', onDown);
      window.removeEventListener('mousemove', onMove);
      window.removeEventListener('mouseup', onUp);
      container.removeEventListener('touchstart', onDown);
      container.removeEventListener('touchmove', onMove);
      container.removeEventListener('touchend', onUp);
      container.removeEventListener('touchcancel', onUp);
      window.removeEventListener('resize', draw);
    };
  }, [isWebGpuDirect]);

  useEffect(() => {
    if (!isWebGpuDirect) return;
    drawWebGpu.current();
  }, [isWebGpuDirect, gpuTexture]);

  useEffect(() => {
    if (isWebGpuDirect || !ref.current) return

    const instance = new TexturePreview(ref.current);
    preview.current = instance;
    instance.update(canvasRef.current);
    const resize = () => instance.resize()

    window.addEventListener('resize', resize);
    return () => {
      window.removeEventListener('resize', resize)
      instance.destroy();
      preview.current = undefined;
    }
  }, [isWebGpuDirect])

  useEffect(() => {
    if (isWebGpuDirect) return;
    preview.current?.update(canvas)
  }, [canvas, isWebGpuDirect])

  useEffect(() => {
    return () => {
      if (webgpuCanvasRef.current) {
        textureGateway.unconfigureDisplayCanvas?.(webgpuCanvasRef.current);
        webgpuCanvasRef.current = null;
      }
    };
  }, []);

  return (
    <Styles ref={ref} data-tour="texture-preview"></Styles>
  )
}
