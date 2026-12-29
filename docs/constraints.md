# Polyline constraints

Draw a polyline sketch and close it with **Enter**, or double-click an existing polyline sketch. The editor numbers the corners in drawing order. The final edge runs from the last corner back to the first.

1. Select an **Edge** in **Constraints**. Choose **Horizontal**, **Vertical** or **Pin start**. A pin fixes the starting vertex to its original coordinates in the local sketch.
2. To drive a length, enter the distance in millimeters and click **Set length**. Repeating this action on the same edge updates its dimension.
3. To relate two edges, choose a second edge under **Compare to**, then **Parallel**, **Perpendicular** or **Equal**.
4. The list shows the constraints in the current preview. Use **×** to remove one. Accept to keep the preview as a single edit or cancel to return to the previous model.

Constraints drive the outline, linked features, assemblies, sections and exports. A failed edit leaves the last valid preview in place. Choose a different relation, remove a conflicting constraint or cancel. The green check stays disabled while a validation error is visible.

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

Kinds 4, 6 and 10–12 can be supplied through the API. The closed-profile validator rejects repeated, collinear and crossing vertices even when the equations have a solution.

## Scope and diagnostics

The solver accepts 1–96 points and up to 192 constraints. A solid profile needs at least three corners. Coordinates are bounded by ±20,000 mm and the workbench limits each profile span to 0.01–10,000 mm. Distance constraints must be at least 0.000001 mm. Angular values range from −360° to 360°.

The Blood solver uses analytic derivatives and damped least squares with a Cholesky solve. It accepts a step only if the residual sum of squares decreases. Angular errors are weighted by an initial segment length with a 1 mm minimum. Success requires every weighted residual to be within 1e-10 mm. Redundant equations are allowed. Underconstrained sketches can have many solutions and the starting points influence which one is returned.

| Code | Meaning |
| --- | --- |
| 13 | Malformed payload |
| 35 | Invalid relation, point reference, dimension, argument count or buffer length |
| 36 | Degenerate segment |
| 37 | Conflicting relations or no convergence within the iteration and damping limits |

The iteration limit is 48 trials. Failure does not prove an equation system has no solution. The solver does not count remaining degrees of freedom or solve constraints on arcs, splines or separate sketches.
