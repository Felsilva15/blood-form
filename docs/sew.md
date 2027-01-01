# Sewing sheets

## Sew sheets in the workbench

In Model, make [planar surfaces](planar-sheet.md) with straight edges that enclose a volume. Search for **Sew sheets** before adding any solid. The inspector starts with all active panels, or with the panels in a multiple selection. Use the numbered selectors to replace individual panels. Accept to create the solid and hide its source sheets. You can reveal a sheet, edit an earlier sketch or add features such as through-cuts and transforms.

Use 4 to 64 different planar sheets. The sewing tolerance is 10⁻⁸ mm. A gap, a duplicated panel or an edge shared by more than two panels will prevent a solid from forming. The planar operation rejects rounded corners, circles, slots and ellipses. Keep spline sheets in a separate selection. Suppressing a panel deactivates the sewn solid. Suppress dependent cuts first if they require that solid.

Try **Six-panel tooling blank**. Three sketches on perpendicular planes generate pairs of sheets with opposite offsets. The assembled boundary measures 20 × 12 × 8 mm. An 8 × 6 mm through-window leaves 1,536 mm³.

The [history operation](../kernel/cad/surfaces/linked_sew.blood) uses `shell_kind` 16 and stores one-based panel references in `profiles`. It checks and orients the entire boundary before creating a solid. Every triangle belongs to the sewing feature. Each source panel defines its own planar support.

## Closed spline shells

Select 4 to 32 outward-facing spline sheets and choose **Sew sheets**. You can combine linked surfaces and [imported spline panels](step-import.md#sewn-spline-solids). If you select no panels, the command uses active planar sheets first. In a spline-only model it uses [trim and join results](trim.md#trim-and-join-uv-loops) in place of their sources.

Try **Parabolic wedge**. A 6 × 8 mm triangular floor, a quadratic roof cut along an oblique boundary and three walls enclose 120 mm³. Change a roof pole without moving the corresponding walls to see the seam check reject the edit. Undo or cancel to keep the last valid solid.

Each wire segment needs one neighbor traversing the same spline in reverse. The [boundary matcher](../kernel/cad/topology/trimmed_sew.blood) compares the entire lifted edge after degree and knot refinement. Gaps, T-junctions, opposite-facing panels and duplicated uses fail. Use **Surface continuity** to inspect a suspected gap. Each panel of a general trimmed shell must admit a one-to-one planar projection. The matcher allows up to 1,024 directed segments and 6,144 display triangles. Crossings between faces are checked on that mesh, so features smaller than a facet may escape the check.

Volume, surface area and centroid come from integration over the retained spline domains. STEP writes each shared 3D boundary once. The tessellation supplies display and STL triangles. Keep a project file for the original links and edit history.

## Kernel API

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
