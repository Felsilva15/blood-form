// File inventory only. Never use representation counts to infer dimensions,
// certify a surface or choose an operation.
export function stepSummary(bytes: Uint8Array) {
  const text = new TextDecoder().decode(bytes).replace(/'(?:''|[^'])*'/g, "''")
  const count = (name: string) => (text.match(new RegExp('\\b' + name + '\\s*\\(', 'g')) ?? []).length
  const faces = count('ADVANCED_FACE') + count('FACE_SURFACE')
  const planes = count('PLANE')
  const cylinders = count('CYLINDRICAL_SURFACE')
  const tori = count('TOROIDAL_SURFACE')
  const splines = count('B_SPLINE_SURFACE_WITH_KNOTS')
  const others = count('CONICAL_SURFACE') + count('SPHERICAL_SURFACE')
  return [
    faces + ' boundary faces · ' + planes + ' plane records',
    cylinders +
      ' cylinders · ' +
      tori +
      ' tori · ' +
      others +
      ' cones or spheres · ' +
      splines +
      ' spline records',
    cylinders + tori + others + splines
      ? 'Curved records present. Other regions may still be faceted.'
      : 'No supported curved records detected. Curved features may be faceted.',
  ]
}
