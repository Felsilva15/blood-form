# Geometry queries

The [typed query adapter](../src/queries.ts) passes data to the same compiled Blood kernel as the workbench. These are programmatic operations. A sampled patch is an open sheet for display. It does not create an editable feature or a closed STEP solid.

From the repository root, run `pnpm kernel` and then `node --experimental-strip-types --test tests/curves.test.ts`. To try the API, run the following with `node --experimental-strip-types --input-type=module` from that directory.

```js
import { readFile } from 'node:fs/promises'
import { startQueries } from './src/queries.ts'

const q = await startQueries(await readFile('src/bloodform.wasm'))
const arc = {
  u: { degree: 2, knots: [0, 0, 0, 1, 1, 1] },
  points: [
    { x: 1, y: 0, z: 0 },
    { x: 1, y: 1, z: 0 },
    { x: 0, y: 1, z: 0 },
  ],
  weights: [1, Math.SQRT1_2, 1],
}
const plane = {
  kind: 'plane',
  origin: { x: 0, y: 0, z: 0 },
  axis: { x: 1, y: -1, z: 0 },
}
console.log(q.curve(arc, 0.5))
console.log(q.curvePlane(arc, plane))
```

The plane cuts this rational quarter circle once, at parameter 0.5. Both coordinates in the XY plane are √½.

## Curves and surfaces

Each axis has a polynomial degree `p` from 1 to 12 and a nondecreasing array of `n + p + 1` knots for `n` controls. The closed domain runs from `knots[p]` to `knots[n]`. The first and last spans must have positive length. Interior knots can repeat up to `p` times. The derivative at an interior knot comes from the right and the derivative at the upper endpoint comes from the left.

A curve needs one axis `u`. A patch adds `v` and stores its control points by rows, with `u` varying fastest. Supply Euclidean coordinates in millimeters. Omit `weights` or supply an empty array for unit weights. Otherwise supply a weight between 10⁻⁸ and 10⁸ for every control. Each axis allows up to 256 controls. A patch allows 16,384 total controls. Requests may contain up to 1 MiB of UTF-8 JSON.

| Adapter method | Blood export | Result |
| --- | --- | --- |
| `curve(c, u)` | `cad_curve` | Point and first derivative `du` |
| `surface(s, u, v)` | `cad_surface` | Point, partials `du` and `dv`, and unit normal oriented by `du × dv` |
| `curveMesh(c, steps)` | `cad_curve_mesh` | Flat XYZ path with both endpoints, 1–4096 steps |
| `surfaceMesh(s, nu, nv)` | `cad_surface_mesh` | XYZ vertices and triangle indices, 1–256 steps along each axis |

The [evaluator](../kernel/cad/surfaces/nurbs.blood) differentiates the local basis and applies the rational quotient rule. Sampling uses uniform parameter intervals. It provides no chord-error bound or global self-intersection check. A singular surface normal, a collapsed segment or a collapsed triangle at the requested samples fails the corresponding request.

## Editing and differential geometry

[Blood spline edits](../kernel/cad/surfaces/spline_edit.blood) return fresh control nets. Use `'u'` for a curve, or `'u'` or `'v'` for a patch. Editing a V axis applies the same algorithm to every column. The adapter sends edits through `cad_spline_edit`.

| Method | Effect |
| --- | --- |
| `insertKnot(s, axis, t)` | Inserts one interior knot using homogeneous interpolation, up to the degree's multiplicity |
| `removeKnot(s, axis, t)` | Removes one redundant interior knot. Reinsertion must recover the control points within 10⁻⁹ mm and the weights to relative tolerance 10⁻¹² |
| `splitSpline(s, axis, t)` | Returns two nets clamped along the shared cut. Both retain the original parameter units |
| `elevateDegree(s, axis)` | Raises the degree by one. Each span is elevated in homogeneous Bernstein form |
| `reverseSpline(s, axis)` | Reflects the parameter about the domain midpoint, reversing the derivative and patch orientation |
| `isoCurve(s, axis, t)` | Fixes one patch coordinate and returns a rational curve parameterized by the remaining coordinate |

Elevation restores the original continuity class by removing surplus interior knots when the inverse passes verification. An ill-conditioned inverse retains the equivalent elevated Bernstein spans with full interior multiplicity. The expanded control net must fit the same size limits as the requested output.

[Curvature and projection](../kernel/cad/surfaces/spline_differential.blood) operate directly on rational geometry. The second partials follow the same one-sided convention as the first derivatives.

| Method | Blood export | Result |
| --- | --- | --- |
| `curveCurvature(c, u)` | `cad_curve_curvature` | Second derivative and unsigned curvature in mm⁻¹ |
| `surfaceCurvature(s, u, v)` | `cad_surface_curvature` | Second partials, Gaussian curvature in mm⁻² and signed mean curvature in mm⁻¹ using the U × V normal |
| `projectCurve(c, point)` | `cad_project_curve` | Closest candidate across every nonempty knot span, including endpoints and stationary points |
| `projectSurface(s, point, {u,v})` | `cad_project_surface` | One local distance minimum near the seed, constrained to the patch domain |

The projectors return parameters, point and unsigned distance. Surface projection may fail at singular or non-isolated solutions. Different seeds can yield different local minima. Run `node --experimental-strip-types --test tests/curve-ops.test.ts` after rebuilding the kernel.

## Surface construction

The [surface constructors](../kernel/cad/surfaces/patch_construction.blood) return tensor-product control nets through `cad_construct_surface`. Reuse the returned `Surface` in any patch query. For example, given the arc above, the following makes a quarter cylinder of radius 1 mm and height 8 mm.

```js
const shell = q.extrudeSurface(arc, { x: 0, y: 0, z: 8 })
const mesh = q.surfaceMesh(shell, 24, 4)
const larger = q.offsetSurfaceMesh(shell, 24, 4, 0.25)
```

| Method | Construction |
| --- | --- |
| `ruledSurface(a, b)` | Joins corresponding points by straight generators. The cross parameter V runs from 0 to 1 and can be rational if the section weights differ |
| `networkSurface(sections)` | [Curve mesh](linked-surfaces.md) from three rows and three columns of clamped, nonrational splines, normalized to [0, 1]. All nine start, midpoint and end crossings must match |
| `coonsSurface(bottom, top, left, right)` | Blends four boundary curves in homogeneous coordinates. Bottom and top follow increasing U. Left and right follow increasing V |
| `extrudeSurface(profile, direction)` | Translates the profile along the supplied displacement vector as V goes from 0 to 1 |
| `translationSurface(profile, rail)` | Adds the rail displacement from its starting point with fixed profile orientation. The rail supplies the V domain |
| `revolveSurface(profile, axis, degrees = 360)` | Revolves about a line with `origin` and `direction` by a signed angle. V runs from 0 to 1 in rational quadratic spans of at most 90° |

For ruled and Coons patches, each pair of opposing sections must be clamped and have matching parameter domains. Blood raises the lower degree and merges the knot vectors to put both sections in a shared basis. Coons corners must agree within 10⁻⁸ mm, with equal weights to relative tolerance 10⁻¹². All resulting control weights must remain positive and within the spline limits.

Revolution accepts absolute angles from 10⁻⁶ to 360 degrees. Increasing positive angles follow the right-hand rule. A full turn repeats the first row at the seam. Each constructor checks the normals on a 5 × 5 grid, including the corners. This rejects sampled collapsed generators such as profiles ending on the axis of revolution. Singularities between samples can still occur.

See [Skin and rail sweeps](skin.md) for interpolation through independent sections and sweeping a profile perpendicular to a rail. The [trim guide](trim.md) covers wire classification, surface tessellation, Booleans in one chart and STEP with holes. The engine accepts these inputs for [sheet thickening](thicken.md) and [spline solids](patch-solids.md).

### Normal offsets

Use `offsetSurface(s, u, v, distance)` for a point, two partial derivatives and a unit normal. Use `offsetSurfaceMesh(s, nu, nv, distance)` to tessellate on a parameter grid with the same limits as `surfaceMesh`. Positive distances follow the normal from `du × dv`. The [Blood offset evaluator](../kernel/cad/surfaces/patch_offset.blood) differentiates this normal using the original second partials. A general offset need not admit an exact rational control net, so the exports `cad_offset_surface` and `cad_offset_surface_mesh` evaluate it directly.

At sampled parameters, offsets fail if a principal direction has collapsed or passed a focal point. Grid checks cannot rule out global self-intersections, creases at repeated knots or singularities between samples. Run `node --experimental-strip-types --test tests/surface-ops.test.ts` after rebuilding the kernel to verify the constructors and offsets.

### Exact open-sheet STEP export

Call `q.surfaceStep(surface)` for a clamped, nonperiodic surface with a rectangular parameter domain. It returns a `Uint8Array` of STEP data or `null` for unsupported geometry. A transport error such as an oversized JSON request throws. The [Blood encoder](../kernel/cad/exchange/step/patch_step.blood) writes the original degrees, control net, weights, distinct knots and knot multiplicities. The four boundary curves share the surface controls and reference four corner vertices. The STEP model has one advanced face in one open shell. It contains no solid or tessellated substitute.

```js
const data = q.surfaceStep(shell)
if (data) {
  const { writeFile } = await import('node:fs/promises')
  await writeFile('quarter-cylinder.step', data)
}
```

The preflight requires four corners separated by more than 10⁻⁷ mm. It rejects closed seams, unclamped axes, collapsed samples, inverted cells and detected crossings. A temporary grid samples each nonempty knot interval, with a maximum of 2,048 cells per patch. An additional [interval test](../kernel/cad/surfaces/patch_jacobian.blood) bounds both partial derivatives on subdivided rational Bézier rectangles. These tests can reject valid highly curved surfaces and cannot certify the absence of all nonlocal intersections. The grid serves only for validation. The exact STEP surface and edges are encoded from the spline itself. For polygonal trim loops use [trimmedStep](trim.md). Offset display meshes have no spline STEP export.

At the Wasm boundary `cad_surface_step` takes spline JSON, an ISO timestamp of 24 bytes and a writable byte span. A zero result means unsupported geometry. A length larger than the supplied span is the required size, and leaves the span untouched. Run `node --experimental-strip-types --test tests/patch-step.test.ts` after rebuilding.

## Intersections

Use an origin and direction for a line. For analytic supports supply a `kind` and an `origin`, plus a normal `axis` for a plane, a `radius` for a sphere, or both for a cylinder. A torus takes `origin`, `axis`, `major` and `minor` radii. Only ring tori with the major radius larger than the minor radius are supported. Lines and analytic supports extend without trimming.

| Adapter method | Blood export | Scope |
| --- | --- | --- |
| `lineSurface(line, support)` | `cad_line_surface` | Plane, sphere or cylinder |
| `lineTorus(line, torus)` | `cad_line_torus` | Up to four isolated points |
| `curvePlane(c, plane)` | `cad_curve_plane` | NURBS curve against a plane |
| `curveSurface(c, support)` | `cad_curve_surface` | NURBS curve against a plane, sphere or cylinder |
| `surfacePlane(s, plane, steps = 32)` | `cad_surface_plane` | Open and closed section polylines on a clamped rational patch |
| `surfaceIntersection(a, b, seeds, steps = 64)` | `cad_surface_intersection` | Seeded transverse paths on two regular NURBS patches |
| `surfacePlaneTrim(s, plane, keep, steps = 24)` | `cad_surface_plane_trim` | Oriented UV regions on one side of a plane |
| `surfacePair(a, b)` | `cad_surface_pair` | Analytic sections listed below |
| `linePatch(line, s, seed)`, `curvePatch(c, s, seed)` | `cad_patch_hit` | One local transverse intersection on a NURBS patch |

The first four methods return `{ overlap, points }`. Each isolated hit contains `t` and `point`. Hits follow increasing parameter, with line parameters measured against the input direction. An empty array and `overlap: false` indicate a miss. A coincident line or an overlapping knot span returns `overlap: true` without enumerating isolated points on other spans.

The [curve intersection routine](../kernel/cad/surfaces/intersection/curve_plane.blood) builds a Bernstein polynomial on each span, isolates derivative roots and checks the original geometry between and at those roots. The [torus routine](../kernel/cad/analysis/torus_query.blood) partitions a quartic by its cubic derivative. These numerical tests use a geometric tolerance of 10⁻⁸ mm. Near-tangent roots can merge at this tolerance. Ill-conditioned inputs may fail.

[Analytic surface pairs](../kernel/cad/surfaces/intersection/intersections.blood) return a tagged result for empty, coincident, point, line, lines, circle, circles or ellipse. Ellipse vectors are semiaxes. Supported pairs include planes with planes, spheres or cylinders, sphere pairs and parallel cylinder pairs. A sphere and cylinder support coaxial circles, misses and first contact. Oblique cylinder pairs and general sphere-cylinder intersection curves are unavailable.

The [plane section solver](../kernel/cad/surfaces/intersection/patch_section.blood) returns an array of paths. Each has a `closed` flag and an ordered `samples` array of `{u, v, point}`. A miss yields an empty array. An interior cycle repeats its first point. At a closed geometric seam the final sample can have different UV coordinates. Separate paths remain separate if they meet only in world space.

The solver uses weighted control distances to exclude empty patches, isolates rational Bernstein spans and subdivides potential crossings. It checks the numerator for monotonicity before connecting edge roots and verifies every reported vertex against the original patch and plane within 10⁻⁸ mm. Choose `steps` between 1 and 256. The maximum width and height of a terminal cell are each 1/`steps` of the respective parameter range. Straight chords between samples have no prescribed world-space error bound.

Supply a regular patch clamped in both directions. Coincidence, a detected tangency to the plane, branching, isolated corner contact and unresolved subdivisions fail the query. Limits are 4,096 distinct section vertices, 32,768 visited cells and 44 subdivision levels. These numerical tests do not certify topology at sub-tolerance separations or singularities between samples. Run `node --experimental-strip-types --test tests/surface-sections.test.ts` after rebuilding.

The [local patch solver](../kernel/cad/surfaces/intersection/patch_intersection.blood) takes a seed `{ t, u, v }` in the actual curve and patch domains. It returns one nearby `{ t, u, v, point }` after a damped Newton solve. Tangency, degeneracy or nonconvergence can fail the request even if other solutions exist. The solver makes no claim about all intersections.

Invalid, unsupported or numerically unresolved queries throw in the adapter. At the WebAssembly boundary a zero return length indicates failure. Discard the output buffers on failure.

### Seeded patch intersections

Call `q.surfaceIntersection(a, b, seeds, steps = 64)` for intersections of two regular NURBS patches. Supply at least one nearby pair of UV positions per branch of interest, in the actual parameter ranges. Using the quarter cylinder `shell` above, this cuts it halfway up with a second patch.

```js
const square = q.extrudeSurface(
  {
    u: { degree: 1, knots: [0, 0, 1, 1] },
    points: [{ x: 0, y: 0, z: 4 }, { x: 2, y: 0, z: 4 }],
  },
  { x: 0, y: 2, z: 0 },
)
const paths = q.surfaceIntersection(shell, square, [
  { a: { u: 0.5, v: 0.5 }, b: { u: 0.35, v: 0.35 } },
])
```

Each path has a `closed` flag and ordered `samples`. A sample contains `a` and `b` parameter pairs, a world-space `point` and a unit `tangent` oriented by the cross product of the two surface normals. The [Blood tracer](../kernel/cad/surfaces/intersection/surface_trace.blood) predicts along that tangent, then intersects the two linearized tangent planes with a transverse plane. A damped correction brings the two evaluated positions within 10⁻¹⁰ mm. The solver adjusts step size for curvature and both parameter scales. At a boundary it solves for a constant parameter, checking for a turn back into the domain. An interior loop repeats its first sample. If a loop closes at a geometric seam, the final UV values can differ.

The solver checks for duplicate seeds by solving the transverse plane again and comparing positions in both charts. It explores only seeded branches, with no guarantee of discovering all components or bounding chord error. Use 1–16 seeds and 4–256 steps. The step count controls the nominal spacing as a fraction of each parameter span. At most 8,192 samples are returned in total.

An empty array indicates a proven separation of the control hulls. A bad seed, an unresolved cut or a path below the geometric tolerance can throw even for separated surfaces. Tangent planes with unit-normal cross product below 10⁻⁶ and singular frames also throw. The Wasm export `cad_surface_intersection` returns no partial paths on failure. Its single-value statuses −2, −3 and −4 indicate tangency, unresolved continuation and a singular frame, respectively. Run `node --experimental-strip-types --test tests/surface-intersection.test.ts` after rebuilding.

### Turning plane sections into trim wires

`q.surfacePlaneTrim(surface, plane, keep, steps = 24)` returns an array of retained regions. Each region can be passed directly to `q.trimSurface`, `q.trimClassify` or `q.trimmedStep`. Choose `'positive'` for the side pointed to by the plane axis or `'negative'` for the other side. An uncut patch returns either its full rectangular boundary or an empty array.

```js
const cut = { kind: 'plane', origin: { x: 0, y: 0, z: 4 }, axis: { x: 0, y: 0, z: 1 } }
const regions = q.surfacePlaneTrim(shell, cut, 'negative')
const meshes = regions.map((loops) => q.trimSurface(shell, loops))
```

The [Blood wire builder](../kernel/cad/surfaces/trim/section_trim.blood) joins open sections along the retained chart edges, separates disconnected islands and orders holes under their surrounding boundary. Within each region, the first wire runs counterclockwise and each hole clockwise in UV coordinates. The first vertex is implicit at closure. The vertices of each cut lie on the cutting plane to section tolerance. The intervening straight UV segments approximate a curved intersection, so their images on the patch can deviate from the plane. Trimmed STEP preserves these chosen UV segments on the original surface.

Use an open, clamped patch accepted by the trim validator and 1–64 steps. The combined limit is 16 wires and 192 vertices after removing redundant collinear points. Coincidence with a domain edge, tangential contact, crossing or touching wires, singular samples and unresolved sections are unsupported. Mesh and STEP operations apply their own complexity limits. Run `node --experimental-strip-types --test tests/section-trim.test.ts` after rebuilding.

## Solid classification and clearance

In **Model**, select a construction point in the feature tree. Hold Shift to add more points, then use **Search commands → Classify points**. The read-only report lists points in selection order and gives the classification, signed distance and closest boundary coordinates in millimeters. A faceted result approximates curved faces. Close the report with Done or Escape.

Blood resolves linked and offset points in the current part's world coordinates. The entire selection must consist of distinct, active construction points. A suppressed point or a point with a missing support cannot be measured. Reopen the report after an edit to evaluate the updated points.

In the **Bushing inspection points** gallery project, select Bore center, Linked midpoint and Rim point. The bore center is in air, 2 mm from the inner wall. The midpoint is 1 mm inside the material. The rim point lies exactly on the outer wall.

Call `q.solidPoint(features, { x, y, z })` to locate a point relative to a part. The returned `signedDistance` is negative inside material, positive outside and zero within 10⁻⁸ mm of the boundary. The `classification` is `inside`, `outside` or `boundary`. The result includes one nearest world-space point in `closest`. More than one nearest point can exist.

For a batch, `q.solidPoints(features, points)` replays the source once for 1–4,096 points. The [Blood implementation](../kernel/cad/analysis/solid_query.blood) uses the analytic supports of the recognized body when `analytic` is true. These include rotational sections, rounded blocks, drilled plates, [extrusions with corner radii](fillet-prism.md) and eligible pairs of cylinders or spheres with sharp or [finished seams](seam-finishes.md). Otherwise it tests the closest points on the closed triangle boundary and sums the oriented shell angles. The faceted batch limit is 20 million triangle-point pairs. Voids and through holes are outside the material. Queries take one part history and exclude assembly placements.

## Finding patch intersections without seeds

Call `q.discoverIntersections(a, b, steps = 64)` with two regular NURBS patches. For example, `q.discoverIntersections(shell, square)` finds the arc in the seeded example above. Each path has the same `closed` flag and ordered samples with UV pairs on both surfaces, a point and a unit tangent. An empty array means the search separated every pair of candidate regions. A detected tangency, coincidence, singular frame, unresolved region or search limit throws and discards all paths.

The [search](../kernel/cad/surfaces/intersection/trace_discovery.blood) starts with one rational Bézier control net per nonempty knot rectangle. It [subdivides the nets](../kernel/cad/surfaces/intersection/trace_discovery_hulls.blood) in homogeneous coordinates, rejecting pairs whose control hulls separate along a tested axis. A candidate pair needs bounds on its surface derivatives that establish transverse rank throughout the pair. The solver probes the center and, if needed, the eight sides of the four-dimensional parameter box. It corrects on the original splines and checks for duplicates in both parameter charts before tracing a new branch.

Use 4–256 steps. The search targets a fraction `1 / clamp(steps / 4, 8, 32)` of each parameter range. Continuation uses at least 64 nominal steps to reduce jumps between close branches. This is a numerical search. It cannot guarantee exhaustive discovery or a maximum chord error. Very close branches, small clipped arcs and sharply folded regions can merge, escape detection or exhaust the search. For a known branch, supply a nearby seed to `surfaceIntersection`.

The Wasm export `cad_discover_intersections` takes `{ a, b, steps }` and returns the same packed records and status codes as `cad_surface_intersection`. The search allows up to 256 nonempty knot rectangles per patch, 65,536 visited pairs, 60 subdivision levels, roughly 16,384 correction attempts, 16 branches and 8,192 total samples. Run `node --experimental-strip-types --test tests/surface-discovery.test.ts` after rebuilding.
