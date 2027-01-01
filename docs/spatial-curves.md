# Spatial curves and linked sweeps

Use **/** in **Model** to find **Helix**, **3D spline** or **Bridge curve**. Each creates an editable guide without adding material. Select the guide to start a sketch on its tangent-normal plane, zoom to it or choose **Export curve DXF**. Suppressing a guide deactivates its linked sweeps.

For a line, polyline, circular arc or cubic built on a sketch plane, see [Open planar sketches](open-sketch.md).

## Make a guide

- **Helix** starts at local positive X, half a diameter from the selected origin. One positive turn goes from X toward Y and advances by the signed **Pitch** along local Z. **Reverse** switches the winding while retaining that rise. Choose 0.01–2 turns. Positive and negative pitches must have magnitude at least 0.01 mm.
- **3D spline** starts at the selected origin. Set the local XYZ coordinates of two controls and the endpoint to define one cubic Bézier span. Its start tangent points toward the first control and its end tangent points away from the second.
- **Bridge curve** links two earlier points, planes, axes or coordinate systems. Its endpoints follow their origins. The handle lengths control how far the cubic follows each local Z direction. **Reverse** flips both tangents. Flip the normal of a source plane to reverse just one end.

For the helix or spline you can start on Top, Front, Right or a construction frame. Choose the support in **Curve start**. A plane or a coordinate system can place the guide anywhere in the document.

## Point and plane along a path

Select an [open sketch](open-sketch.md), **Helix**, **3D spline**, **Bridge curve** or **Intersection curve**. Search for **Point along path** or **Plane along path**. **Fraction** runs from 0 at the start to 1 at the end. Enter 0.5 for half the length. The plane normal follows the tangent. Use **Flip normal** to reverse it. Sketch on the plane, reference the point in another construction feature or select the plane to trim a solid. A suppressed guide deactivates its linked references.

The [path calculation](../kernel/cad/construction/path_datum.blood) uses the helix radius, pitch and winding directly. For cubic guides it integrates speed and solves for the curve parameter at the requested length. A sharp reversal that cannot provide a stable frame is rejected. Intersection curves use their line segment. Closed wrapped profiles are unsupported.

Try **Helical inspection shoe** in the gallery. Change the named `station` in **Parameters** for the point feature. Its `edge_fraction` and the plane's linked fraction move together. A station of 0.25 on a 1.5-turn helix with 20 mm pitch is 7.5 mm above the start.

## Use a curve as a sweep path

Select a closed sketch and choose **Sweep on curve** in command search. Pick the **Guide curve**. Blood aligns the curve start with the sketch center and retains the direction of each leg in world space. The starting offset moves the section along its normal. To follow a guide in place, sketch at its start using zero center offsets. Double-click the guide in the browser to change the path. Edit the sketch to change the section.

The solid uses a [mitered path sweep](rails.md#path-sweep--form-4). A helix uses 32 chords per turn, rounding the total count up. A cubic uses 48 uniformly spaced parameter intervals. Solids and STEP follow those chords. A closed-loop guide, vanishing cubic tangent, leg shorter than 0.01 mm, folded miter or detected self-contact is rejected. For a tight bend reduce the section size.

**Export curve DXF** writes a 3D polyline for the helix and a cubic spline with the four original controls for a spline or bridge. Units are millimeters. Use the project file to retain the full construction history.

## Gallery and project fields

Try **Square wire spring**, **Spline handle** and **Tangent bridge**. The [Blood cases](../kernel/gallery/spatial_curve.blood) compare the solid volume against section area times the sum of chord lengths.

In project files, `datum: 22` uses `width` for diameter, `pitch` and `turns`. A `datum: 23` spline stores three local XYZ rows in `rail`. A `datum: 24` bridge uses `reference` and `reference_b` for its two ends, with handle lengths in `width` and `length`. A linked sweep uses `form: 4`, `profile` and a one-based guide in `reference_c`. Its own `rail` stays empty. The [kernel](../kernel/cad/curves/spatial_curve.blood) regenerates it at replay time.

## Intersection curve

Create two [planar sheets](planar-sheet.md) that cross. Press **/** and choose **Intersection curve**. The inspector starts with the two most recent unsuppressed sheets. Change **First** and **Second** to select the boundaries. **Reverse** exchanges the start and end. The resulting segment works as a sweep path or a guide for a [linked surface](linked-surfaces.md). See **Sheet intersection strut** in the gallery.

The [kernel](../kernel/cad/sketch/curve_tools.blood) clips the common line to both boundaries. Use straight-edged polygons, circles or ellipses with one shared segment at least 0.01 mm long. Rounded polygon corners, a line lying on a polygon edge, parallel or coincident planes, tangency alone and disconnected segments are unsupported. A saved intersection uses `datum: 25` with the two sheet indices in `reference` and `reference_b`.

## Wrap curve

On a straight cylinder or tube, select a single unpatterned closed sketch and choose **Wrap curve**. Local X measures arc length around the outer wall. Local Y runs parallel to the axis from mid-height. Set **Seam angle** from −360° to 360° and **Axial offset** in millimeters. **Reverse** changes the winding. The wrap follows the latest supported cylindrical solid. It leaves the wall intact.

Keep the whole sketch inside the axial range and narrower than one circumference. The stock must have one straight cylindrical band without steps or edge relief. **Export curve DXF** writes a sampled, closed 3D polyline with at most 2,048 vertices. Try **Wrapped inspection band** in the gallery. In project files, `datum: 26` links the sketch and stock in `reference` and `reference_b`, with `angle` and `offset_y` for the seam and axial offset.
