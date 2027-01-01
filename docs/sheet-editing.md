# Surface fillets, chamfers and shape edits

In **Design → Model**, select the sheets in the browser and press **/** for command search. Each command adds a linked feature. Change a source to rebuild the features it drives. Use **Export surface STEP** on the row you want to send. Each export contains one open face.

## Round a joint

1. In the gallery, save the project for **Rolled inlet rim**. Open it, then double-click **Rim fillet**.
2. Its **Wall** and **Seat** have one common semicircle. **Automatic** finds the pair and the running direction. For several common edges choose the first edge, the second edge and, if needed, **Reverse second edge**. The two edges must correspond at the same fractional parameters.
3. Change **Radius**. The contact moves up the cylinder and inward across the seat. For the original 4 mm radius, the contact with the wall is at Z = 4 mm. The seat contact is at radius 16 mm.
4. Use **Trim to transition**. Select **Rim fillet** and **Wall**, then accept. Repeat for **Seat**. The gallery's **Inlet contact trim** example has both cuts. Each retained sheet has a separate editable row.
5. To recover a supporting sheet, select a trimmed row and choose **Untrim surface**. This creates a full sheet and keeps earlier features editable. Try **Restored arch** for a plane cut.

**Surface fillet** rolls a ball along two untrimmed sheets sharing a full edge. The [rolling contact solver](../kernel/cad/surfaces/sheet_corner.blood) intersects signed offsets of both surfaces using analytic normal derivatives. The two contact points and the ball center define each circular section. Flat corners and compatible circular rims use a rational tensor patch when the two sets of generators permit it. Otherwise the solver interpolates the rational sections along the seam.

## Bevel a joint

Choose **Surface chamfer**. Enter **First setback** and **Second setback** in mm. Each value is a straight-line distance from the seam along the corresponding transverse parameter curve. The solver connects the two contact curves with straight rulings. In **Conical seat bevel**, the endpoints are 6 mm up the cylinder and 2 mm inward on the seat.

The two support sheets must meet at an angle. A smooth shared tangent plane, a gap, a collapsed corner, a ball crossing a focal point or a setback reaching the far edge prevents construction. If an automatic match is ambiguous, select the edge pair manually. To reduce an excessive fillet, lower the radius.

### Fit and trim tolerances

The [fitter](../kernel/cad/surfaces/corner_fit.blood) checks contact positions and intermediate radii at sampled stations to 0.0001 mm. At those stations the absolute dot product of the unit normal and the ball radius direction must be at least 0.999999 for a fillet. The solver samples between interpolation stations and can reject a rapidly changing corner. The fit is approximate between stations.

Contact trims use straight segments in the support's parameter domain. The midpoint check for each segment allows 0.001 mm of deviation in 3D. A trim requires both rails to reach both ends of the joint. Very complex boundaries can exceed the exact STEP edge degree or control count supported by the exporter. The three faces stay separate. When joining them in another system, account for the measured fit and trimming gaps. No sample test guarantees a bound over the whole surface.

## Reshape an interior

- **Morph surface** moves one interior point. Choose **Handle U** and **Handle V** strictly between 0 and 1. Enter the displacement along the world axes in mm. Larger **Spread** distributes the movement more broadly. In **Raised diaphragm**, the center moves up 5 mm while all four edges keep their original curvature.
- **Fair surface** moves interior controls to reduce unevenness and twisting. Set **Strength** higher to smooth more. In **Smoothed arch panel**, the end arches remain 6 mm high. At strength 2 the middle crown falls to about 4.945 mm.

**Preserve at edges** applies to all four boundaries. Position locks the outer row, Tangent locks two rows and Curvature locks three. The [Blood solver](../kernel/cad/surfaces/sheet_fairing.blood) refines the original net before solving when necessary. It holds the rational weights fixed. The objective balances control movement against discrete bending and twist on the control net. It does not minimize the physical strain of a material.

Use an active, untrimmed sheet. Fairing may have no effect on a flat or already balanced net. Morph requires a nonzero motion. A large displacement close to a locked edge can fold the sheet. Try a smaller movement or a handle closer to the middle. The kernel checks local regularity and sampled crossings.

## Project fields

All references in `profiles` are one-based feature indices.

| Command | Datum | Inputs and dimensions |
| --- | --- | --- |
| Surface fillet | 46 | Two parent sheets and `radius` in mm |
| Surface chamfer | 47 | Two parent sheets and `width`, `length` in mm |
| Trim to transition | 48 | Support sheet and its fillet or chamfer |
| Untrim surface | 49 | One trimmed sheet |
| Fair surface | 50 | One untrimmed sheet and `tension` for strength |
| Morph surface | 51 | One untrimmed sheet, `offset_x` and `offset_y` for U and V, `x`, `y`, `z` for world motion in mm and `tension` for spread |

The fillet and chamfer use the same [edge codes](linked-surfaces.md#geometry-and-storage) as a blend. First edge 4 requests automatic pairing. Strength and spread range from 0.001 to 100. Fair and Morph use `continuity` values 0 to 2 for position, tangent or curvature locks. Use [Parameters](parameters.md) for the editable dimensions and ratios.

## Edit a control point

Open **Weighted canopy crown** from the gallery. Double-click **Crown pole**. The source is a 3 × 3 quadratic patch. U column 2 and V row 2 select its center control point. Move Z is 20 mm and the weight multiplier is 2. The center of the sheet rises 8 mm. Change the multiplier to 1 and the rise becomes 5 mm. The four edges stay in their original plane.

To do this on another sheet, select one untrimmed spline surface and search for **Edit surface pole**. Both indices start at 1. The moves use world axes. The weight multiplier ranges from 0.001 to 100. Increasing a weight pulls the sheet toward that control point. A corner or edge pole can move the boundary, so check [continuity](linked-surfaces.md#check-surface-continuity) before using it at a seam. If the surface folds, reduce the displacement or multiplier.

Each edit keeps its source, so you can chain changes or suppress them individually. If an upstream edit changes the number of control points, review the selected row and column. On [imported sheets](step-import.md#open-sheets) with trims, use **Untrim surface** first. For a whole-sheet translation, double-click **Imported surface** instead.
