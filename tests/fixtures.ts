import { empty, feature, type Project } from '../src/project.ts'

export function extrusion(width = 80, length = 40): Project {
  return {
    ...empty(),
    name: 'Two inch extrusion',
    features: [
      feature({ name: 'Sketch 1', sketch: true, width, length }),
      feature({ name: 'Extrude 1', profile: 1, inch: true, depth: 50.8 }),
    ],
    instances: [{ x: 0, y: 0, z: 0, angle: 0 }],
  }
}

export function planeProject(repaired = false): Project {
  const doc = extrusion(54, 36)
  doc.name = 'Construction plane'
  const plane = feature({ name: 'Plane 1', datum: 2, reference: 2 })
  doc.features.push(repaired ? { ...plane, edge: 3, angle: 35 } : plane)
  return doc
}

export function fastenedPair(): Project {
  const doc = planeProject(true)
  doc.name = 'Fastened pair'
  doc.instances.push({ x: 85, y: 0, z: 14, angle: 0, parent: 1 })
  return doc
}

export function housing(): Project {
  const bolt = { shape: 1, cut: true, nx: 2, ny: 2, dx: 92, dy: 52, reference: 1 }
  return {
    ...empty(),
    name: 'Bearing housing',
    features: [
      feature({ name: 'Base plate', width: 120, length: 80, depth: 14, radius: 12, bevel: 1.5 }),
      feature({ name: 'Flange', shape: 1, width: 66, depth: 6, reference: 1, bevel: 1 }),
      feature({ name: 'Bearing hub', shape: 1, width: 48, depth: 15, reference: 2, bevel: 1.5 }),
      feature({ name: 'Center bore', shape: 1, width: 28, cut: true, through: true, reference: 3 }),
      feature({ name: 'Bearing seat', shape: 1, width: 37, cut: true, depth: 6, reference: 3, bevel: 0.8 }),
      feature({
        name: 'Bolt circle',
        shape: 1,
        cut: true,
        width: 4,
        reference: 2,
        depth: 12,
        bevel: 0.45,
        polar: true,
        nx: 8,
        dx: 28.5,
      }),
      feature({ name: 'Mounting holes', ...bolt, width: 9, through: true }),
      feature({ name: 'Counterbores', ...bolt, width: 16, depth: 6, bevel: 0.7 }),
    ],
  }
}
