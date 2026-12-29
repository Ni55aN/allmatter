import { useEffect, useRef } from 'react';
import styled from 'styled-components';

import * as THREE from 'three';
import { textureGateway } from '../gpu/texture-gateway';
import {
  createBuiltinPreviewGeometry,
  isPreviewDataMap,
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
import { OrbitControls } from 'three/examples/jsm/controls/OrbitControls.js'
import { OBJLoader } from 'three/examples/jsm/loaders/OBJLoader.js'

const Styles = styled.div`
  width: 100%;
  height: 100%;
`

class MaterialPreviewFacade {
  scene: THREE.Scene
  camera: THREE.PerspectiveCamera
  renderer: THREE.WebGLRenderer

  controls: OrbitControls
  private takeControlListener: ((e: Event) => void) | null = null
  private disposed = false
  private geometryLoadSeq = 0

  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>

  constructor(
    private el: HTMLElement,
    private canvasTextureFlipY: boolean,
    initialGeometry = 'cube'
  ) {
    this.el = el;

    this.scene = new THREE.Scene();
    this.camera = this.createCamera();
    this.renderer = this.createRenderer();

    this.controls = this.createControls();

    this.mesh = this.createMesh();

    this.createLights();
    this.loadEnvMap('envMap/', '.jpg');
    this.loadGeometry(initialGeometry);

    this.resize();
  }

  createCamera() {
    const camera = new THREE.PerspectiveCamera(
      PREVIEW_CAMERA_FOV,
      Math.max(1, this.el.clientWidth) / Math.max(1, this.el.clientHeight),
      PREVIEW_CAMERA_NEAR,
      PREVIEW_CAMERA_FAR
    );

    camera.position.set(...PREVIEW_CAMERA_POS);

    return camera;
  }

  createRenderer() {
    const r = new THREE.WebGLRenderer({
      antialias: true,
      alpha: true,
      preserveDrawingBuffer: true
    });

    this.el.appendChild(r.domElement);
    r.setClearColor(0x000000, 0);
    r.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    r.outputColorSpace = THREE.LinearSRGBColorSpace;

    return r;
  }

  createLights() {
    this.scene.add(new THREE.AmbientLight(0xffffff, PREVIEW_AMBIENT_INTENSITY));

    const light = new THREE.PointLight(0xffffff, PREVIEW_POINT_LIGHT_INTENSITY, 0, 0);
    light.position.set(...PREVIEW_LIGHT_1_POS);
    this.scene.add(light);

    const light2 = new THREE.PointLight(0xffffff, PREVIEW_POINT_LIGHT_INTENSITY, 0, 0);
    light2.position.set(...PREVIEW_LIGHT_2_POS);
    this.scene.add(light2);
  }

  /** Densely subdivided rounded cube — smooth bevel normals prevent displacement tearing at edges. */
  private applyPreviewGeometry(name: string) {
    const next = createBuiltinPreviewGeometry(name, THREE.BoxGeometry, THREE.SphereGeometry);
    if (!next) return false;
    const previous = this.mesh.geometry;
    this.mesh.geometry = next;
    previous?.dispose();
    this.render();
    return true;
  }

  loadGeometry(name: string) {
    const seq = ++this.geometryLoadSeq;
    if (this.applyPreviewGeometry(name)) return;

    new OBJLoader().load(`models/${name.toLowerCase()}.obj`, object => {
      if (this.disposed || seq !== this.geometryLoadSeq) return;
      const child = object.children[0];
      if (child instanceof THREE.Mesh) {
        const previous = this.mesh.geometry;
        this.mesh.geometry = child.geometry;
        previous?.dispose();
        this.render();
      }
    });
  }

  createControls() {
    const takeControl = (e: Event) => {
      e.stopPropagation();
      this.controls.update();
    };
    this.takeControlListener = takeControl;

    const controls = new OrbitControls(this.camera, this.renderer.domElement);

    controls.addEventListener('change', () => this.render());

    controls.target = new THREE.Vector3(0, 0, 0);
    controls.update();

    this.el.addEventListener('wheel', takeControl);
    this.el.addEventListener('mousedown', takeControl);

    return controls;
  }

  createMesh() {
    const mesh = new THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>();

    this.scene.add(mesh);
    mesh.material = new THREE.MeshPhysicalMaterial();
    // Match main's PBR multipliers so roughnessMap/metalnessMap drive full specular contrast.
    mesh.material.roughness = 1.0;
    mesh.material.metalness = 1.0;
    mesh.material.emissive.setRGB(0, 0, 0);
    // Alpha map + transparency breaks depth (faces look detached) on Guide PBR.
    mesh.material.transparent = false;
    mesh.material.side = THREE.DoubleSide;
    mesh.material.alphaTest = 0;
    return mesh;
  }

  loadEnvMap(path: string, format: string) {
    const reflectionmesh = new THREE.CubeTextureLoader().load(previewEnvUrls(path, format), () => {
      if (this.disposed) return;
      this.render();
    });
    reflectionmesh.colorSpace = THREE.LinearSRGBColorSpace;
    this.scene.environment = reflectionmesh;
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  resize(w?: number, h?: number) {
    w = typeof w === 'number' ? w : this.el.clientWidth;
    h = typeof h === 'number' ? h : this.el.clientHeight;
    if (w < 1 || h < 1) return;

    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.render();
  }

  updateMap(src: HTMLCanvasElement | undefined, mapName: MapMaterialKey) {
    if (!src || src.width < 1 || src.height < 1) return
    const material = this.mesh.material
    const previous = material[mapName]
    const desiredFlipY =
      mapName === 'normalMap'
        ? false
        : textureGateway.getBackendKind() === 'webgpu'
          ? false
          : this.canvasTextureFlipY;

    if (previous instanceof THREE.CanvasTexture) {
      const prevImg = previous.image as HTMLCanvasElement | undefined;
      if (prevImg === src && previous.flipY === desiredFlipY) {
        return;
      }
      const sameShape =
        prevImg &&
        prevImg.width === src.width &&
        prevImg.height === src.height &&
        previous.flipY === desiredFlipY;
      if (sameShape) {
        previous.image = src;
        previous.needsUpdate = true;
        if (mapName === 'displacementMap') {
          material.displacementScale = PREVIEW_DISPLACEMENT_SCALE;
          material.displacementBias = 0;
        }
        return;
      }
    }

    const texture = new THREE.CanvasTexture(src)
    if (previous instanceof THREE.Texture) {
      previous.dispose()
    }
    texture.colorSpace = isPreviewDataMap(mapName) ? THREE.NoColorSpace : THREE.LinearSRGBColorSpace;
    texture.flipY = desiredFlipY;
    texture.anisotropy = 8;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    material[mapName] = texture;
    if (mapName === 'displacementMap') {
      material.displacementScale = PREVIEW_DISPLACEMENT_SCALE;
      material.displacementBias = 0;
    }
    this.mesh.material.needsUpdate = true;
  }

  private clearMaterialMaps(shouldRender = true) {
    const material = this.mesh.material;
    for (const slot of Object.values(SLOT_TO_MAP)) {
      const previous = material[slot];
      if (previous instanceof THREE.Texture) {
        previous.dispose();
      }
      material[slot] = null;
    }
    material.displacementScale = 0;
    material.displacementBias = 0;
    material.needsUpdate = true;
    if (shouldRender) this.render();
  }

  update(maps: Record<string, HTMLCanvasElement>) {
    const hasDiffuse = Boolean(maps.diffuse && maps.diffuse.width > 0 && maps.diffuse.height > 0);
    if (!hasDiffuse) {
      this.clearMaterialMaps(true);
      return;
    }
    this.updateMap(maps.diffuse, 'map');
    this.updateMap(maps.normal, 'normalMap');
    this.updateMap(maps.roughness, 'roughnessMap');
    this.updateMap(maps.metalness, 'metalnessMap');
    this.updateMap(maps.emissive, 'emissiveMap');
    this.updateMap(maps.displacement, 'displacementMap');
    if (this.mesh.material.transparent) {
      this.updateMap(maps.alpha, 'alphaMap');
    } else {
      const previous = this.mesh.material.alphaMap;
      if (previous instanceof THREE.Texture) previous.dispose();
      this.mesh.material.alphaMap = null;
    }
    if (!maps.displacement?.width) {
      this.mesh.material.displacementScale = 0;
      this.mesh.material.displacementBias = 0;
    }
    this.render();
  }

  dispose() {
    this.disposed = true;
    if (this.takeControlListener) {
      this.el.removeEventListener('wheel', this.takeControlListener);
      this.el.removeEventListener('mousedown', this.takeControlListener);
      this.takeControlListener = null;
    }
    this.clearMaterialMaps(false);
    this.controls.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    if (this.scene.environment instanceof THREE.Texture) {
      this.scene.environment.dispose();
      this.scene.environment = null;
    }
    if (this.scene.background instanceof THREE.Texture) {
      this.scene.background.dispose();
      this.scene.background = null;
    }
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }
}

export function MaterialPreview({
  geometry,
  maps,
  canvasTextureFlipY = true
}: {
  geometry: string
  maps: Record<string, HTMLCanvasElement>
  canvasTextureFlipY?: boolean
}) {
  const ref = useRef<HTMLDivElement>(null)
  const preview = useRef<MaterialPreviewFacade>()
  const geometryRef = useRef(geometry)
  geometryRef.current = geometry

  useEffect(() => {
    if (!ref.current) return

    try {
      preview.current = new MaterialPreviewFacade(ref.current, canvasTextureFlipY, geometryRef.current);
    } catch (error) {
      console.error('[MaterialPreview] failed to create WebGL preview', error);
      return;
    }

    const resize = () => preview.current?.resize()
    window.addEventListener('resize', resize);
    const ro = new ResizeObserver(resize);
    ro.observe(ref.current);
    return () => {
      ro.disconnect();
      window.removeEventListener('resize', resize)
      preview.current?.dispose();
      preview.current = undefined;
    }
  }, [canvasTextureFlipY])

  useEffect(() => {
    preview.current?.update(maps)
  }, [maps, canvasTextureFlipY])

  useEffect(() => {
    if (preview.current) {
      preview.current.loadGeometry(geometry)
    }
  }, [geometry])

  return (
    <Styles ref={ref} data-tour="material-preview"></Styles>
  )
}