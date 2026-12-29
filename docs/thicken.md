# Thickening a NURBS sheet

`engine.thicken(surface, thickness, stepsU, stepsV, symmetric, loops)` turns one regular, open patch into a closed solid. Optional UV loops cut the outline and through openings before thickening. Use the same `Surface` data as the NURBS query API. The result is a standalone `Part`. It supports volume, area, centroid, inertia, boundary queries, STEP and STL.

A positive thickness starts at the sheet and extends along the cross product **∂S/∂u × ∂S/∂v**, normalized at each sample. A negative value extends in the opposite direction. With `symmetric` set to `true`, either sign places half the absolute thickness on each side. Reversing the point order along one parameter axis reverses the normal.

## Example

This 12 × 8 mm planar sheet has its normal along +Z. A centered 2 mm wall occupies Z = −1 through +1 mm and encloses 192 mm³.

```ts
const line = { degree: 1, knots: [0, 0, 1, 1] }
const surface = {
  u: line,
  v: line,
  points: [
    { x: 0, y: 0, z: 0 },
    { x: 12, y: 0, z: 0 },
    { x: 0, y: 8, z: 0 },
    { x: 12, y: 8, z: 0 },
  ],
}
const panel = engine.thicken(surface, 2, 3, 2, true)
const step = engine.step(panel)
const stl = engine.stl(panel)
```

In the **Thicken** gallery group, **Cylinder liner** uses a negative thickness to retain the original outer radius. **Symmetric saddle** places the original patch between the two new surfaces. **Crossing lips** shows an offset whose opposite ends collide.

## Trimming the sheet

The optional final argument uses the same `TrimLoops` array as `queries.trimSurface`. Each point has `u` and `v` coordinates in the actual knot domains. Supply the outside perimeter first, followed by zero or more holes. Either winding works. Leave off the repeated closing point.

This example cuts a 6 × 4 mm opening through the centered panel above. A 2 mm wall follows the perimeter of the opening. The volume is 144 mm³ and the total area is 264 mm².

```ts
const outer = [
  { u: 0, v: 0 }, { u: 1, v: 0 },
  { u: 1, v: 1 }, { u: 0, v: 1 },
]
const opening = [
  { u: 0.25, v: 0.25 }, { u: 0.75, v: 0.25 },
  { u: 0.75, v: 0.75 }, { u: 0.25, v: 0.75 },
]
const frame = engine.thicken(surface, 2, 6, 4, true, [outer, opening])
```

Each loop is a simple closed polygon. Holes must stay strictly inside the perimeter and may neither touch nor contain one another. The support patch must be clamped and regular over its full domain. Offset checks apply to the retained triangles. For example, a trim can exclude a region where the requested offset would fold.

## Geometry and accuracy

Blood evaluates the rational surface and its derivatives directly. Each matching pair of sampled vertices lies the requested distance apart along the local normal. The kernel joins the two skins with triangles along every unpaired perimeter edge. Shared indices close each seam. Around a hole the sidewall faces into the opening. It checks triangle orientation against the sampled normals, pairs the half-edges, checks vertex fans and rejects intersecting triangles. A valid result has one connected shell. Its Euler characteristic is 2 minus twice the number of openings.

The resulting geometry is **faceted**. STEP groups connected coplanar triangles into planar faces and STL retains the triangles. Volume, area and inertia describe that same solid. On a curved sheet, thickness between samples can vary from the requested value. Increase the sample counts and compare results when accuracy matters.

The kernel tests the offset derivative for local folds at sample points, intermediate positions and near interior knots. It also checks a finer mesh when either direction has fewer than 12 intervals. These are numerical checks. Features between probes can escape detection. Supply a simple patch with a continuous normal and distinct boundaries. Creases, poles, periodic seams, curved UV trim segments and joined sheets are outside this operation.

## Inputs and diagnostics

The compiled export `cad_thicken` accepts UTF-8 JSON with `surface`, `thickness`, `steps_u`, `steps_v`, `symmetric` and optional `loops`. It emits geometry through the standard display callback after validation.

- The thickness magnitude is 0.01–10,000 mm. The default is one-sided.
- Both sampling counts default to 12. Each takes integers from 1 through 128. Sampling includes the full active knot domain. Additional stations preserve all internal knot boundaries.
- Without trim loops, the final grid allows up to 128 intervals on either axis and 1,600 cells in total.
- With trim loops, each count may be 1–40. Supply 1–16 loops with at most 192 input vertices overall. Each skin and the intermediate checks must fit within 4,096 vertices and 4,096 triangles.
- The request size limit is 2 MiB.

| Status | Meaning |
| --- | --- |
| 51 | Invalid surface data, trim region, thickness, parameter resolution or grid size |
| 52 | A singular tangent or a discontinuous normal prevents construction |
| 53 | The offset crosses a focal point, a facet collapses or the sampling is too coarse for the local curvature |
| 54 | The boundary intersects itself or fails closed-solid validation |

For an existing solid, [face thickening](shell.md) moves a selected supporting plane. The sheet operation here takes a NURBS surface directly.
