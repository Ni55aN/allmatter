type BufferAttrLike = {
  count: number;
  getX(i: number): number;
  getY(i: number): number;
  getZ(i: number): number;
  setXYZ(i: number, x: number, y: number, z: number): void;
  needsUpdate: boolean;
};

type GeometryLike = {
  attributes: Record<string, unknown>;
  computeBoundingBox(): void;
  computeBoundingSphere(): void;
};

/**
 * Deforms a densely subdivided BoxGeometry into a rounded-edge cube in place.
 *
 * Preserves the full per-face UV grid (so displacementMap stays crisp on flat faces)
 * while giving every bevel and corner smooth, continuous outward normals so displaced
 * vertices never tear apart at cube edges.
 */
export function roundBoxGeometryInPlace(
  geometry: GeometryLike,
  size: number,
  radius: number
): void {
  const half = size * 0.5;
  const clampedRadius = Math.max(0, Math.min(radius, half));
  const inner = half - clampedRadius;

  const pos = geometry.attributes.position as BufferAttrLike | undefined;
  const norm = geometry.attributes.normal as BufferAttrLike | undefined;
  if (!pos || !norm) return;

  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const y = pos.getY(i);
    const z = pos.getZ(i);

    const cx = Math.max(-inner, Math.min(inner, x));
    const cy = Math.max(-inner, Math.min(inner, y));
    const cz = Math.max(-inner, Math.min(inner, z));

    const dx = x - cx;
    const dy = y - cy;
    const dz = z - cz;
    const lenSq = dx * dx + dy * dy + dz * dz;

    if (lenSq > 1e-12) {
      const invLen = 1 / Math.sqrt(lenSq);
      const nx = dx * invLen;
      const ny = dy * invLen;
      const nz = dz * invLen;
      pos.setXYZ(i, cx + nx * clampedRadius, cy + ny * clampedRadius, cz + nz * clampedRadius);
      norm.setXYZ(i, nx, ny, nz);
    }
  }

  pos.needsUpdate = true;
  norm.needsUpdate = true;
  geometry.computeBoundingBox();
  geometry.computeBoundingSphere();
}

export const PREVIEW_CUBE_SIZE = 1.6;
export const PREVIEW_CUBE_SEGMENTS = 64;
export const PREVIEW_CUBE_BEVEL_RADIUS = 0.14;
