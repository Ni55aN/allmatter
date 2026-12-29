/**
 * One-off generator for src/assets/projects/stress-test.json — run: node scripts/generate-stress-template.mjs
 *
 * Material semantics (Output material):
 * - diffuse: submodule stress-lane + heavy RGB stress blend (GPU load)
 * - normal: Circle → … → normal map (tangent-space)
 * - rough / metal / disp: distinct generators → grayscale (lightness / blur)
 * - emissive: Noise → invert → lightness (visible gray pattern)
 * - alpha: unwired → mock opaque white in engine
 */
import { writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

let seq = 0;
const nid = () => {
  const id = seq;
  seq += 1;
  return id.toString(16).padStart(16, '0');
};

function createBuilder() {
  const nodes = [];
  const connections = [];

  const push = (name, data) => {
    const id = nid();
    nodes.push({ id, name, data });
    return id;
  };

  const link = (source, target, targetInput = 'image', sourceOutput = 'image') => {
    connections.push({ source, sourceOutput, target, targetInput });
  };

  /** Linear operator chain for one material rail or branch tip. */
  const chain = (startId, opSpecs) => {
    let prev = startId;
    for (const spec of opSpecs) {
      const [name, data] = typeof spec === 'function' ? spec() : spec;
      const id = push(name, data);
      link(prev, id);
      prev = id;
    }
    return prev;
  };

  return { nodes, connections, push, link, chain };
}

function buildIndexModule() {
  const { nodes, connections, push, link, chain } = createBuilder();

  const outMat = push('Output material', {});

  // --- GPU stress: three long RGB branches (only wired into diffuse) ---
  const generators = [
    push('Circle texture', { size: 0.62 }),
    push('Brick', {}),
    push('Noise texture', {})
  ];

  const stressOpSpecs = [
    () => ['transform', { x: 0.05, y: -0.1, repeat: 5 }],
    () => ['blur', { radius: 1 }],
    () => ['invert', {}],
    () => ['lightness', { scalar: -0.45 }],
    () => ['lightness', { scalar: 0.35 }],
    () => ['transform', { x: 0.2, y: 0.15, repeat: 2 }],
    () => ['blur', { radius: 2 }]
  ];

  const branchTips = [];
  for (const head of generators) {
    branchTips.push(chain(head, Array.from({ length: 18 }, (_, i) => stressOpSpecs[i % stressOpSpecs.length])));
  }

  let stressMerged = branchTips[0];
  for (let b = 1; b < branchTips.length; b++) {
    const blendId = push('blend', {});
    link(stressMerged, blendId, 'image1');
    link(branchTips[b], blendId, 'image2');
    stressMerged = blendId;
  }

  const modPath = 'stress-lane';
  const modId = push('Module', { path: modPath });

  const diffuseBlend = push('blend', {});
  link(modId, diffuseBlend, 'image1', 'texture');
  link(stressMerged, diffuseBlend, 'image2');
  link(diffuseBlend, outMat, 'diffuse');

  // --- Semantics rails (visually distinct generators → correct slot types) ---
  const normalTip = chain(push('Circle texture', { size: 0.58 }), [
    ['transform', { x: 0, y: 0, repeat: 8 }],
    ['blur', { radius: 1 }],
    ['normal map', { scale: 1 }]
  ]);
  link(normalTip, outMat, 'normal');

  const roughTip = chain(push('Brick', {}), [
    ['lightness', { scalar: -0.35 }],
    ['blur', { radius: 1 }],
    ['invert', {}]
  ]);
  link(roughTip, outMat, 'rough');

  const metalTip = chain(push('Circle texture', { size: 0.22 }), [
    ['transform', { x: 0.12, y: -0.08, repeat: 14 }],
    ['lightness', { scalar: 0.25 }],
    ['blur', { radius: 1 }]
  ]);
  link(metalTip, outMat, 'metal');

  const emisTip = chain(push('Noise texture', {}), [
    ['invert', {}],
    ['lightness', { scalar: 0.2 }],
    ['blur', { radius: 1 }]
  ]);
  link(emisTip, outMat, 'emis');

  const dispTip = chain(push('Circle texture', { size: 0.45 }), [
    ['transform', { x: 0.25, y: 0.25, repeat: 5 }],
    ['blur', { radius: 2 }],
    ['lightness', { scalar: -0.25 }]
  ]);
  link(dispTip, outMat, 'disp');

  return { nodes, connections, modPath };
}

/** Submodule: colorful circle albedo (no normal-map on module output). */
function buildStressLaneModule() {
  const { nodes, connections, push, link, chain } = createBuilder();

  const tip = chain(push('Circle texture', { size: 0.48 }), [
    ['transform', { x: 0.3, y: -0.2, repeat: 8 }],
    ['blur', { radius: 2 }],
    ['invert', {}],
    ['lightness', { scalar: 0.25 }]
  ]);

  const outTex = push('Output texture', { name: 'texture' });
  link(tip, outTex, 'input');

  return { nodes, connections };
}

seq = 0;
const index = buildIndexModule();
seq = 1000;
const stressLane = buildStressLaneModule();

const project = {
  index: { nodes: index.nodes, connections: index.connections },
  'stress-lane': { nodes: stressLane.nodes, connections: stressLane.connections }
};

const root = dirname(dirname(fileURLToPath(import.meta.url)));
const outPath = join(root, 'src/assets/projects/stress-test.json');
writeFileSync(outPath, `${JSON.stringify(project, null, 4)}\n`);

const indexCount = index.nodes.length;
const total = indexCount + stressLane.nodes.length;
console.log(`Wrote ${outPath} — index nodes: ${indexCount}, total nodes: ${total}`);