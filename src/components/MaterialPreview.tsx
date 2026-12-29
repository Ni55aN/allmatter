import { useEffect, useRef } from 'react';
import styled from 'styled-components';

import * as THREE from 'three';
import { textureGateway } from '../gpu/texture-gateway';
import {
  PREVIEW_CUBE_BEVEL_RADIUS,
  PREVIEW_CUBE_SEGMENTS,
  PREVIEW_CUBE_SIZE,
  roundBoxGeometryInPlace
} from '../gpu/rounded-cube-geometry';
import { NoColorSpace } from 'three';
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

  mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshPhysicalMaterial>

  constructor(
    private el: HTMLElement,
    private canvasTextureFlipY: boolean
  ) {
    this.el = el;

    this.scene = new THREE.Scene();
    this.camera = this.createCamera();
    this.renderer = this.createRenderer();

    this.controls = this.createControls();

    this.mesh = this.createMesh();

    this.createLights();
    this.loadEnvMap('envMap/', '.jpg');
    this.loadGeometry('cube');

    this.resize();
  }

  createCamera() {
    const camera = new THREE.PerspectiveCamera(
      50,
      this.el.clientWidth / this.el.clientHeight,
      0.0001,
      10
    );

    camera.position.set(1.2, 1.8, 3.2);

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

    r.outputColorSpace = THREE.LinearSRGBColorSpace

    return r;
  }

  createLights() {
    // Match Three.js r152 legacy lighting from main (no distance decay, PI irradiance factor).
    const alight = new THREE.AmbientLight(0xffffff, 0.2 * Math.PI);

    this.scene.add(alight);

    const light = new THREE.PointLight(0xffffff, 0.4 * Math.PI, 0, 0);

    light.position.set(2, 1, 2);
    this.scene.add(light);

    const light2 = new THREE.PointLight(0xffffff, 0.4 * Math.PI, 0, 0);

    light2.position.set(-2, 2, -2.5);
    this.scene.add(light2);
  }

  /** Densely subdivided rounded cube — smooth bevel normals prevent displacement tearing at edges. */
  private applyPreviewGeometry(name: string) {
    const key = name.toLowerCase();
    const previous = this.mesh.geometry;
    if (key === 'cube') {
      const box = new THREE.BoxGeometry(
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
      this.mesh.geometry = new THREE.SphereGeometry(0.95, 96, 96);
    } else {
      return false;
    }
    previous?.dispose();
    this.render();
    return true;
  }

  loadGeometry(name: string) {
    if (this.applyPreviewGeometry(name)) return;

    new OBJLoader().load(`models/${name.toLowerCase()}.obj`, object => {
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

    const controls = new OrbitControls(this.camera, this.renderer.domElement);

    controls.addEventListener('change', this.render.bind(this));

    controls.target = new THREE.Vector3(0, 0, 0);
    controls.update();

    this.el.addEventListener('wheel', takeControl.bind(this));
    this.el.addEventListener('mousedown', takeControl.bind(this));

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
    const urls = [
      path + 'px' + format,
      path + 'nx' + format,
      path + 'py' + format,
      path + 'ny' + format,
      path + 'pz' + format,
      path + 'nz' + format
    ];

    const reflectionmesh = new THREE.CubeTextureLoader().load(urls, () => {
      this.render();
    });
    this.scene.environment = reflectionmesh
  }

  render() {
    this.renderer.render(this.scene, this.camera);
  }

  resize(w?: number, h?: number) {
    w = typeof w === 'number' ? w : this.el.clientWidth;
    h = typeof h === 'number' ? h : this.el.clientHeight;

    this.camera.aspect = w / h;
    this.camera.updateProjectionMatrix();
    this.renderer.setSize(w, h);
    this.render();
  }

  getPreview() {
    this.resize(256, 256);

    const src = this.renderer.domElement.toDataURL();

    this.resize();
    return src;
  }

  updateMap(
    src: HTMLCanvasElement | undefined,
    mapName:
      | 'map'
      | 'normalMap'
      | 'roughnessMap'
      | 'metalnessMap'
      | 'emissiveMap'
      | 'displacementMap'
      | 'alphaMap'
  ) {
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
          material.displacementScale = 0.07;
          material.displacementBias = 0;
        }
        return;
      }
    }

    const texture = new THREE.CanvasTexture(src)
    if (previous instanceof THREE.Texture) {
      previous.dispose()
    }
    const dataMap =
      mapName === 'normalMap' ||
      mapName === 'roughnessMap' ||
      mapName === 'metalnessMap' ||
      mapName === 'displacementMap' ||
      mapName === 'alphaMap';
    texture.colorSpace = dataMap ? NoColorSpace : THREE.LinearSRGBColorSpace;
    texture.flipY = desiredFlipY;
    texture.anisotropy = 8;
    texture.wrapS = THREE.RepeatWrapping;
    texture.wrapT = THREE.RepeatWrapping;
    material[mapName] = texture;
    if (mapName === 'displacementMap') {
      material.displacementScale = 0.07;
      material.displacementBias = 0;
    }
    this.mesh.material.needsUpdate = true;
  }

  private clearMaterialMaps() {
    const material = this.mesh.material;
    const slots = [
      'map',
      'normalMap',
      'roughnessMap',
      'metalnessMap',
      'emissiveMap',
      'displacementMap',
      'alphaMap'
    ] as const;
    for (const slot of slots) {
      const previous = material[slot];
      if (previous instanceof THREE.Texture) {
        previous.dispose();
      }
      material[slot] = null;
    }
    material.displacementScale = 0;
    material.displacementBias = 0;
    material.needsUpdate = true;
    this.render();
  }

  update(maps: Record<string, HTMLCanvasElement>) {
    const hasDiffuse = Boolean(maps.diffuse && maps.diffuse.width > 0 && maps.diffuse.height > 0);
    if (!hasDiffuse) {
      this.clearMaterialMaps();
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
    this.clearMaterialMaps();
    this.controls.dispose();
    this.mesh.geometry.dispose();
    this.mesh.material.dispose();
    if (this.scene.environment instanceof THREE.Texture) {
      this.scene.environment.dispose();
    }
    if (this.scene.background instanceof THREE.Texture) {
      this.scene.background.dispose();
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

  useEffect(() => {
    if (!ref.current) return

    try {
      preview.current = new MaterialPreviewFacade(ref.current, canvasTextureFlipY);
    } catch (error) {
      console.error('[MaterialPreview] failed to create WebGL preview', error);
      return;
    }

    const resize = () => preview.current?.resize()
    window.addEventListener('resize', resize);
    return () => {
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