# Simulate sheet layouts and wire skims

Both reviews take JSON inputs. Lengths are in millimetres, feed in mm/min and taper in degrees. Reports describe ideal material paths and feed time. They exclude rapid time, acceleration, setup, tool changes, pierce dwell, threading and manual release. Neither review generates controller instructions.

## Reuse a named tool library

Open **Manufacturing → Simulation → Nest sheets** and choose **Tool library**, or import the [four-tool recipe](../examples/cam/panel-library.json). Existing requests with inline cutting parameters still work.

1. Select **Finish 3** under **Sheet tool** and run the simulation. Both 6 mm panels take three layers with the 3 mm router cutter. Inspect the feed, head and red fixture 7 in the review. **Export request** saves the layout, selected name and complete library together.
2. Choose **Fine laser** and run again. The selected process changes to laser and each hole gets a single compensated pierce. **Download review** includes the selected settings, calculated motion, stock and snapshot. **Use fixed settings** replaces the editable recipe with a standalone job. Run it again to verify the same motion without the library.
3. Import the saved router recipe and choose **Import layout**. Select [the two-sheet input](../examples/cam/panels.json). This replaces the sheets, parts, zones, fixtures, spacing, margins, tab width and clearance together. The active library and choice stay in place. Run again to inspect three panels. Switching to a beam now blocks the simulation because the imported job has router vacuum zones.

A named recipe requires `units: "mm"`, a top-level `tool` name and a `tools` list of 1 to 64 entries. Each entry has a unique integer `id` from 1 to 999999, a unique case-sensitive `name` up to 128 bytes, `process`, `head` diameter and `feed` in mm/min. Use positive `cutter`, `flute` and `step_down` for a router. Step down cannot exceed flute length. For laser or plasma use a positive `kerf`. Head diameter must cover the cutting width. The kernel checks every row, including unused entries. One selected tool serves the whole run and must match the request's process. Omit all inline cutting parameters when naming a tool. Unknown fields, tilted or rotating heads and implicit unit conversions are unsupported.

Edit the JSON to add or revise entries. A selection changes the requested name and process on the next run or export. Editing the form invalidates the previous review. Exporting preserves draft settings. Run the simulation to validate them. The kernel returns `snapshot.tool`, `snapshot.units`, the standalone JSON string `snapshot.job` and a `snapshot.revision` tied to the selected tool and resolved job. Edits to unused entries do not change this revision. This identifier does not authorize machine use.

## Check fixed fixtures

Add up to 32 `fixtures` with distinct positive integer IDs, a `sheet` ID and a lower-left rectangle specified by `x`, `y`, `width` and `length`. A fixture excludes that footprint at every height. The kernel checks the complete circular head sweep, including clearance moves and tab crossings, from the first reported position on each sheet. Tangency blocks the job. The approach to that position is unchecked. The planner rejects conflicts with reserved part boxes or motion and does not search for alternate routes. Remnants exclude the fixed rectangles.

In the library example, move fixture 7 to X 50, Y 17 with width 1 and length 2 mm. The rapid move between the two holes crosses it although neither endpoint is inside the fixture. Generation must stop with the fixture ID and move index.

## Route panels on two sheets

Load the [panel sample](../examples/cam/panels.json) into sheet nesting. The 6 mm stock receives two grain-locked panels, each with a clipped corner and a 10 mm hole. The 9 mm stock receives a quarter-turned blank. Set that blank's `grain` to true to demonstrate a failed fit inside its vacuum zone.

| Field                          | Meaning                                                                                                                                                                                                           |
| ------------------------------ | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `sheets`                       | One to 16 sheets with unique positive integer IDs, width, length and thickness. The origin of each sheet is its lower-left corner.                                                                                |
| `parts`                        | One to 128 part IDs and at most 128 total copies. Match thickness exactly. Set `sheet` to require a particular ID. Quantity defaults to one.                                                                      |
| `width`, `length`, `points`    | Reserve the part's rectangular box. An optional local strictly convex outline uses 3 to 128 vertices in contour order. Omit the repeated endpoint.                                                                |
| `holes`                        | Up to 64 circular holes per part, positioned in the local part frame. Diameter must exceed cutter diameter or kerf. Holes must stay inside all walls and apart from each other.                                   |
| `grain`                        | True locks the authored orientation. Otherwise the planner can rotate the box, outline and holes counterclockwise 90°.                                                                                            |
| `zones`                        | Optional router vacuum rectangles, each with sheet ID, x, y, width and length. When supplied, a single zone must contain each entire part box. Coverage does not establish suction or retention.                  |
| `cutter`, `flute`, `step_down` | Positive router dimensions. The flute must reach the bottom. The setup applies one cutter to every assigned sheet.                                                                                                |
| `head`, `margin`, `spacing`    | Head diameter must cover the cutter or kerf. Margin must reach half the sum of both diameters. Spacing between part boxes must reach the full sum. Extended corner miters must stay inside the reserved envelope. |
| `tab`, `clearance`             | Retain a full-thickness tab in the middle of each edge. Retract above every bridge. Clearance defaults to 5 mm.                                                                                                   |

The planner tries assigned parts first, then flexible parts, each group ordered by decreasing rectangular area. It checks sheets in input order and uses the lowest available left corner. It splits the remaining rectangle into disjoint usable strips, after subtracting the reserved space. The result can be order-dependent. A failed fit does not prove no arrangement exists.

Inspect `placements` for the part, copy number, sheet ID and orientation. `utilization` is a percentage of total input sheet area based on actual outline area less nominal holes. `remnants` lists unused rectangular regions after spacing reservations, including regions on unused sheets. They remain attached to the sheet.

The planner clears all holes on a sheet before cutting outer profiles. A router clears holes with concentric passes. Each compensated outer edge leaves one bridge between open corner chains. `moves` distinguishes clearance travel, plunges, cuts, tab crossings and retracts. The stock verifier replays these moves independently per used sheet. Compare `removed` with `removed_min` and `removed_max` in each `stock` record. A sampled grid can miss a narrow kerf or tab. `feed_minutes` uses lateral cut distance only.

## Compare laser and plasma

Load the [beam sample](../examples/cam/beam-panels.json). Set `process` to `laser` or `plasma`. Supply a positive `kerf` and omit router cutter, flute, stepdown and vacuum fields. The planner compensates inner and outer profiles, pierces each chain once and preserves the tabs. Negative cut Z represents through-thickness removal, independent of head standoff. Arrange support for loose hole slugs separately. Heat, focus, power, lead ignition, holding forces, the approach to each sheet and released-piece motion are outside this model.

## Inspect a tapered wire opening

Load the [wire sample](../examples/cam/taper-wire.json). The 10 mm thick plate has a square bottom opening from 10 to 40 mm on each axis and a top opening from 11 to 39 mm. Omit `top` for a vertical wire.

- Supply 3 to 128 strictly convex vertices per face in the same winding and corresponding index order. Keep the two first edges parallel and in the same direction. Leave an exterior rim of at least half the tab width plus 0.000001 mm between every profile vertex and the stock boundary. Place `thread` inside every compensated loop, clear of the retained bridge and the skim kerfs. A real thread hole and clamp clearance require separate checks.
- `lower` and `upper` are positive distances from their respective stock faces to the guide planes. `travel` is the shared XY rectangle for both guides. `max_taper` defaults to 45°. Zero permits only vertical moves.
- Enter wire diameter and spark gap separately. The horizontal inward offset equals half the wire diameter plus gap plus the current allowance. Supply one to eight strictly decreasing nonnegative `allowances`, ending at zero. The example yields offsets of 0.355, 0.205 and 0.155 mm.
- A positive `tab` sets the width of a strip from the first edge into the slug. Each pass starts at `thread`, uses the same entry side and ends on the other side of the tab. The `unthread` marker repeats the last cut position. The next `thread` starts a separate pass. **Never join these markers by a cutting move.** Returning to the starter across the interior can sever the slug while leaving a short tongue at the edge.

The report gives zero-based pass indices, lower-guide XY and upper-guide UV, individual skim offsets, maximum taper and midplane cut length. The kernel checks for foldover over the full depth using the quadratic signed area of interpolated triangles. It bounds wall clearance through the section, inspects both guides against travel and checks the retained bridge against every ruled segment. It may reject skewed corresponding walls when the conservative offset test cannot prove clearance.

### Check that the bridge reaches the slug

In the sample, inspect the 3 mm tab centered on X = 25 mm. The approach turns toward positive X and travels down to the first edge. A strip on the other side of that lead stays connected to the body of the slug. Set the thread point to (25, 18) to see the bridge rejection. Set it to (25, 38.5) to see interference with the rough kerf.

The kernel measures distance along the first edge from its midpoint and inward perpendicular distance. At each stock face, D is the inward distance of the average of the profile vertices. Let H be half the tab width plus the wire radius, spark gap and 0.000001 mm guard. A protected route runs from (0, 0) to (0, D − H), bends to (−H, D − H) and ends at (−H, D). Two overlapping rectangles enclose the route with H clearance. All passes reserve the same strip.

Each segment of the wire path must stay to one side of each rectangle. Because the first edges are parallel, the signed distance from a separating line varies linearly along each face segment and linearly through the thickness at a fixed position along that segment. Checking all four endpoints against a common side bounds the entire ruled segment. The starter and approach must also clear every skim kerf except where the lead enters the first wall. The planner can reject narrow, skewed or off-center openings when it cannot prove these conditions.

The technology model uses horizontal wire compensation. Spark power, flushing, wire bow and wear, guide mechanics, timing of rethreading, final release and slug removal remain unverified. Keep all outputs in simulation.
