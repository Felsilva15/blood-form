# Cam followers

A rotating radial cam drives a roller or knife edge along a straight guide. Its profile has a base circle around the shaft, a nose circle along local +X, and two straight flanks tangent to both circles. The follower translates along its guide and carries any attached occurrences. You can tilt the mechanism as a unit or mount the shaft at an angle on its base.

## Try the roller slide

Open **Roller cam slide** in the Motion gallery. The cam is a 44 × 28 mm slot centered 8 mm along X from its shaft. Its base and nose each have a 14 mm radius, with their centers 16 mm apart. A 5 mm roller carries a slide between two rails.

1. Edit **Revolute · 2 to 1**. At zero spin the roller center is at X = 35 mm. At 60° the roller touches the flank and its center moves to X ≈ 21.939 mm. At 90° its center is at X = 19 mm.
2. Search for **Joint sweep**, select the revolute input and run 13 samples to include all three angles. In **Export CSV**, read **Travel mm** for placement 6. Placements 7 and 8 are the slide and pin. The joint study checks discrete poses and can miss collisions between samples.
3. Open **Cam follower · 6 to 2** to change the roller, guide or limits. The supplied stops bound the original 19–35 mm stroke. Widen them before trying a different profile.

## Add a follower

1. Fix a base instance. Attach the cam to that base with **Revolute** or a driven **Gear**. Set the cam origin at the shaft, local +Z along the shaft and local +X toward the nose.
2. Select the cam and search for **Cam follower**. Set the dimensions below and accept. This takes one free instance slot and initially uses the input part as a placeholder. Select the new occurrence and use **Replace component** to choose a part with its origin at the roller center or knife tip. Local +X points along the guide.
3. Drive the revolute spin or the upstream joint of a gear. Edit the follower in the mate list. To keep its current pose as a free placement, select it and search for **Dissolve cam follower**. Undo restores the constraint.

| Field | Meaning |
| --- | --- |
| Base radius, Nose radius | Physical radii of the two profile circles in mm |
| Cam lift | Distance from the shaft to the nose tip minus the base radius |
| Roller radius | Physical radius in mm. Use zero for a knife edge. |
| Guide angle | Degrees from the input's zero-spin +X toward +Y. Add 180° to approach from the opposite side. |
| Guide offset | Signed perpendicular displacement from the shaft. Positive moves a 0° guide toward +Y. |
| Axial offset | Distance along the shaft from the cam origin |
| Min travel, Max travel | Inclusive bounds on the follower coordinate measured along the guide from the point nearest the shaft |

## Geometry and limits

The center spacing is **base radius + cam lift − nose radius**. It must exceed the absolute difference of the radii so both tangent flanks exist. The radii and lift must each be at least 0.01 mm. The roller radius may be any nonnegative value within the modeling range. The absolute guide offset must be strictly less than the base radius plus the roller radius. This ensures a forward contact throughout the turn. The solver excludes near-grazing guides and near-nested circles within a relative tolerance of 10⁻⁹.

The [Blood solver](../kernel/cad/assembly/cam_follower.blood) expands both radii by the roller radius, constructs their common tangent segments, and takes the farthest positive intersection along the guide. This accounts for the changing contact normal on the flanks. Travel can differ from the specified lift when the guide is offset.

The joint dimensions define an ideal profile independently of the component solids. Update the solids separately when changing them. Arbitrary face following, roller spin, spring loads, friction and contact loss are outside this kinematic model. Suppression hides the solid and retains its coordinate frame. The display mesh and faceted exports can show small gaps at the ideal point of contact.

## Saved data

A v1 project stores the passive follower as mate 14. Its parent is an earlier grounded revolute or gear occurrence. The required values are `cam_base`, `cam_nose` and `cam_lift`. Optional `roller_radius`, `slide_angle` and `slide_offset` default to zero. The axial distance is stored in `z`. New inspector drafts allow travel from 0 to 10,000 mm. Hand-authored rows omitting `travel_min` and `travel_max` inherit the common ±100 mm defaults. Save the project to retain the constraint. STEP and STL contain the evaluated pose.
