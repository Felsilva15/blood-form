# Prepare directed CAD chains for milling

Load [the rounded plate boundary](../examples/cam/chain.json) in the chain review. Its three lines and semicircle enclose a 20 × 16 mm rectangle plus half an 8 mm radius circle. Expect a counterclockwise contour, approximately 420 mm² of area and 81 mm of boundary. Inspect the 3 mm deep pocket in the stock review.

## Author each chain

Coordinates use the stock XY frame and millimetres. Every segment needs a `kind`, `start` and `end`. Supply each point as an object with `x` and `y`.

| Kind     | Extra fields          | Interpretation                                                                                                               |
| -------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `line`   | None                  | Directed line between distinct points                                                                                        |
| `arc`    | `center`, `clockwise` | Circular sweep in the selected direction. Both endpoints must share the same radius. Use two or more arcs for a full circle. |
| `bezier` | `c1`, `c2`            | Cubic Bézier with ordered control points and nonzero end tangents                                                            |

The kernel orders up to 128 directed segments by exact endpoint equality. The first point of a loop is the authored joint with smallest X, then smallest Y. An open trace starts at its unique source. Segment order in the input is immaterial. Gaps, inconsistent directions, branches and multiple disconnected loops in one segment list are rejected. Reverse every segment and its associated controls to reverse a loop, including each arc direction.

Supply a chord `tolerance` from 0.00001 through 1 mm. This bounds the geometric approximation and never joins nearby endpoints. Circular subdivisions use a sagitta bound. Cubic subdivisions use the convex hull of controls projected monotonically onto each chord. Adjacent hulls must admit a separating line at their joint. Nonadjacent chord error envelopes must stay apart. Ambiguous or self-intersecting paths, vanishing loops, collapsed curves and paths beyond 256 chords across all loops fail. Refining tolerance can distinguish close sections but raises the chord count.

## Select material removal

| Mode      | Input                                                            | Prepared mill operation                                                            |
| --------- | ---------------------------------------------------------------- | ---------------------------------------------------------------------------------- |
| `trace`   | Open or closed path                                              | Feed on the chain centerline                                                       |
| `inside`  | Closed outer loop, optional inner loops                          | Finish each wall from the side that removes material                               |
| `outside` | One closed loop                                                  | Miter convex outlines or check a complete exterior offset around a concave profile |
| `region`  | Closed outer loop, optional inner loops and positive `step_over` | Clear a convex pocket or retract between separated cuts in a region                |

Choose a flat tool. Give diameter and flute length in millimetres and feed and plunge rates in mm/min. Supply rectangular `stock`, retract `clearance`, cut `depth` and `step_down`. Optional fields include stock `resolution`, `fixtures` and a `travel` box. Normal cutter, travel, fixture, stock, operation and review checks still apply. A collapsed inset, lost inside wall or inaccessible concave branch can prevent planning. Concave contours must have one simple offset with room for the full cutter. If the offset splits, folds or collapses, choose a smaller cutter or divide the job manually.

The output reports `closed`, `orientation` (`cw`, `ccw` or `open`), ordered `points`, chord `length`, unsigned polygon `area` (zero when open), serialized mill `job` and the simulation `report`. Closed point lists omit the repeated start. The trace operation appends it for the final cut.

The generated job uses the accepted polyline. Compensation and stock comparison refer to that approximation. Chord error, corner miters and sampled stock uncertainty all affect the result. Rebuild the chain after editing its source. The generated job is a snapshot for simulation only.

## Preserve an island and clear a well

1. In **Manufacturing → Simulation → Chain** choose **Nested example** or import [chain-islands.json](../examples/cam/chain-islands.json). Each entry in `islands` is a separate list of directed segments. Supply up to 15 inner loops. Chain 1 always describes the outer boundary.
2. Run the study. It should show a 52 mm square, a protected 15 mm radius disk and a 12 mm square well in the disk. Loop 2 belongs to loop 3 even though the well appears first. All three loops run counterclockwise. Containment determines which side retains material. Even levels describe recesses and odd levels describe islands.
3. Inspect the table and the drawing. Each entry in `boundaries` gives the loop number, parent (0 for the root), level, orientation, points, area and length. The top-level measurements refer to the outer loop. The polygonal `net_area` adds recesses and subtracts islands. It estimates the target footprint before cutter compensation.
4. Select **Save job for Job setup**. Close Chain, open **Milling → Job setup → Import job**, load the saved JSON and generate it. The island stays at Z = 0 while the well and surrounding recess reach −3 mm. Save and reopen the setup to repeat the simulation. Editing a chain hides the previous download until another successful run.

For all compensated chains, including a single curved outline, `margin` records the largest chord error bound as the operation's radial allowance, with a minimum of 0.001 mm for nonzero bounds. Straight chains need no approximation margin. Both rounded examples reserve 0.05 mm on every boundary. A trace follows the polyline directly. Keep this allowance when reusing the generated operation. Reducing it loses the original curve clearance check. The stock must contain each chord and its error envelope. The [region checks](linked-machining.md) reject touching loops, inadequate spacing or a vanished well. Open and outside paths cannot include islands.

[Compiled checks](../tests/cam-chain.test.ts) compare entire cut segments with the analytical circle and verify compensation on a reentrant wall in both directions. The [offline workflow](../tests/cam-chain.spec.ts) checks the saved result after a reload.
