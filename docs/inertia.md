# Principal moments of inertia

Choose **Principal moments of inertia** in command search after accepting your edit. The command measures the finished part in Model or the active members in Assemble. It leaves the model and camera unchanged.

Try **Balance beam with sliding weights** in the Inspection gallery. The aluminum arm holds two brass shoes. The mass is 59.68 g. Change the second shoe's X offset from 24 to 36 mm so the two shoes sit at equal distances from the pivot. Measure again. The center returns to the beam's centerline and the largest principal moment increases.

## Reading the report

- **Mass** is in grams. **Center** gives the world X, Y and Z coordinates of the center of mass in mm.
- **Moment 1–3** are in g·mm², in increasing order. Each value gives the mass moment about its principal axis through the center of mass.
- **Direction** is an axis in world coordinates. Opposite vectors describe the same axis. If two moments agree within one billionth of the tensor trace, their individual directions are marked **Not unique**.
- **Gyration radius** in mm is the square root of the moment divided by mass.
- **XX, YY, ZZ, XY, XZ, YZ** are components of the centered inertia tensor in g·mm², relative to the world axes. The off-diagonal entries include the negative sign on the products of inertia.

## Calculation and precision

The [Blood evaluator](../kernel/cad/analysis/inertia.blood) uses signed volume integrals from the closed faceted boundary, including cavities. It rotates each member's tensor into the world axes and applies the parallel-axis theorem about the combined center. After finding the principal axes, the evaluator projects them back into each member’s frame to compute the moments. This avoids subtracting large, nearly equal world terms when an assembly contains a long tilted member. Each unsuppressed placement contributes its own mass at its solved pose. Nested assemblies retain their member densities. Overlapping material counts once per placement.

The report uses the faceted boundary for every term, so its mass and center for curved stock can differ from the analytic values in Mass properties. The display rounds to four decimals.

For a long, thin body, the evaluator first estimates its principal directions and integrates again in that frame. This preserves the smallest moment when a rotation is part of the feature history. In the tested orientations of a 10,000 × 0.01 × 0.01 mm bar, the largest relative error in the axial moment fell from 0.025% to 3.1 × 10⁻¹¹. Large offsets relative to the section size can still lose precision in the vertex coordinates. These results apply to the test cases and do not give a general error bound.

See the [compiled tests](../tests/inertia.test.ts) and [offline browser checks](../tests/inertia.spec.ts).
