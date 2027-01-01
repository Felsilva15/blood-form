# Surfaces from linked curves

In **Design → Model**, create [open planar sketches](open-sketch.md) or use [3D spline, Bridge curve or Intersection curve](spatial-curves.md). Select the guides in order in the browser. Press **/** and search for a command below. If the selection has the wrong number of guides, the inspector starts with the most recent available curves for the minimum count. Check the inputs in the inspector before accepting.

| Command | Guides in order | Result |
| --- | --- | --- |
| Surface extrude | One | Translate along a nonzero world direction by **Distance**, 0.01 to 10,000 mm. **Reverse** changes the sign. The direction vector sets orientation only. |
| Ruled surface | Two | Join points with the same fractional parameter by straight lines. |
| Surface sweep | Profile, rail | Translate the profile by the displacement from the start of the rail, keeping its orientation fixed. |
| Surface revolve | One, plus an earlier axis or coordinate system | Rotate the profile through at least 0.1° and less than 360°. **Reverse** changes the sign. Keep the profile away from the axis. |
| Fill surface | Bottom, top, left, right | Blend four edges into a Coons patch. Bottom and top both run from left to right. Left and right run from bottom to top. All four corners must meet. |
| Surface loft | 3 to 16 | Interpolate the ordered section curves at evenly spaced parameter values. Select all sections before invoking the command for more than three. |
| Curve mesh | Three rows, then three columns | Interpolate a [network](../kernel/cad/surfaces/curve_network.blood) of six curves. Each row must meet the columns at its start, parameter midpoint and end. The same rule applies to each column. |

## Try an arched canopy

1. Choose **3D spline** on Top. Enter the first control at (10, 0, 15), the second at (20, 0, 15) and the endpoint at (30, 0, 0) in mm.
2. Select that spline and choose **Surface extrude**. Set **Distance** to 18 mm and the X, Y and Z direction fields to 0, 1 and 0.
3. Accept the feature. Select it and choose **Export surface STEP**. The single open face spans 30 × 18 mm. Its crown reaches 11.25 mm above the XY plane.
4. Double-click the spline to change the crown. The surface follows its guide. Suppressing the guide makes the surface inactive until the guide returns.

The [gallery](../kernel/gallery/linked_surface.blood) has an example for each operation. Compare **Four-edge saddle** and **Crossed canopy ribs** to see how two interior guides affect a fill. In the latter, two asymmetric arches meet at the same 6 mm height. Both arches control the interior.

## Offset a curved sheet or reverse its normals

Select one sheet in the feature tree. Press **/** and choose **Offset surface**. Set **Offset** in mm, from 0.01 to 10,000 in magnitude. Positive values move each point along its own normal. Negative values move each point the other way. Double-click the feature to change the distance or the source. To drive the distance from **Parameters**, set `z` to a value or expression.

**Reverse normals** creates a linked sheet in the same position with the opposite orientation. To see the effect, select the new row and use a positive offset. The original row stays editable. Both operations follow later changes to the guide curves, and suppressing a source deactivates its dependents.

Open the [Inset canopy lining](../kernel/gallery/offset_sheet.blood) example. Two arches form a canopy with a 17.25 mm crown. Reversing the normals and applying a positive 1.75 mm offset places the lining at 15.5 mm at the center.

You can [trim](trim.md) an untrimmed offset or reversed sheet using a plane. If you trim **before** offsetting, the boundary travels with the sheet. To keep a cut on a fixed plane, trim **after** offsetting. A sheet already carrying a trim cannot take a second one.

### Accuracy and export

- **Reverse normals** swaps the spline axes and reorders any trim loops. The geometry and rational weights are preserved exactly.
- **Offset surface** fits a new spline to the original sheet's analytic normal displacement. The [Blood evaluator](../kernel/cad/surfaces/offset_sheet.blood) refines the fit using 7, 13 or 25 stations per cubic direction. A revolution retains its rational arc basis around the axis. The viewport traces and **Export surface STEP** both use the regenerated spline.
- The fit must agree with the target within 0.003 mm at the check points, with a normal dot product of at least 0.99995. The checks include intermediate points and knot seams. These are sampled limits. The maximum error between samples is unknown, and chained offsets may accumulate error.
- The kernel rejects detected creases, focal collapse, folds and intersections across the swept distance, and rejects a fit that fails its regularity or accuracy checks. It checks the entire supporting surface, including portions outside a trim. A smaller distance may work when a tight bend prevents the offset.

## Connect two sheets

In **Design → Model**, select two untrimmed spline sheets in the tree. Press **/** and choose a command. The inspector lists the sources in selection order. With no selection, it starts with the last two available sheets. For ordinary extrusions, **V start** is the original curve and **V end** is the translated curve. **U start** and **U end** run along the extrusion. Use **Reverse second edge** if the corresponding endpoints are at opposite ends.

| Command | What changes | Gallery example |
| --- | --- | --- |
| **Blend surface** | Add a strip between two boundaries. Set the continuity and tension separately at each edge. | Raised fairing bridge |
| **Match surface** | Reshape the moving sheet at the chosen edge to meet the fixed sheet. The opposite boundary stays in place. | Reverse camber transition |
| **Midsurface** | Interpolate the two surfaces at corresponding parameter values. Pick where V start maps on the second sheet. A fraction of 0.25 places each point one quarter of the way from the first sheet to the second. | Half-depth duct skin |
| **Extend surface edge** | Select one sheet. Continue its outermost polynomial or rational span. The ratio 0.5 adds half the original parameter range. The length in mm varies with the surface. | Extended drip edge |

**Position (G0)** shares the boundary. **Tangent (G1)** also matches tangent planes. **Curvature (G2)** also matches normal curvature. Tension scales the transverse derivative. Large values can fold the sheet. When the preview fails, check edge orientations, then try less tension.

The [join evaluator](../kernel/cad/surfaces/sheet_join.blood) aligns degrees and knots along the seam and transfers homogeneous control rows. The [midsurface evaluator](../kernel/cad/surfaces/sheet_development.blood) interpolates even when the rational weights differ. In that case each common direction must have degree at most six before forming the product. A midsurface follows the parameter correspondence you choose. It need not be equidistant from the nearest points on the two sheets. Automatic skin extraction from a closed solid remains unavailable.

### Check surface continuity

Select **Blend surface** in **Raised fairing bridge** and search for **Surface continuity**. The dialog starts at the second seam. For the first seam, set the bridge to **V start** and the apron to **V end**, then choose **Measure**. Change that end to **Tangent (G1)** in the blend feature and measure again. The gap and normal angle stay near zero, while normal curvature can change across the seam.

In **Parabolic wedge**, compare **Curved roof → Outer · 2** with **Diagonal → V end** using **Same**. The oblique joint has zero gap and a visible change in normal. Trimmed sheets list segments in wire order, with material to the left. The kernel numbers the outer segments from 4 and continues through the holes. Untrimmed sheets retain their four side choices.

The [measurement](../kernel/cad/topology/continuity.blood) samples 17 positions on every span of the combined edge knots. It checks both one-sided limits at internal knots. Each result gives the largest sampled difference and its fractional position along the first edge. Adjust direction if the endpoint pairing is wrong. Check the gap in mm and normal angle in degrees before interpreting curvature. The curvature difference is the largest absolute change over all normal sections in corresponding local frames, in inverse mm. Peaks can occur between samples.

For sheets meeting along a shared boundary, see [Surface fillet, Surface chamfer and Trim to transition](sheet-editing.md#round-a-joint). For changes to the interior with the boundary fixed, use [Fair surface or Morph surface](sheet-editing.md#reshape-an-interior).

## Geometry and storage

The preview shows five parameter lines in each direction, with 24 chords per line. The [Blood evaluator](../kernel/cad/surfaces/linked_surface.blood) keeps the spline surface for STEP and derives a tangent frame at its first corner. Project files retain the construction inputs. Each surface uses a `datum` from 27 to 33 in the table order and one-based guide indices in `profiles`. A revolution also stores the axis index in `reference`. Offset and reversal use `datum` 37 and 38 respectively, with the one-based source sheet index in `profiles`. The signed offset is `z` in mm.

Blend, match, mid and extend use `datum` 42 to 45 and one-based source sheet indices in `profiles`. The `sheet_edge` and `target_edge` values 0, 1, 2 and 3 mean V start, V end, U start and U end. The first edge defaults to V end and the second to V start. Midsurface always starts at V start on the first sheet. The `reverse` flag reverses the second edge. The `continuity` and `target_continuity` values 0 to 2 specify the continuity order. Both default to 1. See [surface parameters](parameters.md#sheet-connections) for editable ratios.

Use [Trim sheet](trim.md) to keep one side of a crossing plane. An open surface leaves solid mass unchanged. Export each sheet separately. The four corners must be distinct. The kernel checks local regularity and tests a sample grid for crossings. These checks cannot detect every possible self-intersection. A helix or closed wrapped curve cannot serve as a guide here. Use [Thicken surface](thicken-sheet.md#curved-sheets) for a solid wall along the local normals. Use **Extend surface** for [planar sheets](planar-sheet.md) and **Extend surface edge** for untrimmed spline sheets.
