import { useEffect, useRef, useState } from 'react';
import styled from 'styled-components';
import {
  AmbientLight,
  BoxGeometry,
  Color,
  CubeTextureLoader,
  DoubleSide,
  LinearSRGBColorSpace,
  Mesh,
  MeshPhysicalMaterial,
  NoToneMapping,
  PerspectiveCamera,
  PointLight,
  RenderTarget,
  Scene,
  SphereGeometry,
  WebGPURenderer
} from 'three/webgpu';
import type { BufferGeometry } from 'three/webgpu';
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js';
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js';
import type { MaterialMapSlot } from '../gpu/material-maps-state';
import type { MaterialGpuMaps } from '../gpu/material-viewport';
import type { MaterialViewportUpdate } from '../gpu/material-viewport';
import {
  copySlotsToThreeRenderTargets,
  ensureSlotRenderTarget,
  mapSlotColorSpace
} from '../gpu/bind-texturity-three-gpu-texture';
import { textureHandleId } from '../gpu/texture-handle-id';
import { textureGateway } from '../gpu/texture-gateway';
import { waitForTexturityWebGPUDevice } from '../gpu/wait-texturity-webgpu-device';
import {
  createBuiltinPreviewGeometry,
  MATERIAL_MAP_SLOTS,
  PREVIEW_AMBIENT_INTENSITY,
  PREVIEW_CAMERA_FAR,
  PREVIEW_CAMERA_FOV,
  PREVIEW_CAMERA_NEAR,
  PREVIEW_CAMERA_POS,
  PREVIEW_DISPLACEMENT_SCALE,
  PREVIEW_LIGHT_1_POS,
  PREVIEW_LIGHT_2_POS,
  PREVIEW_POINT_LIGHT_INTENSITY,
  previewEnvUrls,
  SLOT_TO_MAP,
  type MapMaterialKey
} from './material-preview/shared';

const Styles = styled.div`
  position: relative;
  width: 100%;
  height: 100%;
`;

/** Imperative WebGPU canvas mount — keep free of React children so re-renders do not remove the canvas. */
const CanvasMount = styled.div`
  width: 100%;
  height: 100%;
`;

function gpuViewportKey(viewport: MaterialViewportUpdate): string {
  if (viewport.mode !== 'gpu') return 'canvas';
  return MATERIAL_MAP_SLOTS.map((slot) => textureHandleId(viewport.maps[slot])).join('|');
}

function firstMeshGeometry(object: { children: unknown[] }): BufferGeometry | null {
  for (const child of object.children) {
    const candidate = child as { geometry?: BufferGeometry };
    if (candidate.geometry?.attributes?.position) {
      return candidate.geometry;
    }
  }
  return null;
}

class MaterialPreviewWebGpuDriver {
  private readonly scene = new Scene();
  private readonly camera: PerspectiveCamera;
  private renderer!: WebGPURenderer;
  private controls!: OrbitControls;
  private takeControlListener: ((e: Event) => void) | null = null;
  private mesh: Mesh<BufferGeometry, MeshPhysicalMaterial>;
  private readonly material: MeshPhysicalMaterial;
  private disposed = false;
  private geometryLoadSeq = 0;
  private activeGeometryName: string | null = null;
  private rendering = false;
  private renderRequested = false;
  readonly ready: Promise<void>;

  constructor(private readonly host: HTMLElement, initialGeometry = 'cube') {
    this.camera = new PerspectiveCamera(
      PREVIEW_CAMERA_FOV,
      1,
      PREVIEW_CAMERA_NEAR,
      PREVIEW_CAMERA_FAR
    );
    this.camera.position.set(...PREVIEW_CAMERA_POS);
    this.material = new MeshPhysicalMaterial({
      // Match main's PBR multipliers so roughnessMap/metalnessMap drive full specular contrast.
      roughness: 1.0,
      metalness: 1.0,
      color: new Color(1, 1, 1),
      side: DoubleSide,
      transparent: false
    });
    this.mesh = new Mesh<BufferGeometry, MeshPhysicalMaterial>(undefined, this.material);
    this.scene.add(this.mesh);
    this.createLights();
    // Apply built-in geometry synchronously before initRenderer()'s first renderNow()
    // so Three.js TSL never warns about missing position/normal attributes.
    if (this.applyPreviewGeometry(initialGeometry)) {
      this.activeGeometryName = initialGeometry.toLowerCase();
    }
    this.ready = this.initRenderer();
    this.loadEnvMap('envMap/', '.jpg');
    if (this.activeGeometryName === null) {
      this.loadGeometry(initialGeometry);
    }
  }

  private async initRenderer(): Promise<void> {
    try {
      const device = await waitForTexturityWebGPUDevice(60_000, () => this.disposed);
      if (this.disposed) return;
      const renderer = new WebGPURenderer({
        antialias: true,
        alpha: true,
        device
      });
      renderer.setClearColor(new Color(0x000000), 0);
      renderer.outputColorSpace = LinearSRGBColorSpace;
      renderer.toneMapping = NoToneMapping;
      await renderer.init();
      if (this.disposed) {
        renderer.dispose();
        return;
      }
      this.renderer = renderer;
      const { domElement } = renderer;
      domElement.style.display = 'block';
      domElement.style.width = '100%';
      domElement.style.height = '100%';
      this.host.appendChild(domElement);
      this.controls = this.createControls(domElement);
      this.resizeWhenSized(undefined, undefined, 0, false);
      if (!this.disposed) {
        await this.renderNow();
      }
    } catch (error) {
      if (this.disposed) return;
      const err = error instanceof Error ? error : new Error(String(error));
      console.error('[MaterialPreview] WebGPU init failed', err);
      throw err;
    }
  }

  private replaceMeshGeometry(next: BufferGeometry): void {
    const previousMesh = this.mesh;
    const previousGeometry = previousMesh.geometry;
    // Three.js r170 WebGPURenderer caches RenderObjects per Mesh; swapping the Mesh guarantees
    // the new geometry's vertex buffers and bind group are rebuilt cleanly.
    const nextMesh = new Mesh<BufferGeometry, MeshPhysicalMaterial>(next, this.material);
    this.scene.remove(previousMesh);
    this.scene.add(nextMesh);
    this.mesh = nextMesh;
    previousGeometry?.dispose();
  }

  private createLights() {
    this.scene.add(new AmbientLight(0xffffff, PREVIEW_AMBIENT_INTENSITY));
    const light = new PointLight(0xffffff, PREVIEW_POINT_LIGHT_INTENSITY, 0, 0);
    light.position.set(...PREVIEW_LIGHT_1_POS);
    this.scene.add(light);
    const light2 = new PointLight(0xffffff, PREVIEW_POINT_LIGHT_INTENSITY, 0, 0);
    light2.position.set(...PREVIEW_LIGHT_2_POS);
    this.scene.add(light2);
  }

  private createControls(domElement: HTMLCanvasElement) {
    const takeControl = (e: Event) => {
      e.stopPropagation();
      this.controls.update();
    };
    this.takeControlListener = takeControl;
    this.host.addEventListener('wheel', takeControl);
    this.host.addEventListener('mousedown', takeControl);

    const controls = new OrbitControls(this.camera, domElement);
    controls.target.set(0, 0, 0);
    controls.addEventListener('change', () => {
      void this.render().catch(() => undefined);
    });
    controls.update();
    return controls;
  }

  private applyPreviewGeometry(name: string): boolean {
    const next = createBuiltinPreviewGeometry(name, BoxGeometry, SphereGeometry);
    if (!next) return false;
    this.replaceMeshGeometry(next);
    return true;
  }

  loadGeometry(name: string) {
    const normalized = name.toLowerCase();
    if (normalized === this.activeGeometryName) return;
    const seq = ++this.geometryLoadSeq;
    void this.ready
      .then(() => {
        if (this.disposed || seq !== this.geometryLoadSeq) return;
        if (this.applyPreviewGeometry(name)) {
          this.activeGeometryName = normalized;
          void this.renderNow().catch(() => undefined);
          return;
        }
        new OBJLoader().load(
          `models/${normalized}.obj`,
          (object) => {
            if (this.disposed || seq !== this.geometryLoadSeq) return;
            const geometry = firstMeshGeometry(object);
            if (!geometry) {
              console.warn('[MaterialPreview] OBJ has no mesh geometry:', name);
              return;
            }
            this.replaceMeshGeometry(geometry);
            this.activeGeometryName = normalized;
            void this.renderNow().catch(() => undefined);
          },
          undefined,
          (err) => {
            if (!this.disposed) console.error('[MaterialPreview] OBJ load failed:', name, err);
          }
        );
      })
      .catch(() => undefined);
  }

  private loadEnvMap(path: string, format: string) {
    const cube = new CubeTextureLoader().load(previewEnvUrls(path, format), () => {
      if (this.disposed) return;
      void this.render().catch(() => undefined);
    });
    cube.colorSpace = LinearSRGBColorSpace;
    this.scene.environment = cube;
  }

  private clearMaterialMaps() {
    const material = this.mesh.material;
    let changed = false;
    for (const mapName of Object.values(SLOT_TO_MAP)) {
      if (material[mapName] !== null) {
        material[mapName] = null;
        changed = true;
      }
    }
    this.slotSignatures.clear();
    if (material.displacementScale !== 0 || material.displacementBias !== 0) {
      material.displacementScale = 0;
      material.displacementBias = 0;
      changed = true;
    }
    if (changed) {
      material.needsUpdate = true;
    }
  }

  async update(viewport: MaterialViewportUpdate | null) {
    try {
      await this.ready;
      if (this.disposed) return;
      if (!viewport || viewport.mode !== 'gpu') {
        this.clearMaterialMaps();
        await this.renderNow();
        return;
      }
      await this.applyGpuMaps(viewport.maps);
    } catch (error) {
      if (!this.disposed) {
        console.error('[MaterialPreview] WebGPU viewport update failed', error);
      }
    }
  }

  private readonly slotTargets = new Map<MapMaterialKey, RenderTarget>();
  private readonly slotSignatures = new Map<MapMaterialKey, string>();

  private async applyGpuMaps(maps: MaterialGpuMaps) {
    if (this.disposed) return;
    textureGateway.flushGpuBatch?.();
    if (!textureGateway.isTexture(maps.diffuse)) {
      this.clearMaterialMaps();
      await this.renderNow();
      return;
    }
    const material = this.mesh.material;
    const entries = Object.entries(SLOT_TO_MAP) as [MaterialMapSlot, MapMaterialKey][];
    const copies: Array<{ srcGpu: GPUTexture; dstRt: RenderTarget; width: number; height: number }> = [];
    let materialChanged = false;

    for (const [slot, mapName] of entries) {
      if (mapName === 'alphaMap' && !material.transparent) {
        if (material.alphaMap !== null) {
          material.alphaMap = null;
          materialChanged = true;
        }
        this.slotSignatures.delete('alphaMap');
        continue;
      }
      const handle = maps[slot];
      if (!textureGateway.isTexture(handle)) {
        if (material[mapName] !== null) {
          material[mapName] = null;
          materialChanged = true;
        }
        this.slotSignatures.delete(mapName);
        if (mapName === 'displacementMap') {
          material.displacementScale = 0;
          material.displacementBias = 0;
        }
        continue;
      }
      const size = textureGateway.readWebGPUTextureSize?.(handle);
      if (!size || size.width <= 1 || size.height <= 1) {
        if (material[mapName] !== null) {
          material[mapName] = null;
          materialChanged = true;
        }
        this.slotSignatures.delete(mapName);
        if (mapName === 'displacementMap') {
          material.displacementScale = 0;
          material.displacementBias = 0;
        }
        continue;
      }
      const sig = `${textureHandleId(handle)}|${size.width}x${size.height}`;
      if (this.slotSignatures.get(mapName) === sig && material[mapName] !== null) {
        continue;
      }
      const colorSpace = mapSlotColorSpace(mapName);
      const existing = this.slotTargets.get(mapName) ?? null;
      const rt = ensureSlotRenderTarget(this.renderer, existing, size.width, size.height, colorSpace);
      this.slotTargets.set(mapName, rt);
      if (material[mapName] !== rt.texture) {
        material[mapName] = rt.texture;
        materialChanged = true;
      }
      if (mapName === 'displacementMap') {
        material.displacementScale = PREVIEW_DISPLACEMENT_SCALE;
        material.displacementBias = 0;
      }
      const srcGpu = textureGateway.unwrapWebGPUTexture?.(handle);
      if (srcGpu) {
        copies.push({ srcGpu, dstRt: rt, width: size.width, height: size.height });
        this.slotSignatures.set(mapName, sig);
      }
    }

    copySlotsToThreeRenderTargets(this.renderer, copies);
    if (materialChanged) {
      material.needsUpdate = true;
    }
    await this.renderNow();
  }

  private async renderNow(): Promise<void> {
    if (this.disposed || !this.renderer) return;
    if (this.rendering) {
      this.renderRequested = true;
      return;
    }
    this.rendering = true;
    try {
      do {
        this.renderRequested = false;
        if (this.disposed) break;
        await this.renderer.renderAsync(this.scene, this.camera);
      } while (this.renderRequested && !this.disposed);
    } finally {
      this.rendering = false;
    }
  }

  async render() {
    try {
      await this.ready;
    } catch {
      return;
    }
    await this.renderNow();
  }

  resize(w?: number, h?: number) {
    void this.ready
      .then(() => this.resizeWhenSized(w, h))
      .catch(() => undefined);
  }

  private resizeWhenSized(w?: number, h?: number, attempt = 0, shouldRender = true) {
    if (this.disposed || !this.renderer) return;
    w = typeof w === 'number' ? w : this.host.clientWidth;
    h = typeof h === 'number' ? h : this.host.clientHeight;
    if ((w < 1 || h < 1) && attempt < 120) {
      requestAnimationFrame(() => this.resizeWhenSized(undefined, undefined, attempt + 1, shouldRender));
      return;
    }
    if (w < 1 || h < 1) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, true);
    if (shouldRender) {
      void this.renderNow().catch(() => undefined);
    }
  }

  dispose() {
    this.disposed = true;
    if (this.takeControlListener) {
      this.host.removeEventListener('wheel', this.takeControlListener);
      this.host.removeEventListener('mousedown', this.takeControlListener);
      this.takeControlListener = null;
    }
    const finalize = () => {
      for (const rt of this.slotTargets.values()) {
        rt.dispose();
      }
      this.slotTargets.clear();
      this.slotSignatures.clear();
      const env = this.scene.environment as { dispose?: () => void } | null;
      env?.dispose?.();
      this.scene.environment = null;
      const bg = this.scene.background as { dispose?: () => void } | null;
      bg?.dispose?.();
      this.scene.background = null;
      this.controls?.dispose();
      this.renderer?.dispose();
      this.renderer?.domElement.remove();
      this.mesh.geometry?.dispose();
      this.mesh.material.dispose();
    };
    void this.ready.finally(finalize).catch(() => undefined);
  }
}

export function MaterialPreviewWebGpu({
  geometry,
  viewport
}: {
  geometry: string;
  viewport: MaterialViewportUpdate | null;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const driverRef = useRef<MaterialPreviewWebGpuDriver>();
  const geometryRef = useRef(geometry);
  geometryRef.current = geometry;
  const [initError, setInitError] = useState<string | null>(null);
  const viewportKey = viewport ? gpuViewportKey(viewport) : 'none';

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    setInitError(null);
    const driver = new MaterialPreviewWebGpuDriver(host, geometryRef.current);
    driverRef.current = driver;
    void driver.ready.catch((error: unknown) => {
      const message = error instanceof Error ? error.message : String(error);
      setInitError(message);
    });
    const onResize = () => driver.resize();
    window.addEventListener('resize', onResize);
    const ro = new ResizeObserver(onResize);
    ro.observe(host);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', onResize);
      driver.dispose();
      driverRef.current = undefined;
    };
  }, []);

  useEffect(() => {
    void driverRef.current?.update(viewport);
  }, [viewport, viewportKey]);

  useEffect(() => {
    driverRef.current?.loadGeometry(geometry);
  }, [geometry]);

  return (
    <Styles data-tour="material-preview">
      <CanvasMount ref={hostRef} />
      {initError ? (
        <span
          style={{
            position: 'absolute',
            inset: 0,
            padding: '0.5em',
            fontSize: 12,
            color: '#a33',
            pointerEvents: 'none',
            background: 'rgba(255,255,255,0.92)',
            zIndex: 1
          }}
        >
          WebGPU preview: {initError}
        </span>
      ) : null}
    </Styles>
  );
}