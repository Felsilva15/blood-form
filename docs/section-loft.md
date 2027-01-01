# Loft through sketches

To connect profiles of different shapes, create two to sixteen closed sketches on parallel planes. Select the sketches in order in the tree. Press **/** and choose **Loft through sketches**. The inspector lists each section. With fewer than two selections the command uses all available single sketches in history order.

The sections can ascend or descend. Keep at least 0.01 mm between consecutive planes. Use the section selectors to correct the order. On an existing solid, choose **Join**, **Cut** or **Intersect**. Edit a sketch or its supporting plane later to regenerate the loft. Suppressing any source deactivates the operation until the source returns.

## Example

Open **Offset intake duct** in the Sweeps gallery. The outside connects a 48 × 28 mm rectangle, an offset square and two circles. The second loft cuts a passage through all four sections. Edit `inset` in **Parameters** to resize the openings. This dimension controls the inset at each station. Wall thickness measured perpendicular to an inclined side will differ.

## How sections meet

For convex profiles the [kernel](../kernel/cad/solid/section_loft.blood) builds the convex hull between each adjacent pair of sections. At half height, a supporting line in any direction lies halfway between the two section supports. For example, aligned rectangles interpolate their width and length independently. An edge on one profile can connect to a single corner on the other profile. Parallel edges share a flat wall. Intermediate caps help evaluate Booleans and are absent from the finished boundary.

For a concave outline, pair it with another concave outline that has the same number of sides and the same sequence of oriented edge directions. Try **Stepped corner adapter**. The [ruled walls](../kernel/cad/solid/matched_loft.blood) keep the inside corner open as both legs change width. A different starting point or a reversed drawing order is fine. Each pair of nonadjacent edges needs a separating direction at both stations to rule out intermediate contact. A twisted or unmatched transition fails. Use up to 96 vertices per concave outline.

Use unpatterned sketches. Rotating one sketch changes its outline. It does not force a particular corner to follow a helix. For explicit twist angles along one scaled section, use [Multi-section loft](rails.md#multi-section-loft--form-5). For a smooth open sheet through guide curves, use [Surface loft](linked-surfaces.md). Circular and other curved profiles use chords. Solid measurements, STEP and STL all use the same faceted boundary.

A saved loft uses `shell_kind: 26` and an ordered `profiles` array of one-based sketch references. The top and bottom supports are separate faces. [Compiled tests](../tests/section-loft.test.ts) and [offline editor tests](../tests/section-loft.spec.ts) cover dimensions, placement, editing, Boolean operations and failures.
