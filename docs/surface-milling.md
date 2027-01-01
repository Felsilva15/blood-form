# Review rest clearing and fixed-axis surface paths

These examples run in simulation. Dimensions are millimetres, feeds are millimetres per minute and angles are degrees. Stock extends from its lower-left corner at Z = 0 down to negative Z. All cutters stay vertical. Material is represented by one remaining height per XY cell.

## Inspect the sample jobs

- [Corner cleanup](../examples/cam/cleanup.json) uses a 10 mm flat cutter, then a 2 mm flat cutter in the same pocket. Compare the two stock checkpoints at X = 6.125, Y = 6.125. The first operation leaves the top intact there. The second reaches Z = −4. Replace `rest` with `pocket` to measure the cost of covering the full area again.
- [Ball ramp](../examples/cam/ball-ramp.json) feeds the tip from (5, 8, 0) to (25, 8, −5). A section through the center shows the spherical tip contact. Change `ball` to false and the leading disk edge reaches the sloping cut earlier.
- [Drafted mold](../examples/cam/mold.bloodform) includes a saved [parallel setup](../examples/cam/mold.json). Open the part and regenerate with the part as the target. A 2 mm ball cutter follows 44 × 28 protected tiles. Change the draft between 15°, 30° and 45°, then inspect the new slopes and remaining material. At 30° the theoretical flat cusp is about 0.052 mm. Extra material near the shoulders can exceed 1 mm.

## Remove reachable stock

Use `rest` or `adaptive` with a flat tool, a rectangular or strictly convex pocket, `depth`, `step_down`, `step_over` and optional radial `allowance`. The [named pocket](linked-machining.md) workflow can supply the region and depth. The stock grid pitch must be at most the tool radius. Up to eight operations can request these strategies per job.

The kernel verifies and simulates the active prefix. It projects reachable remaining cell centers onto each compensated pass and retracts across disconnected spans. A rest pass requires earlier motion and errors when no reachable samples remain. Sub-cell slivers, thin necks and inaccessible corners can remain.

For adaptive clearing, set `engagement` from 15° to 180° or omit it for 90°. The kernel probes the advancing semicircle in 24 angular bins along the proposed pass. It halves row spacing above the target until the stock resolution limits refinement. A full-width entry or tight transition can still exceed the target. The `engagement` report includes occupied rows, entries, lateral cut length, skipped chord length, sampled peak angle and a `limited` flag. The estimate excludes axial entry forces and passage between sample points. Check residuals and any limit warning.

## Program continuous motion

| Kind | Inputs | Path and limitations |
| --- | --- | --- |
| `ramp` | Two distinct `points`, depth and stepdown | Repeated alternating traverses descend to final depth. Both cutter footprints must fit. |
| `helix` | Center `x,y`, finished outside `width`, depth and stepdown | Stepdown bounds pitch per full turn. Inscribed linear chords limit radial sagitta to 0.01 mm. A level final ring leaves a central core when the diameter is large. |
| `deburr` | Convex outside polygon in `points`, edge setback in `depth`, stepdown | A ball tip contacts the top and side of an assumed right-angle wall at equal setbacks. Setback must be below ball radius. Corners use offset miters, so inspect residuals there. Prepare the exterior first. |

A tool with `ball: true` uses a hemisphere and cylindrical shank, with flute length at least the nominal radius. Flat and ball tips use the lowest point as programmed Z. For sloped feeds the simulator computes the active interval of the tool disk at each cell. It minimizes the spherical tip height on that interval or takes the lower flat endpoint. The inner and outer volume bounds shrink and grow the test radius by the cell half-diagonal while keeping the sphere center fixed.

Review events with variable heights carry a `depths` array in `cells` order. Uniform events retain one `z`. Replaying motion recomputes removal from verified geometry. Fixture and holder checks use the full cylinder and the whole move's vertical extent, which can reject close but clear sloping passes. Ramps, helical walls and edge breaks have no independent target comparison.

## Finish a projected surface

Use one operation per setup. Supply `columns` and `rows` from 1 through 64, `step_down`, `step_over` no greater than the cutter diameter, and optional vertical `allowance`. Supply row-major tile-top Z values in `heights`, or select the current CAD part and omit `heights`. The kernel centers the evaluated body in XY and places its bottom on the stock bottom. It checks closed shell incidence and clips the complete supported facets against each tile. Simple planar extrusions, draft, selected faceted edge finishes and simple circular removals are supported. Unsupported models and competing height inputs fail.

| Kind | Selection and tool | Coverage |
| --- | --- | --- |
| `parallel` | Flat or ball | Parallel X rows over the projection |
| `guided` | Two points in stock define a nonzero direction | Parallel clipped chords along the guide |
| `radial` | Flat or ball | Diametric passes through the drive window center with spacing bounded at the outer radius |
| `flowline` | Two to 256 points | Project a single polyline along the tiles. This follows an authored guide, independent of surface parameters. |
| `blend` | Two guides with 2 to 128 matching stations each | Interpolate rows along the two polylines with an equal blend fraction at each station |
| `crossflow` | Same paired guides | Run across the strip between corresponding stations, including each shared seam once |
| `hybrid` | Flat or ball, `transition` from 1° through 89° | Parallel passes over shallow areas and tighter, axis-aligned passes along steep walls |
| `flats` | Flat tool | Split equal-height runs around raised obstacles, reaching accessible horizontal floors exactly. |
| `waterline` | Flat or ball | Closed constant-height loops around reachable cells. Check for remaining uncut interiors and staircase corners. |
| `pencil` | Ball tool | Follow accessible tile-wall valleys at the ball contact offset. Isolated passes leave unrelated regions untouched. |

For projected curves the kernel bounds the entire linear chord against every nearby tile. Both endpoints stay at or above this required tip height. A ball uses the spherical rise at the nearest tile point. Adjacent chords share the more conservative height. This protects the projected surface and can leave stock at steep transitions.

For ball `parallel`, `guided`, `radial`, `hybrid`, `blend` and `crossflow`, `scallop` below radius R additionally limits pitch to 2√(scallop × (2R − scallop)). The `surface` report gives pitch and theoretical interior flat cusp. The bound does not apply to corners, clipping, transitions, curved surfaces or the approximation between the solid and protected tiles.

Review `max_rest`, `rest_mm3`, the signed residual map and the volume interval together. Residuals compare sampled remaining stock against the original target, including any intentional allowance. The grid cannot represent undercuts, disconnected material along Z or part release. Unreachable regions may remain even when no sampled point overcuts. No program here establishes physical clearance, cutting conditions or controller readiness.

### Follow paired guides

Open the [drafted mold](../examples/cam/mold.bloodform), then import the [transverse flowlines](../examples/cam/flowlines.json) in Job setup. The six XY points give the three stations of the first guide followed by the three stations of the second. Both guides run in the same direction. Keep the order and change `kind` to `blend` in a copy to compare the two directions.

Each pair of guide segments defines a bilinear patch in the stock plane. **Blend two guides** holds the fraction between guides constant along a whole pass. The longest connecting segment determines spacing. **Transverse flowlines** holds the fraction along each guide segment constant and travels between guides. The longer guide segment in each patch determines the number of intervals in that patch. The kernel rejects singular corners, winding changes and any contact between nonadjacent patches. Up to 4,096 intervals fit in one operation, subject to the movement and tile check budgets.

These curves sample a parameterized XY strip. The protected height tiles still supply Z. The pitch bounds corresponding XY stations, with no guarantee of uniform 3D spacing or a cusp limit at transitions. Native spline parameters, closed strips and trimmed surface seams remain unavailable.

### Select the drive window

In Job setup, choose **Parallel finishing**, **Guided finishing**, **Radial finishing** or **Steep and shallow**. The four tool center window fields default to zero for the entire stock. To restrict the passes to a rectangle, give a lower-left corner (`x`, `y`) and positive `width` and `length` in millimeters. All four bounds must fit inside the stock. The underlying grid still represents the entire stock. The cutter can extend outside the rectangle. Nearby protected tiles, stock and fixtures there still participate in contact and collision checks. The residual report includes unselected areas.

### Follow a steep wall

Use the drafted mold and add **Steep and shallow**. Delete the original parallel operation to keep a single surface operation, then set **Steep from** to 35°. Generate and compare the residual view with the original parallel passes.

For each tile, the kernel takes the larger absolute one-sided height difference along each axis divided by that axis’s tile spacing. The angle from horizontal is the arctangent of the resulting gradient magnitude. This keeps a thin crest visible where a centered difference could cancel opposite slopes. Shallow lanes run along X. On steep tiles the lane direction is Y if the larger gradient is along X, otherwise X. The planner divides the pitch by the largest estimated slope secant along each steep run, rounds up the number of lanes and centers them in equal bands. It retracts between runs. The 4,096 lane budget is in addition to existing motion and contact limits.

The report gives the maximum pitch and flat cusp estimate, plus `surface.hybrid` with the minimum pitch and counts of steep and shallow lanes. Each lane counts once regardless of depth passes. The gradient guides spacing only. Protected tile geometry governs cutter height over every chord. Inspect corners, abrupt changes in lane direction and uncut regions independently. The estimates cannot certify a cusp bound across a slope transition.

## Check indexed bores in shared stock

Select Manufacturing → Simulation → Indexed cuts. Load [the housing example](../examples/cam/indexed.json), simulate and save the review. The block is centered at the origin. Each cut specifies a face point and plunge depth in mm, with B tilt from +Z and C azimuth about Z in degrees. The model uses a flat cylindrical cutter, full exposed cutting reach and a cylindrical holder of the specified radius and length. The tool pivots at the back of the holder. Indexing is limited to ±90° B, ±360° C and 180° between C positions. Linear limits are ±250 mm in XY and −100 to 250 mm in Z.

The pivot returns to (0, 0, 200) for every orientation change. The fixture checks reserve the full index envelope and enclose the locked transfer, approach and plunge. Close passes can be rejected. Material is evaluated in one voxel grid across all cuts. The lower and upper estimates use the half-diagonal of each cell. The two perpendicular through holes in the example remove roughly 702 mm³ including their intersection only once. A duplicate cut with no new sampled material is rejected. Keep the grid under six million cell/cut pairs. The dialog models indexed plunges only. It has no machine output, CAD association, general undercut milling or physical head model.
