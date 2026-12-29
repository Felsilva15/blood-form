# Sewing planar faces

`engine.sew(faces, tolerance)` builds a solid from separate polygons. Each input face has a single `points` array of XYZ positions in millimeters. List its vertices in perimeter order. Winding may differ between faces. The first vertex may be repeated once at the end.

## Example

Four triangles meet at the corners of a tetrahedron with three perpendicular edges of 8, 6 and 5 mm.

```ts
const a = { x: 0, y: 0, z: 0 }
const b = { x: 8, y: 0, z: 0 }
const c = { x: 0, y: 6, z: 0 }
const d = { x: 0, y: 0, z: 5 }
const part = engine.sew([
  { points: [a, b, c] },
  { points: [d, c, a] },
  { points: [d, b, c] },
  { points: [a, d, b] },
])
const boundary = engine.boundary(part)
const step = engine.step(part)
const stl = engine.stl(part)
```

The volume is 40 mm³. The result is a single `Part` with its own mesh, topology, area, volume and inertia. Each triangle records the zero-based input face number in `mesh.source`. The operation accepts multiple disjoint components and nested shells in any order. It has no feature history or analytic surface data.

## How a seam is resolved

1. Match input vertices by Euclidean distance. The default tolerance is 1e−8 mm. A larger value can close small endpoint gaps but can also collapse a short edge. Choose a tolerance smaller than the smallest intended feature.
2. Use the first observation to bound each cluster. For three or more observations, favor the observed coordinate nearest their mean when it stays within tolerance of every observation. Two observations retain the first one. Ambiguous matches fail.
3. Split an edge where another vertex lies on it, within the fixed 1e−8 mm kernel tolerance. Check each snapped face for planarity and self-intersection. Triangulate in the face plane while preserving reflex corners and seam subdivisions.
4. Pair edges and propagate compatible winding. Reject free edges, edges with more than two uses, conflicting directions, pinched vertices and intersecting surfaces.
5. Use each shell's signed volume and its containment depth to orient outer shells and enclosed voids. An island within a void has positive volume. STEP records a closed cavity with `BREP_WITH_VOIDS`. STL records both the exterior and interior surfaces as oriented triangles.

## Input limits and errors

- The compiled export `cad_sew` accepts UTF-8 JSON with `faces` and optional `tolerance`. It sends a completed part through the same display callback as other solids.
- The tolerance range is 1e−8 to 1 mm. Each coordinate must be finite and at most 100,000,000 mm in magnitude.
- Up to 2,048 faces and 8,192 input point entries fit in one request, subject to a 2 MiB JSON limit. Each face allows 3–96 distinct vertices, up to 192 after seam subdivision. The result may have up to 3,072 triangles.
- Supply a simple planar perimeter for each face. To describe a face with an opening, supply separate adjacent panels around that opening. The sewing operation cannot fill missing panels or fit curved surfaces.
- Status 13 means malformed input. Status 49 covers invalid points, polygons, tolerance or input limits. Status 50 covers an open, overlapping, non-orientable or otherwise invalid solid.
