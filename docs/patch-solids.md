# Solids from NURBS sheets

Select **NURBS solids** in the offline gallery to inspect the original spline surfaces in a closed STEP model. The programmatic operations below return standalone parts. They have no editable feature history. Measurements use millimeters.

| Construction | Inputs | STEP boundary |
| --- | --- | --- |
| `engine.sewSurfaces(surfaces, steps = 8)` | A complete network of four-sided sheets | Original spline patches with a shared edge at every seam |
| `engine.extrudeSurface(surface, loops, vector, steps = 12)` | One [trim region](trim.md) and a translation | Two trimmed spline faces joined by ruled walls |
| [`engine.thicken`](thicken.md) | An open sheet, optional trim loops and a signed normal distance | Faceted skins and walls |

Use `engine.step(part)` on the returned part. The exporter replays the input saved at evaluation time. Changing the caller's arrays afterward leaves that part unchanged. STL, inertia, point queries on the mesh and the raw `part.volume` and `part.area` use triangles. For sewn and extruded spline solids, `part.analytic` contains volume, area and centroid from numerical integration of the source surfaces. The gallery labels these values **Integrated NURBS**.

![Six gallery examples of sewn and extruded spline solids](patch-solids.png)

## Sewing

Try **Domed block**, **Recessed die** and **Hollow quadrant**. The [sewing algorithm](../kernel/cad/topology/sew_surfaces.blood) normalizes parameter domains, handles reversed edges and puts each candidate pair into a common degree and knot basis. Matching endpoints alone are insufficient. The poles and relative weights must agree along the entire side. Adjacent faces may have different degrees, knot insertions, global weight factors or orientations.

The mesh must form one orientable, connected, closed shell. Each full edge has two opposite uses in [STEP](../kernel/cad/exchange/step/sew_surface_step.blood). [Control-hull separation](../kernel/cad/surfaces/patch_clearance.blood) also checks different faces between sampled stations. It allows contact along matched sides or common corners, subdivides ambiguous pairs and refuses unresolved contacts. **Hidden roof collision** exercises a penetration missed by the display grid alone.

Use 4–64 clamped patches, 2–32 steps per axis and at most 3,072 grid cells across all faces. T-junctions, partial seams, arbitrary reparameterizations, periodic seams and trimmed face networks are unsupported. Conservative checks can reject valid assemblies. Local derivative bounds and sampled self-intersection checks do not establish global injectivity of every individual sheet.

The [surface integrator](../kernel/cad/surfaces/sheet_measures.blood) integrates each knot rectangle. For an oriented differential area vector **n** and position **r** relative to a local origin, its volume contribution is **r** · **n** / 3 and its first moment contribution is **r** (**r** · **n**) / 4. The area integrand is the magnitude of **n**. Tests compare against a polynomial roof and a rational cylindrical sector.

## Extruding a trimmed surface

The [trim example](trim.md) defines `surface` and `loops` for a 148 mm² plate with two openings. Extruding obliquely by 3 mm in Z produces a 444 mm³ solid.

```ts
const plate = engine.extrudeSurface(surface, loops, { x: 2, y: 0, z: 3 })
const volume = plate.analytic?.volume
const file = engine.step(plate)
```

Every point translates by the same vector. A [normal offset](thicken.md) follows each point's local normal. The difference is visible in **Translated circular arc** and **Cylinder liner**.

The kernel projects along the requested vector onto a two-dimensional coordinate frame defined by the center tangents. It bounds the diagonal derivatives and determinant of that chart on every knot rectangle. This sufficient test can refuse a valid extrusion, particularly when a problematic portion of the support lies outside the retained trim. A [projected mesh check](../kernel/cad/surfaces/trim/trim_prism.blood) also rejects overlapping facets and invalid shell topology. Use 1–40 steps and a finite translation longer than 10⁻⁷ mm. The mesh and edge limits for [trimmed sheets](trim.md) also apply.

The [volume integrator](../kernel/cad/surfaces/prism_measures.blood) integrates the projected Jacobian over the oriented region, including its holes. Each generator contributes its midpoint to the first moment. The area includes both skins and every ruled wall. The [STEP writer](../kernel/cad/exchange/step/prism_step.blood) shares each skin edge with a wall and each generator with its two neighbors. Input winding and translation sign determine the face senses.

Both integration paths increase the quadrature order from 6 up to 96 and require successive estimates to agree within scale-adjusted tolerances. Failure to converge within the evaluation budget rejects the part. These numerical checks provide no universal error bound.

Run `pnpm kernel` and `node --experimental-strip-types --test tests/sew-surfaces.test.ts tests/*prism*.test.ts`.
