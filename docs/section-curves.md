# Section curves

In **Design → Model**, choose a plane that crosses the solid. Open **Search commands** and choose **Export section DXF**. The export leaves the design and its history unchanged.

- **Saved plane** — Select an offset, angled or constructed plane in the tree. A coordinate system uses its local XY plane. The section follows the selected frame and includes active solid operations added later in history. Edit the plane or model and repeat the command to update the drawing.
- **Section preview** — Open **Section** and choose **X**, **Y**, **Z** or **Custom**. Set **Position** between 0% and 100%, then search for **Export section DXF** while the preview remains open. The two sides of a custom section share the same cut curves. Press **Esc** to close the preview.

In the **Twin port section** gallery example, select **Mid height** and export the section. A 40 × 24 mm plate with two 6 × 4 mm through ports has 912 mm² of material in this section. All three outlines together measure 168 mm.

## Section properties

Use **Section properties** in the same search menu to inspect net area, total perimeter, centroid in both world XYZ and section UV coordinates, and centroidal second moments of area. The command works during a Section preview or with a crossing datum selected. Closing the report preserves the preview.

The **Twin port section** example has its centroid at (0, 0, 4) mm. About the center, Iuu is 46,016 mm⁴ and Ivv is 124,784 mm⁴. The product of area is zero by symmetry. The polar moment is their sum, 170,800 mm⁴. The values use signed polygons, so openings subtract from the material and disjoint regions contribute at their own locations. Curved profiles use straight chords.

## Coordinates and limits

The DXF contains one closed `LWPOLYLINE` in millimeters per contour. Material boundaries run counterclockwise on layer `OUTER`. Holes run clockwise on layer `HOLE`. Each loop starts once and closes with the DXF closed flag. A disconnected island has its own material boundary.

A selected datum gives the drawing its local origin and axes. X sections use YZ coordinates, Y sections use XZ, and Z sections use XY. For a custom normal, the origin is the closest point on the plane to the world origin. The first in-plane axis is perpendicular to world Z and the normal, with world Y as the fallback for vertical normals.

The kernel cuts the evaluated faceted boundary. Curved walls produce straight chords. Only material present on both sides of the plane contributes to a cut. A tangent plane, a plane in a gap or an exterior face alone cannot define a section. Invalid solids, ambiguous boundaries and inactive datum references produce no drawing. The command works on the active model, including multi-body parts.

## Kernel query

`engine.sectionCurves(features, { reference: 2 })` uses the second feature as a plane datum. `engine.sectionCurves(features, { axis: 2, percent: 50 })` cuts at mid-height. Use axes 0, 1, 2 for X, Y, Z. Axis 3 requires a finite, nonzero `normal` vector with `x`, `y` and `z` coordinates. Position runs from the minimum to the maximum projected extent.

The result gives `origin`, `u`, `v`, `normal`, net `area`, total `perimeter` and `loops`. The local `centroid` is in UV and `world_centroid` is in XYZ. The `moments` object includes `uu` (integral of squared V distance), `vv` (squared U distance), `uv` (signed product of U and V offsets), `polar`, `principal_min`, `principal_max` and `angle_deg` (counterclockwise from U to the minimum axis, modulo 180°, zero for isotropic sections).

Each loop has planar `points`, a `signed_area` and a `perimeter`. A point (x, y) maps to world coordinates as `origin + x*u + y*v`. `engine.sectionDxf(features, plane)` returns the drawing bytes.

The Blood entry point `cad_section_curves` takes the UTF-8 request with `features` and the plane fields, output kind 0 for JSON or 1 for DXF, and a byte buffer. A short buffer returns the required length without writing a prefix. Negative results identify replay or section errors. Codes 20, 39, 40 and 94 cover invalid position, invalid normal, no interior cut and invalid plane or contour respectively.
