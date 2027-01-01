# Curvature analysis

In **Design → Model**, select a single open guide or linked surface in the feature tree. Press **/** and choose **Curvature analysis**. The dialog starts at the middle of the parameter range. Enter a new **U parameter** and, for a sheet, **V parameter**, then choose **Measure**. **Done** closes the dialog without modifying the model.

Use values from 0 to 1, including the endpoints. These values span the underlying spline's knot domain. Equal steps may cover different physical distances. A polyline uses chord length and a helix uses the fraction of its turns. For a trimmed sheet, the original parameter range stays fixed. Choose a point on or inside the retained boundary.

## Read the result

Positions are in millimeters. Vectors use world X, Y, Z. Each finite radius is the reciprocal of the absolute curvature. An infinite radius (∞) indicates zero bending in that direction.

- **Open sketch.** Signed curvature is positive where the tangent turns left in local sketch XY. Reversing the curve reverses the sign at a corresponding point. The bend direction points toward the local center of curvature. Straight portions and inflection points have no preferred bend direction.
- **Spatial guide.** Cubics, bridges, straight connectors and helices report unsigned curvature. The kernel evaluates the analytic helix, including its pitch.
- **Linked surface.** The normal follows the cross product of the U and V derivatives. Positive curvature bends toward that normal. The two principal curvatures are ordered from largest to smallest. Each direction represents a line, so negating its vector describes the same direction. When the values coincide, all tangent directions are principal. Reversing the surface normal negates and reorders the curvatures at the same physical location.
- **Mean and Gaussian curvature.** The mean is the average of the principal values, in mm⁻¹. Their product is the Gaussian curvature, in mm⁻². A negative product indicates a saddle. A cylinder has one zero principal curvature, so the product is zero.

Try **Anticlastic panel** in the gallery. Select **Panel** and measure at U = V = 0.5. The sample is at (15, 12, 4.05) mm. The transverse curvature is +0.0375 mm⁻¹ and the longitudinal curvature is −0.0600 mm⁻¹. The corresponding radii are 26.6667 and 16.6667 mm.

## Scope and precision

The [kernel](../kernel/cad/analysis/feature_curvature.blood) uses first and second rational derivatives of the evaluated curve or sheet. It computes the surface shape operator in an orthonormal tangent basis, including when the parameter axes are skew. A fitted offset reports the curvature of the fitted surface. The result applies to one sample. It does not establish the smallest radius across a whole part.

The kernel compares adjacent limits at internal joins. Sharp corners, discontinuous bending and singular tangents produce an undefined result. Domain endpoints use the interior limit. Curvature magnitudes below 10⁻¹² mm⁻¹ are treated as zero. Suppressed guides and sheets, solid faces and closed planar profiles are outside this command's scope.

The compiled query `cad_feature_curvature` takes the JSON feature history, a zero-based row, normalized U and V, and a byte output buffer. It returns the JSON byte count, including when a larger buffer is needed. It returns 0 for an unavailable row, −1 for invalid parameters, −2 for a sample outside the retained sheet, and −3 for undefined curvature. The query never writes partial results.

## Compare two edges

Use [Surface continuity](linked-surfaces.md#check-surface-continuity) to compare two untrimmed sheets at matching edge parameters. The kernel measures the angle between opposite incident normals after putting the chosen edges in an inward-facing frame. It compares the two signed normal curvature forms in orthonormal frames aligned to the seam. A reversed edge changes the point pairing and orientation together.

The compiled query `cad_sheet_continuity` accepts the JSON history, the first zero-based row and edge, the second row and edge, a reversal flag (0 or 1) and a byte output buffer. Edges 0 to 3 are V start, V end, U start and U end. The result is the required JSON byte count, zero for unavailable inputs or −1 for undefined curvature. The report includes `samples`, `gap` in mm, `angle` in degrees and `bend` in mm⁻¹. The corresponding `gap_at`, `angle_at` and `bend_at` values locate the respective maxima along the first edge from 0 to 1.
