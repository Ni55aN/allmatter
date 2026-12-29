import type { MaterialMapSlot } from '../../gpu/material-maps-state';
import {
  PREVIEW_CUBE_BEVEL_RADIUS,
  PREVIEW_CUBE_SEGMENTS,
  PREVIEW_CUBE_SIZE,
  roundBoxGeometryInPlace
} from '../../gpu/rounded-cube-geometry';

export type MapMaterialKey =
  | 'map'
  | 'normalMap'
  | 'roughnessMap'
  | 'metalnessMap'
  | 'emissiveMap'
  | 'displacementMap'
  | 'alphaMap';

export const PREVIEW_CAMERA_FOV = 50;
export const PREVIEW_CAMERA_NEAR = 0.0001;
export const PREVIEW_CAMERA_FAR = 10;
export const PREVIEW_CAMERA_POS: readonly [number, number, number] = [1.2, 1.8, 3.2];

// Match Three.js r152 legacy lighting (no distance decay, PI irradiance factor).
export const PREVIEW_AMBIENT_INTENSITY = 0.2 * Math.PI;
export const PREVIEW_POINT_LIGHT_INTENSITY = 0.4 * Math.PI;
export const PREVIEW_LIGHT_1_POS: readonly [number, number, number] = [2, 1, 2];
export const PREVIEW_LIGHT_2_POS: readonly [number, number, number] = [-2, 2, -2.5];

export const PREVIEW_DISPLACEMENT_SCALE = 0.07;

export const MATERIAL_MAP_SLOTS: readonly MaterialMapSlot[] = [
  'diffuse',
  'normal',
  'roughness',
  'metalness',
  'emissive',
  'displacement',
  'alpha'
];

export const SLOT_TO_MAP: Record<MaterialMapSlot, MapMaterialKey> = {
  diffuse: 'map',
  normal: 'normalMap',
  roughness: 'roughnessMap',
  metalness: 'metalnessMap',
  emissive: 'emissiveMap',
  displacement: 'displacementMap',
  alpha: 'alphaMap'
};

export function isPreviewDataMap(mapName: string): boolean {
  return (
    mapName === 'normalMap' ||
    mapName === 'roughnessMap' ||
    mapName === 'metalnessMap' ||
    mapName === 'displacementMap' ||
    mapName === 'alphaMap'
  );
}

export function createBuiltinPreviewGeometry<TBox, TSphere>(
  name: string,
  BoxGeometryCtor: new (
    width?: number,
    height?: number,
    depth?: number,
    widthSegments?: number,
    heightSegments?: number,
    depthSegments?: number
  ) => TBox,
  SphereGeometryCtor: new (radius?: number, widthSegments?: number, heightSegments?: number) => TSphere
): TBox | TSphere | null {
  const key = name.toLowerCase();
  if (key === 'cube') {
    const box = new BoxGeometryCtor(
      PREVIEW_CUBE_SIZE,
      PREVIEW_CUBE_SIZE,
      PREVIEW_CUBE_SIZE,
      PREVIEW_CUBE_SEGMENTS,
      PREVIEW_CUBE_SEGMENTS,
      PREVIEW_CUBE_SEGMENTS
    );
    roundBoxGeometryInPlace(box as unknown as Parameters<typeof roundBoxGeometryInPlace>[0], PREVIEW_CUBE_SIZE, PREVIEW_CUBE_BEVEL_RADIUS);
    return box;
  }
  if (key === 'sphere') {
    return new SphereGeometryCtor(0.95, 96, 96);
  }
  return null;
}

export function previewEnvUrls(path = 'envMap/', format = '.jpg'): string[] {
  return [
    `${path}px${format}`,
    `${path}nx${format}`,
    `${path}py${format}`,
    `${path}ny${format}`,
    `${path}pz${format}`,
    `${path}nz${format}`
  ];
}
