# Open planar sketches

In **Design → Model**, press **/** and search for a command below. To enter coordinates, start with no points selected. Choose **Sketch plane** in the inspector, then set local X and Y in mm. The curve follows the plane when you edit it. **Reverse** exchanges the start and end. Double-click a row in the feature tree to edit it later.

| Command | Input | DXF entity |
| --- | --- | --- |
| Open line | Start and end | LINE |
| Open polyline | 2 to 64 ordered vertices | Open 3D POLYLINE, or LINE with two points |
| Open arc | Start, a point on the arc, and end | ARC with the sketch's orientation in space |
| Open spline | Start, two control points, and end | One cubic Bézier span as SPLINE |

**Add point** continues a line or polyline in its last direction. Change the new endpoint to bend the path. Remove a vertex with the button beside it. At least two vertices must remain.

## Link construction points

Select the required points in order in the feature tree before starting the command. Use the multi-select modifier to keep earlier picks. The inspector then shows point selectors. All the points must lie on the chosen plane. If they do not, choose the correct plane or change a point. The linked version keeps the number of selected points fixed. Editing a source point changes the guide, and suppressing one deactivates the guide and its dependents.

For the [Half-ring pull](../kernel/gallery/open_sketch.blood), create construction points at (−26, 0, 0), (0, 0, 26) and (26, 0, 0). Select them in that order and choose **Open arc** on **Front**. The result is a 26 mm radius semicircle. Move the middle point to change its curvature. The through point also selects the longer arc when applicable.

## Offset an open guide

Select an open sketch or an earlier offset, press **/** and choose **Offset curve**. Enter **Distance** in mm. Viewed from the positive normal of the sketch plane, a positive distance shifts the path to the left as you travel from start to end. A negative distance or **Flip side** switches sides. Neither reverses the new path. Changing **Guide curve** relinks the offset to another earlier open sketch on its own plane.

The offset follows source edits and can drive a path datum, a pattern, a sweep or a linked sheet. Suppressing the source deactivates the offset and its dependents. In the [Inset return rail](../kernel/gallery/offset_curve.blood), changing the distance from 4 to 5 mm shortens the centerline from 94 to 90 mm.

- Lines and polylines retain straight segments. The ends shift perpendicular to the first and last segments. Adjacent shifted lines meet at a miter. A collapsed leg, an intersection with the source or a miter longer than 10,000 mm prevents the edit.
- A circular arc retains its center and sweep, including sweeps greater than 180°. DXF and linked surfaces retain the exact arc. The new radius must be 0.01–10,000 mm.
- A cubic offset uses an adaptive polyline with at most 64 vertices. The kernel bounds deviation on each span to 0.05 mm or half the offset distance, whichever is smaller. If it cannot meet the bound or prove that each span runs forward without a cusp, the edit fails. DXF and all downstream features use this fitted polyline. A further offset uses its straight segments.

The [offset feature](../kernel/cad/sketch/offset_curve.blood) stores `datum` 52, a one-based source `reference`, signed distance `z` and the `reverse` side switch. Use `z` in **Parameters** to drive the distance. Its magnitude must be 0.01–10,000 mm. An offset must remain open, avoid self-intersections and retain segments at least 0.01 mm long.

## Use the result

- **Export curve DXF** writes one open curve in world coordinates, in mm. The [arc writer](../kernel/cad/sketch/open_arc.blood) uses DXF object coordinates and an extrusion direction to preserve an inclined plane. Use [File → Open project](dxf-import.md#open-guides) to recover that guide as an editable sketch. A two-point guide exports as a line, and the recovered arc uses a through point halfway along the arc. Save the project to retain original construction links.
- **Point along path** and **Plane along path** use length fractions. At a polyline corner, the plane follows the outgoing segment. A spline uses numerical arc-length inversion.
- For a [sweep](spatial-curves.md#use-a-curve-as-a-sweep-path), select the guide and start a closed sketch on its starting frame. Finish the sketch, select it, choose **Sweep on curve** and pick the guide. The half-ring example uses a centered 4 × 6 mm section. The preview and solid use 32 chords for a semicircle, up to 64 for a longer arc, and 48 for a cubic. The solid STEP and STL retain these facets.
- Use a guide with [Surface extrude](linked-surfaces.md) or another compatible linked surface command. The kernel supplies a degree-one chain with chord-length knots, a rational circular arc, or the cubic controls directly. Sharp corners can prevent an offset. A surface requiring rational weights in both directions cannot be offset with the current fitter.

## Limits and project fields

Open sketches serve as guides. Extrusion of a solid requires a separate closed profile. Keep every local coordinate within ±10,000 mm. Preview and sweep segments must each be at least 0.01 mm long. Arcs require three noncollinear points, distinct endpoints and radius 0.01–10,000 mm. Chains cannot cross, touch nonadjacent edges, double back or close. A cubic cannot loop or have a stationary tangent.

The [Blood evaluator](../kernel/cad/sketch/open_sketch.blood) uses `datum` 39 for a line or polyline, 40 for an arc and 41 for a cubic. `support` chooses a principal plane, or `reference` links an earlier plane or coordinate system. A row stores either local points in `rail` with zero Z, or one-based point indices in `profiles`. The saved point order stays unchanged when `reverse` is enabled.

## Tangent guides

Select a guide before opening search with **/**. Optionally select a construction point on the same plane. Both commands keep a link to their source.

- **Tangent arc** continues an open planar guide from its end. Choose **From start** to continue outward from its other end. Under **Local distances**, measure from that endpoint along the outgoing tangent and to its left. A negative **Along tangent** gives the longer arc. A point on the tangent cannot define a finite arc. Try **Tangent elbow**.
- **Tangent line** connects an exterior point to a circle sketch, circular arc or supported circular offset. **Other tangent** selects the second solution. The contact has to land on the retained arc. Local distances start at the arc start or the circle's positive X point. Try **Twin tangent stays**.

The project stores datum 58 for the arc and 59 for the line. An earlier point uses `reference_b`. A local target uses the two coordinates in `rail[0]`. Arc geometry stays circular for DXF and surface evaluation. Solid sweeps sample the guide into chords.
