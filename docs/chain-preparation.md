# Prepare directed CAD chains for milling

Load [the rounded plate boundary](../examples/cam/chain.json) in the chain review. Its three lines and semicircle enclose a 20 × 16 mm rectangle plus half an 8 mm radius circle. Expect a counterclockwise contour, approximately 420 mm² of area and 81 mm of boundary. Inspect the 3 mm deep pocket in the stock review.

## Author one chain

Coordinates use the stock XY frame and millimetres. Every segment needs a `kind`, `start` and `end`. Supply each point as an object with `x` and `y`.

| Kind     | Extra fields          | Interpretation                                                                                                               |
| -------- | --------------------- | ---------------------------------------------------------------------------------------------------------------------------- |
| `line`   | None                  | Directed line between distinct points                                                                                        |
| `arc`    | `center`, `clockwise` | Circular sweep in the selected direction. Both endpoints must share the same radius. Use two or more arcs for a full circle. |
| `bezier` | `c1`, `c2`            | Cubic Bézier with ordered control points and nonzero end tangents                                                            |

The kernel orders up to 128 directed segments by exact endpoint equality. The first point of a loop is the authored joint with smallest X, then smallest Y. An open trace starts at its unique source. Segment order in the input is immaterial. Gaps, inconsistent directions, branches and multiple disconnected loops are rejected. Reverse every segment and its associated controls to reverse a loop, including each arc direction.

Supply a chord `tolerance` from 0.00001 through 1 mm. This bounds the geometric approximation and never joins nearby endpoints. Circular subdivisions use a sagitta bound. Cubic subdivisions use the convex hull of controls projected monotonically onto each chord. Adjacent hulls must admit a separating line at their joint. Nonadjacent chord error envelopes must stay apart. Ambiguous or self-intersecting paths, vanishing loops, collapsed curves and paths beyond 256 chords fail. Refining tolerance can distinguish close sections but raises the chord count.

## Select material removal

| Mode      | Input                                    | Prepared mill operation                                            |
| --------- | ---------------------------------------- | ------------------------------------------------------------------ |
| `trace`   | Open or closed path                      | Feed on the chain centerline                                       |
| `inside`  | Closed strictly convex loop              | Offset inside by cutter radius and finish the boundary             |
| `outside` | Closed strictly convex loop              | Offset outside by cutter radius and miter corners                  |
| `region`  | One closed loop and positive `step_over` | Clear the convex pocket or use the existing concave region planner |

Choose a flat tool. Give diameter and flute length in millimetres and feed and plunge rates in mm/min. Supply rectangular `stock`, retract `clearance`, cut `depth` and `step_down`. Optional fields include stock `resolution`, `fixtures` and a `travel` box. Normal cutter, travel, fixture, stock, operation and review checks still apply. A collapsed inset, lost inside wall or inaccessible concave branch can prevent planning. For separate island loops, use the [region workflow](linked-machining.md).

The output reports `closed`, `orientation` (`cw`, `ccw` or `open`), ordered `points`, chord `length`, unsigned polygon `area` (zero when open), serialized mill `job` and the simulation `report`. Closed point lists omit the repeated start. The trace operation appends it for the final cut.

The generated job uses the accepted polyline. Compensation and stock comparison refer to that approximation. Chord error, corner miters and sampled stock uncertainty all affect the result. Rebuild the chain after editing its source. The generated job is a snapshot for simulation only.
