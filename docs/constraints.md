# Polyline, arc and spline constraints

Draw a polyline sketch and close it with **Enter**, or double-click an existing polyline sketch. The editor numbers the corners in drawing order. The final edge runs from the last corner back to the first.

1. Select an **Edge** in **Constraints**. Choose **Horizontal**, **Vertical** or **Pin start**. A pin fixes the starting vertex to its original coordinates in the local sketch.
2. To drive a length, enter the distance in millimeters and click **Set length**. Repeating this action on the same edge updates its dimension.
3. To relate two edges, choose a second edge under **Compare to**, then **Parallel**, **Perpendicular** or **Equal**.
4. The list shows the constraints in the current preview. Use **×** to remove one. Accept to keep the preview as a single edit or cancel to return to the previous model.

Constraints drive the outline, linked features, assemblies, sections and exports. A failed edit leaves the last valid preview in place. Choose a different relation, remove a conflicting constraint or cancel. The green check stays disabled while a validation error is visible.

## More constraints in command search

While editing a polyline, choose **Edge** and, for two-edge constraints, **Compare to**. Open **Search commands** and type `constraint`. The following commands use those selections. For dimensions, enter a value and choose **Apply**. Repeating a command on the same selection edits the existing value.

| Command | Effect |
| --- | --- |
| Edge direction | Sets the angle of the selected edge from local +X in degrees. |
| Horizontal distance | Sets the signed change in X from start to end in mm. |
| Vertical distance | Sets the signed change in Y from start to end in mm. |
| Angle between edges | Sets the turn from the first edge to the second in degrees. Positive turns are counterclockwise. |
| Collinear edges | Aligns the edges on one infinite line. Choose separated edges such as the two shoulders of a notch. |
| Symmetry about edge | Mirrors the endpoints of the first edge across the line of the second. The edges must have four distinct vertices. |
| Point to line distance | Measures from the first edge's starting vertex to the infinite line of the second edge. Use a positive value for the left side of the oriented line, negative for the right, or zero for a point on the line. |
| Edge length ratio | Sets the length of the first edge divided by the length of the second. A ratio of 0.5 makes the first edge half as long. |

The solver can move both edges. To hold the second edge fixed, pin both of its endpoints. Every vertex is the start of an edge, including the last vertex of a closed polyline.

To create a linked copy after accepting the sketch, see [Linked sketches and patterns](sketch-tools.md).

## Coordinates and dimensions

The first editor constraint uses the current width and length to scale the saved path into local millimeters. The kernel solves that path again on each rebuild. With constraints present, the solved spans drive width and length. Removing the last constraint restores the original size controls. The sketch center, rotation and support plane are applied after solving, so a pin does not anchor the sketch in world coordinates.

The document stores a polyline sketch with `shape: 4`, `sketch: true`, a `path` array of points and a `constraints` array. **Point numbers in these arrays start at zero.** Point order is preserved for clockwise and counterclockwise sketches. Leave off the closing copy of the first vertex.

## Solver API

`engine.solveSketch(path, constraints)` returns solved points in input order. It also accepts open point sets, which are useful for construction calculations. The compiled export `cad_solve_sketch` decodes the same two arrays from a JSON object and writes exactly two doubles per point, X then Y. Failure leaves the output buffer untouched.

| Kind | Arguments | Relation |
| --- | --- | --- |
| 1 | a, b | Horizontal AB |
| 2 | a, b | Vertical AB |
| 3 | a, b, value | Positive length AB in mm |
| 4 | a, b, value | Directed angle of AB in degrees from local +X |
| 5 | a | Pin A to its input position |
| 6 | a, b | Coincident A and B |
| 7 | a, b, c, d | Parallel AB and CD, either direction |
| 8 | a, b, c, d | Perpendicular AB and CD |
| 9 | a, b, c, d | Equal lengths AB and CD |
| 10 | a, b, value | Signed X difference B − A in mm |
| 11 | a, b, value | Signed Y difference B − A in mm |
| 12 | a, b, c | A at the midpoint of BC |
| 13 | a, b, c, d, value | Signed turn from AB to CD in degrees |
| 14 | a, b, c, d | Collinear AB and CD, either direction |
| 15 | a, b, c, d | A and B reflected across the line CD |
| 16 | a, b, c, value | Signed distance from A to the line BC in mm |
| 17 | a, b, c, d, value | Ratio of length AB to length CD |

Coincidence and midpoint are available through the API. The closed-profile validator rejects repeated vertices, consecutive collinear edges and crossings even when the equations have a solution.

## Arc radius and line tangency

Select a closed polyline, then use **Search commands → Three-point arc**. Pick the chord under **Arc edge** and enter a signed height. A positive height bends left as you follow the chord. A negative height bends right. You can also double-click a saved arc to edit it.

While editing the arc, open **Search commands** again.

| Command | Effect |
| --- | --- |
| Arc radius | Set a true radius from 0.01 to 10,000 mm, or enter 0 to release it. A parameter expression such as `radius = span / 2` can drive this dimension. |
| Tangent at start | Align the arc’s entering tangent with the preceding straight edge in drawing order. |
| Tangent at end | Align the exit tangent with the next straight edge. The closing edge connects back to vertex one. |
| Remove tangent at start / end | Release one tangency while retaining the other constraints. |
| Constraint diagnostics · Degrees of freedom | Check the combined line and arc system at the current solution. |

The editor solves a linked copy. The polyline and earlier sketches keep their original dimensions. Their line relations still constrain the underlying chords, including the chord of the new arc. Pin endpoints or dimension the chord if its position or span must stay fixed. Remaining free corners can move. The **Arc height seed** keeps the bend side while radius or tangency drives the shape. Releasing all arc constraints restores the original signed height. Accept the preview and extrude the linked sketch to use its solved outline.

Try **Tangent nose plate** in the gallery. The left corner is pinned. The two vertical sides are 10 mm long and tangent to the arc. Raising the radius from 12 to 15 mm changes the width from 24 to 30 mm. The second tangent is locally redundant with the vertical and horizontal relations in this pose.

### Linked arc data

A v1 three-point arc uses `sketch_op: 5`, a one-based `reference`, a one-based chord number in `guide_edge` and a signed `arc_height`. The existing `radius` field defaults to zero. The optional `arc_tangent` mask is 0 for neither end, 1 for the start, 2 for the end and 3 for both ends. Saved configurations can override the radius. A parameter-bound radius must be positive. These fields do not change the public polyline relation kinds.

The solver adds a single angular variable for each arc with an active constraint. For chord length L and half-sweep θ, the radius equation is L = 2R sin θ. The two tangent directions are the chord direction plus and minus the signed half-sweep. They must agree in drawing direction, so touching with reversed direction fails. The kernel solves these equations and the source’s point relations together before evaluating the outline. DXF and SVG preserve the true circular arc. The solid uses the same bounded chord approximation as a height-defined arc.

The base must be an editable closed polyline. Up to 24 linked circular arcs and cubic segments on distinct chords can share the profile, within the existing 96-point outline budget. The combined system permits 192 relations. The line tangency commands require adjacent straight edges. For adjacent curves, use [curve tangency](#curve-tangency). Sweeps over 180°, degenerate chords, crossing outlines and impossible dimensions are rejected. For example, a fixed 20 mm chord cannot carry a 9 mm radius.

## Cubic spline tangency and end slopes

Select a closed polyline and choose **Bézier spline** in **Search commands**, or double-click a saved spline. Choose **Spline edge** in the inspector. While editing the linked spline, open **Search commands** again.

| Command | What it drives |
| --- | --- |
| Tangent at start | Align the entering derivative with the preceding straight side. |
| Tangent at end | Align the exiting derivative with the next straight side. |
| Spline start slope | Set the signed angle from the chord to the entering derivative. |
| Spline end slope | Set the signed angle from the chord to the exiting derivative. |

Both angles follow drawing order. Use a positive angle for a counterclockwise turn from the chord. Each slope must lie strictly between −90° and 90°. Entering 0° sets a tangent parallel to the chord. Clear the slope in the search dialog to release it. Use **Remove tangent at start** or **Remove tangent at end** to release one line. Releasing all constraints that drive a handle restores its original signed offset.

Try **Flared casting shoe**. The chord’s two corners are pinned 18 mm apart. The opposite side stays 8 mm above them. With tangencies at both ends and slopes of −45° and 45°, the straight flanks spread the top corners 34 mm apart. Increase the exit slope to 60° and the right flank moves inward. Pinning that flank at its previous position would create a conflict.

The linked copy solves the point, line, arc and spline equations together. Straight sides must meet the spline in the same direction of travel. A fixed perpendicular side cannot be tangent because each endpoint derivative has a positive component along the chord. A free corner can move to satisfy the constraint. Both handles cannot resolve to zero. The usual outline limits, intersection checks and 10,000 mm handle limit apply. Solid geometry uses the same bounded sampling as an ordinary linked spline. DXF and SVG retain the exact cubic controls.

### Linked spline data

The v1 row uses `sketch_op: 6`, the original `spline_start` and `spline_end` offsets and a one-based `guide_edge`. The optional `spline_tangent` mask uses 1 for the start, 2 for the end and 3 for both. Optional `slope_start` and `slope_end` contain angles in degrees. A saved angle can be edited in the inspector or driven by a parameter expression such as `slope_end = 45`. A slope and tangency may act on the same endpoint.

The solver adds one independent angle per constrained cubic endpoint. For chord length L and signed handle offsets a and b, the endpoint derivative vectors in the chord frame are (L, 3a) and (L, −3b). The controls are recovered from the solved angles and chord length before building or exporting a profile. Cubic endpoint equations follow their feature in start-to-end order, with each prescribed slope before its tangency.

## Curve tangency

Use **Curve tangent at start** or **Curve tangent at end** in **Search commands** while editing the later of two adjacent curves. This works for two arcs, an arc and a cubic in either order, or two cubics. The two segments must share an original corner in the same linked polyline. The final edge can join the first one.

1. Create a **Three-point arc** or a **Bézier spline** on a closed polyline and accept it.
2. Select that linked sketch and add another curve on a neighboring edge. For an arc, choose the bend side using the signed height.
3. Open **Search commands**. At the start of the new edge, the preceding side is the target. At the end, the following side is the target. A free angle adjusts first. Pin the corners if their positions must stay fixed.
4. Accept the joined outline and extrude it. To release the join later, edit its owner and search for **Remove curve tangent at start** or **Remove curve tangent at end**.

Try **Four-span cam blank**. The lower arc leaves its right endpoint with a slope of 3/4. Its neighboring arc needs a 4.5 mm outward rise on the 18 mm vertical chord to meet it smoothly. Change the lower arc height from −4 to −6 mm. The neighboring rise becomes 3 mm, and both splines update to keep all four joins tangent.

A join requires equal tangent **directions** in drawing order (G1 continuity). Reversed directions create a cusp and fail. The solver allows different derivative magnitudes and different curvatures across a join. A fixed radius, prescribed slope or pin can conflict with the required direction. Check those constraints and the arc’s bend side if the edit fails. Release an existing straight-line tangency before replacing its target with a curve.

In a v1 project, the later row stores `curve_tangent`. Omit it or use 0 for no joins, 1 for the start, 2 for the end, or 3 for both. A join must refer to an adjacent curve earlier in the same reference chain. Each endpoint accepts one target type. The straight-edge masks `arc_tangent` and `spline_tangent` retain their original meaning. Changing or removing the target can invalidate a saved join.

The solver evaluates the directions from the true arc or cubic at the shared endpoint. It includes changes in chord length when the other curve has a fixed height or handle offset. The signed direction difference wraps over a full turn. Each join adds one scalar equation to the combined system. A join can reuse the angle variable of an existing radius or slope constraint. DXF and SVG preserve the exact curve definitions. The sampled solid can show small changes in facet direction at a smooth join.

## Curvature continuity

While editing the later of two adjacent curves, choose **Match curvature at start** or **Match curvature at end** in **Search commands**. This adds tangency and makes the signed curvatures equal at the shared endpoint (G2 continuity). A reverse tangent, a bend to the wrong side or a different turning radius will fail the match. The command also works at the closing corner. The two speeds along the curves may differ.

Try **Fairing rib**. The 24 mm chord and −4 mm height give the nose arc a 20 mm radius. The cubic on its right starts with a −8 mm handle to match the tangent. Its other handle must be −3.5 mm for the same curvature of 0.05 mm⁻¹. Edit the nose arc height and both side profiles follow. DXF and SVG retain the exact curves. The preview and solid still use straight chords.

- A matching cubic solves both handles. To keep a specific end slope, set it with **Spline start slope** or **Spline end slope**. An extra slope or second curvature match may require free corners to move.
- Two arcs meet this condition only when they turn the same way on the same circle. A pinned layout with unequal radii will fail. A compatible fixed layout may show the curvature equation as redundant in **Constraint diagnostics**.
- **Remove curvature match at start** or **Remove curvature match at end** keeps tangency. Removing the curve tangent clears both conditions there. Handle offsets that remain unconstrained return to their authored values.

The optional v1 field `curve_curvature` uses the same start and end bits as `curve_tangent`. A curvature bit requires the corresponding tangent bit. Omit the field or set it to zero for ordinary tangency. At a cubic endpoint let L be the chord length and let m and n be the near and far signed handle offsets multiplied by 3/L. The one-sided signed curvature is `2(n − 2m) / (L (1 + m²)^(3/2))`. The solver differentiates both handles and the chord length, including the influence of any fixed offset as a free corner moves. It weights the curvature difference by the square of the shorter initial lever arm.

## Degrees of freedom

Open **Search commands** while editing a polyline, linked arc or linked spline and choose **Constraint diagnostics · Degrees of freedom**. The report describes the current solved preview. It does not alter the sketch or remove constraints.

`engine.analyzeSketch(path, constraints)` solves the same input as `engine.solveSketch` and returns these counts and lists.

| Field | Meaning |
| --- | --- |
| `equations` | Number of scalar equations. Pins and two-coordinate relations contribute two equations each. |
| `rank` | Number of locally independent equations. |
| `degrees` | Remaining instantaneous motions, equal to twice the point count minus rank. |
| `rigid` | Allowed translations and rotations of all points together. |
| `internal` | Degrees of freedom left after excluding those whole-sketch motions. |
| `redundant` | Zero-based indices of relations that add no independent equations in list order. |
| `partial` | Zero-based indices of relations that add some independent equations and some dependent ones. |

A triangle with all three side lengths set can still translate in two directions and rotate. Pin one corner and it can only rotate. A direction on one edge then removes the remaining motion. The editor shows relation numbers starting at one.

For linked curves, `engine.analyzeArc(features, index)` and `engine.analyzeSpline(features, index)` accept a zero-based feature index and resolve parameters first. The kernel exports `cad_analyze_arc` and `cad_analyze_spline` take numeric feature rows, the index and a report buffer. The report counts two coordinates per source vertex, one variable per driven arc and one per driven cubic endpoint, excluding display samples. Relation indices start with the source constraints and continue in feature order. For each arc, the order is radius, start line tangency and end line tangency when enabled. Curve joins appear after all arc and spline variables are assigned, in linked feature order and then start before end. Each curvature match follows its tangent equation immediately.

The calculation uses the analytic Jacobian at the solution, with pins included as coordinate equations. It normalizes each row and uses two passes of orthogonalization with a 1e-9 independence threshold. Rotational motion is evaluated relative to the first point and scaled by the largest distance from it. If that distance is below 1e-7 mm, all points share one effective location and only translations count. This is a local linear test. At a singular position, an instantaneous motion may be impossible over a finite distance, and a dependent relation can become independent after an edit.

The `cad_analyze_sketch` export takes the same JSON input as `cad_solve_sketch`. It returns the report's UTF-8 byte count or a negative solver code. A short output buffer is left untouched and the byte count indicates the space needed. Failed solves do not produce a report.

## Scope and diagnostics

The solver accepts 1–96 points and up to 192 constraints. A solid profile needs at least three corners. Coordinates are bounded by ±20,000 mm and the workbench limits each profile span to 0.01–10,000 mm. Edge lengths must be between 0.000001 and 40,000 mm. Signed offsets allow ±40,000 mm, including zero. Angular values range from −360° to 360°. Ratios range from 0.000001 to 1,000,000.

The Blood solver uses analytic derivatives and damped least squares with a Cholesky solve. It accepts a step only if the residual sum of squares decreases. Angular errors are weighted by an initial segment length with a 1 mm minimum. Success requires every weighted residual to be within 1e-10 mm. Redundant equations are allowed. Underconstrained sketches can have many solutions and the starting points influence which one is returned.

| Code | Meaning |
| --- | --- |
| 13 | Malformed payload |
| 35 | Invalid relation, point reference, dimension, argument count or buffer length |
| 36 | Degenerate segment |
| 37 | Conflicting relations or no convergence within the iteration and damping limits |

The iteration limit is 48 trials. Failure does not prove an equation system has no solution. The solver supports points, line segments, linked circular arcs and linked cubic endpoints in one profile. Equal derivative magnitude remains unavailable. [Sketch links](sketch-links.md) provide one-way constraints across independent sketches.

## Auto constrain

Select an independent closed polyline and search for **Auto constrain**. In the sketch editor you can also use **Finish with auto constraints** to review and accept the relations as you finish. Ordinary **Finish sketch** keeps its existing behavior.

Set **Detect** to horizontal and vertical, parallel and perpendicular, equal lengths or a combination. Start with the defaults of 0.25 mm maximum vertex movement and 2° angle tolerance. Equal length candidates must already agree within 3% and the movement limit. Inspect the proposed relations and maximum displacement before applying.

The solver keeps existing constraints, drops redundant suggestions and rejects changes that reverse edges or move a vertex too far. The movement range is 0–5 mm and the angle range is 0–10°. Derived sketches, arc edges and profiles driven by width or length expressions are outside this operation. See **Auto-constrained angle stop** in the gallery.
