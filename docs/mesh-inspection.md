# Triangle repair and two-ended port inspection

The [inspection kernel](../kernel/cam/inspection/) accepts an explicit indexed surface and returns a separate audited copy. The original file and the viewport mesh remain unchanged. Use the workbench inspection command or pass the original JSON string to `engine.meshCam(raw)`. The two example files exercise independent workflows.

- [Defective tetrahedron](../examples/cam/inspection-shell.json) includes a repeated vertex, reversed face, duplicated triangle, collapsed triangle and missing face. Repair yields four faces and a signed volume of 40 mm³.
- [Waisted port](../examples/cam/inspection-port.json) retains two required openings, removes one repeated triangle and merges two observations of the same corner. A 2 mm cylindrical tool can enter 6 mm from either end of this 10 mm passage, leaving 2 mm of overlap. Change the diameter to 3.5 mm to see the blocked centre interval from 2.5 to 7.5 mm.

## Inputs and safeguards

| Field      | Meaning                                                                                                                                       |
| ---------- | --------------------------------------------------------------------------------------------------------------------------------------------- |
| `vertices` | Flat XYZ triples in millimetres, up to 2,048 points.                                                                                          |
| `indices`  | Flat triples of zero-based vertex indices, up to 2,048 triangles.                                                                             |
| `repair`   | Optional, defaults to false. Audit mode rejects defects that require geometry or winding changes.                                             |
| `preserve` | Up to 128 required open loops. List the original vertex indices in order without repeating the first. Either traversal direction is accepted. |
| `port`     | Optional set of ordered section rings and tool limits described below. Its first and last rings are automatically protected.                  |

Repair merges exactly equal coordinates, removes duplicate and zero-area triangles, propagates consistent winding and patches unprotected triangular boundary loops. Every intentional triangular opening must be declared. Larger undeclared boundaries, ambiguous topology and features too small to evaluate stop the operation. Nearby distinct coordinates are never snapped together. There is no general remeshing or shape reconstruction.

The kernel checks edge incidence, connectedness, a single fan at each used vertex and the ordered edges of every protected loop. It repeats the boundary checks after patching and rejects overlapping or intersecting triangles. A closed result additionally requires one consistently oriented manifold shell of positive volume.

The result contains the repaired `vertices`, `indices`, remaining `boundaries`, `closed`, `volume`, and counts `welded`, `dropped`, `flipped` and `filled`. Boundary indices refer to the returned vertex array. `volume` is zero for an open sheet. Store the returned arrays with the returned boundaries in `preserve` to repeat the audit without editing.

## Two-ended axial reach

The optional `port` object takes `diameter`, `reach_a`, `reach_b`, required `overlap` and `rings`. Supply 2–64 consecutive rings of the same size, each with 3–64 vertices and corresponding corners. Each ring must follow the mesh edges. The wall between successive rings must consist of triangulated quadrilaterals with parallel corresponding edges. The kernel checks those axial edges and each diagonal against the actual triangles.

The straight axis joins the vertex averages of the end loops. Rings must be strictly convex, planar, perpendicular to that axis and ordered from A toward B. A laterally displaced intermediate section may obstruct the tool. A constant-radius cylinder approaches along the common axis from each end. For each wall strip its signed radial clearance varies linearly between stations. The kernel clips the reachable interval against every strip separately, including intervening contact points. Clearance at or below the model tolerance blocks further travel.

The returned `port` reports total `length`, reachable distances `from_a` and `from_b`, achieved `overlap` and `uncut` in millimetres. Positive `uncut` spans `uncut_start` through `uncut_end` measured from A. When there is no gap those two fields are zero. Each row of `sections` supplies its axial distance `at`, minimum signed radial `clearance` and reachability from `a` and `b`. A negative clearance indicates interference.

`complete` requires full axial coverage, the requested overlap and positive clearance above tolerance at every section from at least one end. Even a positive axial shortfall below the clearance tolerance makes the result incomplete. It describes access along the centreline only. The result does not establish wall finish, residual material volume, curved-axis access, holder or machine clearance, cutting motion or production readiness.
