# Trimming open spline faces

## Trim sheet in the workbench

Create a [linked surface](linked-surfaces.md) from open curves. Select it and press **/** to find **Trim sheet**. Choose a principal plane, construction plane or coordinate system in **Cutting plane**. Keep the positive side along the plane normal or click **Reverse** for the negative side. Accept, then select the new row for **Export surface STEP**.

Try **Canopy cutback**. A plane at X = 10 mm cuts the 30 mm arch, leaving two thirds of its span. Edit the plane to move the cut. Suppressing the plane or the original surface deactivates the trim. Neither action changes the source surface.

A trim requires a crossing and one connected retained region. A miss, a tangent, a coincident edge or separate remaining islands can prevent the operation. Further trims on the result and cuts on Planar surface are unavailable. The [history feature](../kernel/cad/surfaces/linked_trim.blood) uses `datum` 34, one source in `profiles`, and a cutting plane in `reference` or `support`. The section uses 24 sampling steps. STEP preserves the spline support with edges from the sampled parameter-space cut.

## Trim and join UV loops

Select an untrimmed spline surface and search for **Trim UV boundary**. Enter normalized U,V pairs from 0 to 1, separated by spaces. Each line closes automatically. The first line sets the outside and each remaining line cuts an opening. For example, these loops leave a triangular opening in a rectangular sheet.

```text
0,0 1,0 1,1 0,1
0.2,0.2 0.6,0.2 0.2,0.6
```

Use up to 16 loops and 192 vertices in total. Keep openings strictly inside the outer boundary. Loops may have either winding. Touching, crossing, nested or collapsed wires fail. Segments are straight in UV and follow the spline in space. The result stores `datum` 34, a one-based source in `profiles` and the loops in `trim_wires`. Select the result or an imported trim and repeat **Trim UV boundary** to edit the loops.

For **Sight port canopy**, select **Left panel** and **Right panel** and choose **Join trimmed surfaces**. Two seams disappear and a 4 × 4 mm projected opening remains. The [join](../kernel/cad/surfaces/linked_trim_join.blood) keeps both references in `profiles` with `datum` 64. It requires adjacent, non-overlapping trims on the same parameterized spline net with a one-to-one projection. Separate islands, point-only contacts and mismatched supports fail. The result stays open. Use [Sew sheets](sew.md#closed-spline-shells) to enclose a volume with additional panels.

## Kernel API

Use the [geometry query adapter](geometry-queries.md) to cut a NURBS surface in its own parameter domain. A region consists of one outer wire and zero or more holes. Each wire is an ordered array of `{u,v}` pairs. The last vertex connects to the first automatically. Supply coordinates in the original knot domains. The kernel accepts either winding and orders material to the left of every directed edge.

## Example

The **Two windows in a sheet** gallery case uses the same support and openings as this example.

```ts
const line = { degree: 1, knots: [0, 0, 1, 1] }
const surface = {
  u: line, v: line,
  points: [
    { x: 0, y: 0, z: 0 }, { x: 20, y: 0, z: 0 },
    { x: 0, y: 10, z: 0 }, { x: 20, y: 10, z: 0 },
  ],
}
const uv = (u: number, v: number) => ({ u, v })
const outline = [uv(0, 0), uv(1, 0), uv(1, 1), uv(0, 1)]
const slot = [uv(.2, .25), uv(.4, .25), uv(.4, .75), uv(.2, .75)]
const diamond = [uv(.55, .55), uv(.75, .15), uv(.95, .55), uv(.75, .95)]
const loops = [outline, slot, diamond]
const mesh = q.trimSurface(surface, loops)
const where = q.trimClassify(surface, loops, [uv(.3, .5), uv(.1, .5)])
const step = q.trimmedStep(surface, loops)
```

The result retains 148 mm² of the original 200 mm². The first probe is outside the material in the slot. The second is inside. A point on an edge returns `boundary`. The STEP file contains one open face with three wires and twelve shared endpoints.

## Operations

| API | Result |
| --- | --- |
| `trimClassify(surface, loops, probes)` | Up to 4,096 classifications of UV positions |
| `trimSurface(surface, loops, steps = 24)` | Indexed XYZ triangles, a UV pair per vertex, polygonal parameter area in `uvArea` and mesh area in mm² in `area` |
| `trimmedStep(surface, loops)` | STEP bytes for one bounded face with the original spline support |
| `combineTrims(surface, first, second, operation)` | Array of regions for `union`, `intersection` or `cut` of two regions on the same support |
| `surfacePlaneTrim(surface, plane, keep, steps)` | Regions on the retained side of a [sampled plane section](geometry-queries.md#intersections) |

For a Boolean, both inputs use the same surface and parameterization. The [arrangement code](../kernel/cad/surfaces/trim/trim_boolean.blood) splits edges at crossings and endpoints of collinear overlaps. It evaluates material on each side and retains only edges across which the requested result changes. A full subtraction returns an empty array. A cut through a face can produce several regions, each with its own holes. Point-only joins that would branch the boundary are refused. To cut a diamond out of a solid sheet, use `q.combineTrims(surface, [outline], [diamond], 'cut')` and pass a returned region to [extrusion or thickening](patch-solids.md).

## Geometry and limits

The [validator](../kernel/cad/surfaces/trim/trim.blood) checks clamping, normal regularity, simple wires, strict hole containment and separation. It rejects repeated endpoints, touching or nested holes, degenerate turns and vertices outside the knot rectangle. Each input allows 16 wires and 192 vertices in total. A Boolean or plane cut applies those limits to all output regions together.

The [tessellator](../kernel/cad/surfaces/trim/trim_mesh.blood) splits the chart at wire vertices, knot breaks and sampling rows. Neighboring strips share the same stations, including where a hole begins or ends. Use 1–40 steps. A result must fit within 4,096 vertices and 4,096 triangles. On a curved face, increasing the resolution can change the measured mesh area.

[STEP edge construction](../kernel/cad/exchange/step/trim_step.blood) restricts the tensor product to each straight UV segment. In every knot rectangle the resulting rational Bernstein curve has degree equal to the sum of the two surface degrees. Adjacent spans form one spline edge. The surface remains curved across display triangles. The degree limit is 12 and the edge limit is 256 poles. More general curved parameter-space wires are unsupported. A section approximated by straight UV segments retains that approximation in STEP.

Run `pnpm kernel` and `node --experimental-strip-types --test tests/trim*.test.ts tests/section-trim.test.ts` to check the compiled module.
