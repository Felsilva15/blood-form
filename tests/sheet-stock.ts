import { feature } from '../src/project.ts'
const arch = feature({
  name: 'Arch',
  datum: 23,
  rail: [
    { x: 10, y: 0, z: 8 },
    { x: 20, y: 0, z: 8 },
    { x: 30, y: 0, z: 0 },
  ],
})
const panel = feature({ name: 'Panel', datum: 27, dir_y: 1, dir_z: 0, depth: 12, profiles: [1] })
export const panels = [
  arch,
  panel,
  feature({ name: 'Rear', datum: 3, y: 36, z: 8 }),
  { ...arch, name: 'Return', reference: 3 },
  { ...panel, name: 'Back', profiles: [4] },
]
