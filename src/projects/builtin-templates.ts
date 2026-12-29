import guideModules from '../assets/projects/guide.json';
import stressModules from '../assets/projects/stress-test.json';

/** Multi-module project JSON (`importModules` / Save format). */
export type ModulesProject = Record<string, unknown>;

export type BuiltinTemplate = {
  id: string;
  title: string;
  description: string;
  modules: ModulesProject;
};

export const BUILTIN_TEMPLATES: readonly BuiltinTemplate[] = [
  {
    id: 'guide',
    title: 'Guide material',
    description:
      'Starter PBR graph: circle pattern, transform, blur, normal map, and a nested "colored texture" module.',
    modules: guideModules as ModulesProject
  },
  {
    id: 'stress-test',
    title: 'Stress test (60+ nodes)',
    description:
      'GPU stress (80+ nodes): heavy RGB blend into diffuse, semantics rails (normal map from circles, brick/circle/noise grayscale for rough/metal/disp/emissive), stress-lane albedo module.',
    modules: stressModules as ModulesProject
  }
];

export function getBuiltinTemplate(id: string): BuiltinTemplate | undefined {
  return BUILTIN_TEMPLATES.find((template) => template.id === id);
}

export function getDefaultBuiltinTemplate(): BuiltinTemplate {
  const first = BUILTIN_TEMPLATES[0];
  if (!first) {
    throw new Error('No built-in templates registered');
  }
  return first;
}