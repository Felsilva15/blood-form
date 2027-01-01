# Review rest clearing and fixed-axis surface paths

These examples run in simulation. Dimensions are millimetres, feeds are millimetres per minute and angles are degrees. For vertical milling, stock extends from its lower-left corner at Z = 0 down to negative Z. Material is represented by one remaining height per XY cell. The [indexed study](#check-indexed-bores-in-shared-stock) uses a centered block and a full 3D grid.

## Inspect the sample jobs

- [Corner cleanup](../examples/cam/cleanup.json) uses a 10 mm flat cutter, then a 2 mm flat cutter in the same pocket. Compare the two stock checkpoints at X = 6.125, Y = 6.125. The first operation leaves the top intact there. The second reaches Z = −4. Replace `rest` with `pocket` to measure the cost of covering the full area again.
- [Ball ramp](../examples/cam/ball-ramp.json) feeds the tip from (5, 8, 0) to (25, 8, −5). A section through the center shows the spherical tip contact. Change `ball` to false and the leading disk edge reaches the sloping cut earlier.
- [Drafted mold](../examples/cam/mold.bloodform) includes a saved [parallel setup](../examples/cam/mold.json). Open the part and regenerate with the part as the target. A 2 mm ball cutter follows 44 × 28 protected tiles. Change the draft between 15°, 30° and 45°, then inspect the new slopes and remaining material. At 30° the theoretical flat cusp is about 0.052 mm. Extra material near the shoulders can exceed 1 mm.

## Remove reachable stock

Use `rest` or `adaptive` with a flat tool, `depth`, `step_down`, `step_over` and optional radial `allowance`. Both strategies accept rectangles and simple polygonal pockets, including concave profiles. The [named pocket](linked-machining.md) workflow can supply the region and depth. The stock grid pitch must be at most the tool radius. Up to eight operations can request these strategies per job.

The kernel verifies and simulates the active prefix. It projects reachable remaining cell centers onto each compensated pass and retracts across disconnected spans. A rest pass requires earlier motion and errors when no reachable samples remain. Sub-cell slivers, thin necks and inaccessible corners can remain.

For adaptive clearing, set `engagement` from 15° to 180° or omit it for 90°. The kernel probes the advancing semicircle in 24 angular bins along the proposed pass. It halves row spacing above the target until the stock resolution limits refinement. A full-width entry or tight transition can still exceed the target. The `engagement` report includes occupied rows, entries, lateral cut length, skipped chord length, sampled peak angle and a `limited` flag. The estimate excludes axial entry forces and passage between sample points. Check residuals and any limit warning. [Compare stock-aware and fixed-step passes](adaptive-clearing.md).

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

### Bound the crest on the generated passes

Import the [stepped coupon](../examples/cam/crest.json) in **Manufacturing → Job setup**, generate and expand **Setup and verification**. The same **Surface coverage** section appears in the downloaded setup sheet. The two terraces meet at X = 6 mm. The 2 mm ball cutter changes from a shallow raster to tighter lanes near the wall. The nominal flat cusp is about 0.1223 mm with a 0.135 mm scallop setting.

In the 61.8125 mm² drive window, all requested stock sees some removal. Yet the maximum excess approaches 3 mm at the low side of the wall. The lower terrace asks for Z = −4 mm. The adjoining protected tile at Z = −1 mm constrains the tool up to the join. At 0.125 mm stock resolution the review bounds peak excess between 3.0000 and 3.0009 mm, and places the highest upper bound in the strip X = 5.875 to 6 mm. Increase the stock cell size to 0.25 mm and compare the wider interval.

The `surface.bounds` record is available with `review: true` for parallel, guided, radial, hybrid, blend and transverse flowline passes. It uses the selected drive window, or the full stock rectangle if no window was set. For a paired strip this includes stock outside the guides. Each tile is compared against its protected Z plus vertical allowance, capped at the stock top. The existing residual samples still include that allowance and cover the whole stock.

| Fields | Interpretation |
| --- | --- |
| `area`, `crest_min`, `crest_max` | Reviewed XY area in mm² and lower and upper bounds on peak vertical excess in mm. On an interior flat this includes the crest between adjacent passes. At transitions it includes the stock left to avoid gouging the next tile. |
| `x`, `y`, `width`, `length` | One clipped stock cell fragment attaining the highest upper bound. The actual peak may lie elsewhere. |
| `volume_min`, `volume_max` | Bounds on excess material in mm³ within the window. |
| `missed_min`, `missed_max` | Bounds in mm² on stock still at its original height where the target requests removal. Shallow cuts count as touched even if they leave excess. |
| `above_min`, `above_max` | Bounds in mm² on the area with more excess than the requested `scallop`. With this setting omitted or zero the comparison is disabled and both values are zero. |
| `tiles`, `columns`, `rows` | One digit per target tile starting at the lower left, X changing fastest. The highest applicable code within the selected part of each tile determines its color. |

The tile codes are 0 for outside the window, 1 for no removal requested, 2 for all requested areas touched, 3 or 4 for possible or definite excess above the setting and 5 or 6 for possible or definite untouched stock. A definite finding needs a whole cell fragment. A tile can contain both excess and untouched stock. Use the numerical intervals to assess both.

The kernel starts from the inner and outer stock envelopes of all verified plunges and cutting segments. It intersects stock cells with the target tiles and the exact rectangular window. A single straight sweep of the ideal cutter is convex. When that sweep cuts all four corners of a cell, its highest corner contact bounds the stock left across the cell. Combining four unrelated corner cuts could hide a ridge. The kernel also uses the nearest distance from the axis segment to each cell, the lowest tip Z and the ball lift to bound removal. Grid vertices provide independent locations for lower estimates of the peak. If eight million vertex checks are exhausted, `refined` is false, incomplete lower estimates are discarded and whole-cell envelopes remain available.

These bounds cover the projected tile model. They exclude the error of projecting the original CAD surface, tool deflection, runout and physical surface finish. Positive excess can come from a wall, a transition or an inaccessible area. Inspect the location and coverage map before treating a flat scallop setting as a useful estimate.

## Check indexed bores in shared stock

Select **Manufacturing → Simulation → Indexed cuts**. Load [the housing example](../examples/cam/indexed.json), simulate and save the review. The two perpendicular bores remove about 702 mm³, counting their intersection once. Then select **Angled slot example** to load [a tilted slot and side bore](../examples/cam/indexed-slot.json). Inspect the middle XY, XZ and YZ sections of the 80 × 80 × 80 grid. Dark cells are removed. Expand **Motion and material removal** to see where the cutter travels and how much material each segment removes.

### Program a locked plane

The origin is the center of the stock. Each cut specifies a point on an outward-facing stock face, a positive plunge depth in mm, a B tilt from +Z and a C azimuth about Z in degrees. The cutter is a flat cylinder with the entire exposed reach available for cutting. It has a cylindrical holder. The pivot is at the back of the holder.

Omit `points` for a bore. To mill a slot after plunging, give a sequence of local XY offsets in mm. Every offset is measured from the original plunge tip. The example tilts B by 30° with C at 0°, plunges 8 mm, feeds to (0, 8) and then to (4, 8). Total lateral feed is 12 mm. The tool retracts along its axis at the final point. Repeated coordinates on adjacent moves and feeds with tip centers outside the block are rejected.

With B and C locked, the kernel maps each point to `plunge tip + x U + y V` using these local directions.

- U = (cos B cos C, cos B sin C, −sin B)
- V = (−sin C, cos C, 0)

The pivot returns to (0, 0, 200) before any rotary change. Limits are ±90° B and ±360° C. Each change in C, including the first from 0°, must stay within 180°. Pivot travel is limited to ±250 mm in X and Y and −100 to 250 mm in Z. The kernel verifies the commanded branch, reconstructs the tip from the pivot and checks the programmed points. Simultaneous rotary and linear movement is unavailable.

The fixture check reserves an envelope around the pivot for the full rotary transition. During translation the kernel encloses the swept cutter and holder separately in axis-aligned boxes. It checks the holder and rapid cutter travel against the original stock, and both bodies against every fixture on approach, feeds and retract. These boxes can reject close passes that would clear.

### Read the stock report

The kernel sweeps the plunge cylinder and each lateral segment through one shared volume. A lateral sweep has a capsule footprint in the locked plane and extends along the tool axis for the cutting reach. Each removed voxel center contributes to the first cutting move covering it. The report uses zero-based `moves[].cut` and gives `moves[].removed` in mm³. Every cut must remove at least one new sample. Thin features can disappear between samples. The `lower` and `upper` volume estimates use each voxel’s half-diagonal to account for unresolved boundaries.

The saved report includes all `nx × ny × nz` centers. Starting at the negative stock limits, the linear index is `n = (k * ny + j) * nx + i` for X, Y and Z indices i, j and k. In `removed_hex`, hexadecimal digit `floor(n / 4)` uses bit `n % 4` to indicate removal, low bit first. Unused high bits in the last digit are zero. The section views show the upper of two central layers for even counts and support up to 160 cells per axis.

Limit each setup to 24 cuts, 32 fixtures, 256 total plunges and lateral segments, and six million voxel–segment pairs. Pitch must be at least 0.05 mm and at most half the cutter radius. This study has no CAD association, physical machine model, simultaneous machining or machine output.
