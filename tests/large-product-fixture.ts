import { empty, feature, type Project } from '../src/project.ts'

export function plateStack(): Project {
  const components = Array.from({ length: 4 }, (_, i) => ({
    name: 'Tray ' + (i + 1),
    material: 'Steel' as const,
    features: [
      feature({ width: 90, length: 74, depth: 6 + i }),
      feature({
        shell_kind: 38,
        reference: 1,
        face: 1,
        cut: true,
        through: true,
        width: 3,
        depth: 3,
        thickness: 1.5,
        radius: 1.6,
        nx: 8,
        ny: 8,
        open_face: 1,
      }),
    ],
  }))
  return {
    ...empty(),
    start_in_assembly: true,
    name: 'Sieve stack',
    components,
    instances: components.map((_, i) => ({ component: i + 1, x: 0, y: 0, z: i * 15, angle: 0 })),
  }
}
