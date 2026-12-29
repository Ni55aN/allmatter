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
  PREVIEW_CUBE_BEVEL_RADIUS,
  PREVIEW_CUBE_SEGMENTS,
  PREVIEW_CUBE_SIZE,
  roundBoxGeometryInPlace
} from '../gpu/rounded-cube-geometry';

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

type MapMaterialKey =
  | 'map'
  | 'normalMap'
  | 'roughnessMap'
  | 'metalnessMap'
  | 'emissiveMap'
  | 'displacementMap'
  | 'alphaMap';

const MATERIAL_MAP_SLOTS: MaterialMapSlot[] = [
  'diffuse',
  'normal',
  'roughness',
  'metalness',
  'emissive',
  'displacement',
  'alpha'
];

function gpuViewportKey(viewport: MaterialViewportUpdate): string {
  if (viewport.mode !== 'gpu') return 'canvas';
  return MATERIAL_MAP_SLOTS.map((slot) => textureHandleId(viewport.maps[slot])).join('|');
}

const SLOT_TO_MAP: Record<MaterialMapSlot, MapMaterialKey> = {
  diffuse: 'map',
  normal: 'normalMap',
  roughness: 'roughnessMap',
  metalness: 'metalnessMap',
  emissive: 'emissiveMap',
  displacement: 'displacementMap',
  alpha: 'alphaMap'
};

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
  private readonly mesh: Mesh<BufferGeometry, MeshPhysicalMaterial>;
  private disposed = false;
  readonly ready: Promise<void>;

  constructor(private readonly host: HTMLElement) {
    this.camera = new PerspectiveCamera(50, 1, 0.0001, 10);
    this.camera.position.set(1.2, 1.8, 3.2);
    this.mesh = this.createMesh();
    this.ready = this.initRenderer();
    this.loadEnvMap('envMap/', '.jpg');
    this.loadGeometry('cube');
  }

  private async initRenderer(): Promise<void> {
    try {
      const device = await waitForTexturityWebGPUDevice();
      const renderer = new WebGPURenderer({
        antialias: true,
        alpha: true,
        device
      });
      renderer.setClearColor(new Color(0x000000), 0);
      renderer.outputColorSpace = LinearSRGBColorSpace;
      renderer.toneMapping = NoToneMapping;
      await renderer.init();
      this.renderer = renderer;
      const { domElement } = renderer;
      domElement.style.display = 'block';
      domElement.style.width = '100%';
      domElement.style.height = '100%';
      this.host.appendChild(domElement);
      this.controls = this.createControls(domElement);
      this.resizeWhenSized();
      await renderer.renderAsync(this.scene, this.camera);
    } catch (error) {
      const err = error instanceof Error ? error : new Error(String(error));
      console.error('[MaterialPreview] WebGPU init failed', err);
      throw err;
    }
  }

  private createMesh() {
    const mesh = new Mesh<BufferGeometry, MeshPhysicalMaterial>();
    mesh.material = new MeshPhysicalMaterial({
      // Match main's PBR multipliers so roughnessMap/metalnessMap drive full specular contrast.
      roughness: 1.0,
      metalness: 1.0,
      color: new Color(1, 1, 1),
      side: DoubleSide,
      transparent: false
    });
    this.scene.add(mesh);
    this.createLights();
    return mesh;
  }

  private createLights() {
    // Match Three.js r152 legacy lighting from main (no distance decay, PI irradiance factor).
    this.scene.add(new AmbientLight(0xffffff, 0.2 * Math.PI));
    const light = new PointLight(0xffffff, 0.4 * Math.PI, 0, 0);
    light.position.set(2, 1, 2);
    this.scene.add(light);
    const light2 = new PointLight(0xffffff, 0.4 * Math.PI, 0, 0);
    light2.position.set(-2, 2, -2.5);
    this.scene.add(light2);
  }

  private createControls(domElement: HTMLCanvasElement) {
    const takeControl = (e: Event) => {
      e.stopPropagation();
      this.controls.update();
    };
    this.host.addEventListener('wheel', takeControl);
    this.host.addEventListener('mousedown', takeControl);

    const controls = new OrbitControls(this.camera, domElement);
    controls.target.set(0, 0, 0);
    controls.addEventListener('change', () => void this.render());
    controls.update();
    return controls;
  }

  private applyPreviewGeometry(name: string): boolean {
    const key = name.toLowerCase();
    const previous = this.mesh.geometry;
    if (key === 'cube') {
      const box = new BoxGeometry(
        PREVIEW_CUBE_SIZE,
        PREVIEW_CUBE_SIZE,
        PREVIEW_CUBE_SIZE,
        PREVIEW_CUBE_SEGMENTS,
        PREVIEW_CUBE_SEGMENTS,
        PREVIEW_CUBE_SEGMENTS
      );
      roundBoxGeometryInPlace(box, PREVIEW_CUBE_SIZE, PREVIEW_CUBE_BEVEL_RADIUS);
      this.mesh.geometry = box;
    } else if (key === 'sphere') {
      this.mesh.geometry = new SphereGeometry(0.95, 96, 96);
    } else {
      return false;
    }
    previous?.dispose();
    return true;
  }

  loadGeometry(name: string) {
    void this.ready.then(() => {
      if (this.applyPreviewGeometry(name)) {
        void this.render();
        return;
      }
      new OBJLoader().load(
        `models/${name.toLowerCase()}.obj`,
        (object) => {
          const geometry = firstMeshGeometry(object);
          if (!geometry) {
            console.warn('[MaterialPreview] OBJ has no mesh geometry:', name);
            return;
          }
          const previous = this.mesh.geometry;
          this.mesh.geometry = geometry;
          previous?.dispose();
          void this.render();
        },
        undefined,
        (err) => console.error('[MaterialPreview] OBJ load failed:', name, err)
      );
    });
  }

  private loadEnvMap(path: string, format: string) {
    const urls = [
      `${path}px${format}`,
      `${path}nx${format}`,
      `${path}py${format}`,
      `${path}ny${format}`,
      `${path}pz${format}`,
      `${path}nz${format}`
    ];
    const cube = new CubeTextureLoader().load(urls, () => {
      void this.render();
    });
    cube.colorSpace = LinearSRGBColorSpace;
    this.scene.environment = cube;
  }

  async update(viewport: MaterialViewportUpdate) {
    await this.ready;
    if (this.disposed) return;
    try {
      if (viewport.mode === 'gpu') {
        await this.applyGpuMaps(viewport.maps);
        return;
      }
      await this.render();
    } catch (error) {
      console.error('[MaterialPreview] WebGPU viewport update failed', error);
    }
  }

  private readonly slotTargets = new Map<MapMaterialKey, RenderTarget>();
  private readonly slotSignatures = new Map<MapMaterialKey, string>();

  private async applyGpuMaps(maps: MaterialGpuMaps) {
    await this.ready;
    textureGateway.flushGpuBatch?.();
    if (!textureGateway.isTexture(maps.diffuse)) {
      await this.render();
      return;
    }
    const material = this.mesh.material;
    const entries = Object.entries(SLOT_TO_MAP) as [MaterialMapSlot, MapMaterialKey][];
    const copies: Array<{ srcGpu: GPUTexture; dstRt: RenderTarget; width: number; height: number }> = [];
    let materialChanged = false;

    for (const [slot, mapName] of entries) {
      const handle = maps[slot];
      if (!textureGateway.isTexture(handle)) continue;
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
        material.displacementScale = 0.07;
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
    await this.render();
  }

  async render() {
    await this.ready;
    if (this.disposed) return;
    await this.renderer.renderAsync(this.scene, this.camera);
  }

  resize(w?: number, h?: number) {
    void this.ready.then(() => this.resizeWhenSized(w, h));
  }

  private resizeWhenSized(w?: number, h?: number, attempt = 0) {
    w = typeof w === 'number' ? w : this.host.clientWidth;
    h = typeof h === 'number' ? h : this.host.clientHeight;
    if ((w < 1 || h < 1) && attempt < 120) {
      requestAnimationFrame(() => this.resizeWhenSized(undefined, undefined, attempt + 1));
      return;
    }
    if (w < 1 || h < 1) return;
    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    this.renderer.setSize(w, h, true);
    void this.renderer.renderAsync(this.scene, this.camera);
  }

  dispose() {
    this.disposed = true;
    for (const rt of this.slotTargets.values()) {
      rt.dispose();
    }
    this.slotTargets.clear();
    this.slotSignatures.clear();
    void this.ready
      .then(() => {
        this.controls?.dispose();
        this.renderer?.dispose();
        this.renderer?.domElement.remove();
      })
      .catch(() => undefined);
    this.mesh.geometry?.dispose();
    this.mesh.material.dispose();
  }
}

export function MaterialPreviewWebGpu({
  geometry,
  viewport
}: {
  geometry: string;
  viewport: MaterialViewportUpdate;
}) {
  const hostRef = useRef<HTMLDivElement>(null);
  const driverRef = useRef<MaterialPreviewWebGpuDriver>();
  const viewportRef = useRef(viewport);
  const [initError, setInitError] = useState<string | null>(null);
  viewportRef.current = viewport;

  useEffect(() => {
    const host = hostRef.current;
    if (!host) return;
    setInitError(null);
    const driver = new MaterialPreviewWebGpuDriver(host);
    driverRef.current = driver;
    void driver.update(viewportRef.current);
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
  }, [viewport, gpuViewportKey(viewport)]);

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