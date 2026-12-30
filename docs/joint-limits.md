# Find joint limits

Use **Find joint limits** to narrow one joint coordinate around its current position. The search uses the assembled solids and resolves the complete mate chain at each pose. It stays inside the limits you already set.

## Try the swing arm

1. Open **Swing arm stops** from the Motion gallery. In **Assemble**, open command search and choose **Find joint limits**.
2. Select the arm's revolute spin and keep **24 samples per side**. Click **Find limits**. The assembly stays still.
3. The roller on instance 3 reaches post 4 near −70.812° and post 5 near 107.682°. The proposed stops are rounded toward the starting pose. Both original endpoints at ±170° are clear, so checking just the endpoints would miss both posts.
4. Choose **Apply limits** to update the two spin limits in one undoable edit. Choose **Done** to leave the assembly unchanged. Changing the driver or sample count clears the previous result.
5. Run [Joint sweep](motion-mates.md) over the shortened stroke to inspect more poses or download a CSV. The CSV includes the linked members.

For an independent check, the roller center orbits 30 mm from the pivot. Both posts are on the same orbit. The center spacing at first contact is 10 mm, the sum of the roller and post radii. The angular offset from a post is therefore `2 × asin(10 / 60)`, about 19.188°. Subtract it from the upper post angle of 126.870° and add it to the lower post angle of −90°.

## Reading the result

- **Interference between instances** identifies a pair with positive overlap on the blocked side. A face or edge touch alone is allowed. If several pairs overlap, one witness pair is shown.
- **Linked limit or unsolvable pose** means the mate solver encountered a dependent travel limit or a linkage that cannot reach the trial pose. This result does not imply that the solids touch.
- **Existing stop reached** means no obstruction was detected at the checked poses on that side. The existing stop stays unchanged.
- **No travel left** means the two proposed stops do not define a positive range. No limits are applied.

Only independent coordinates can drive the search. Revolute and screw mates offer spin. Slider mates offer travel. Cylindrical and pin-slot mates offer spin and travel. Planar mates add cross travel. A coordinate driven by a [motion link](motion-link.md) follows the selected driver. Other independent coordinates keep their current values. To move outside the existing range, edit the original stops first.

The current pose must be valid and free of positive interference. The test includes all active pairs, including stationary members. Suppressed occurrences retain their coordinate frames but contribute no solid. The children of a nested assembly move as one rigid group. Overlap between groups is measured on the component geometry and reported by outer instance number. Internal contacts within a single rigid group are excluded.

## Sampling and precision

Each side gets 2 to 101 equally spaced trial positions between the starting pose and that stop, including the stop. For supported translations the solver adds interior positions from the swept overlap intervals described below. The search stops at the first blocked position. It bisects the interval between that position and the preceding clear sample until the two witnesses are within 0.000001 mm or degrees. If a nearly tangent intersection is too thin to measure, the solver tries off-center probes. It accepts a remaining bracket no wider than 0.00001 mm or degrees only with both a verified clear pose and a verified blocked pose.

The proposed stop is rounded inward to four decimal places, retaining the starting coordinate if rounding would exclude it. The solver samples the shortened interval again, narrows it once more if needed, then checks both proposed endpoints and the original pose with the edited limits. Inconsistent or unmeasurable results leave the project unchanged. Each search is limited to 8,192 potential pair checks across its probes, including verification. Suppress unnecessary members or use fewer samples if you exceed this budget.

## Check between samples

Open **Narrow travel stop** in the Motion gallery. Choose **Pin-slot travel** in **Find joint limits** and use four samples per side. The 3 mm slide and 1 mm stop are initially 17.25 mm apart at their centers. Overlap occurs between 15.25 and 19.25 mm, before the first positive trial at 25 mm. The upper limit should be approximately 15.25 mm. Before applying it, try **Joint sweep** on the same coordinate with 11 samples. The added check at 17.25 mm reports 96 mm³ of overlap.

An independent travel or cross-travel coordinate moves a rigid group, including nested components. The solver examines pairs with one moving and one stationary part.

- For convex faceted solids it intersects the overlap intervals along the face normals and the cross products of edge directions. The boundary must have at most 128 faces, 128 distinct vertices and 32 directions each for face normals and edges.
- For sphere pairs and parallel cylinders or rings with one constant-radius section per part, it solves the radial and axial overlap conditions. A bore can split one crossing into two intervals.
- Each extra position is checked against the assembled solids. Contact alone produces no interference. Intervals narrower than the geometric tolerance of 10⁻⁸ mm may be missed.

Rotations, mirror assemblies, drives that transmit the selected coordinate to another joint and unsupported part pairs retain sampled checks. These can miss obstacles or singularities between samples. Increase the sample count or narrow the starting range for smaller details. Bisection precision describes a detected transition only. Curved surfaces may use faceted approximations. The proposed stops do not include manufacturing clearance.
