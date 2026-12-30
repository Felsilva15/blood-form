# Slider-crank linkages

A rotating crank and connecting rod drive a carriage along a straight guide. The solver finds the carriage position and the direction of the rod at each input angle. The guide can be offset from the crank pivot, rotated within the crank plane, or mounted on a tilted base.

## Try the offset slider crank

Open **Offset slider crank** from the Motion gallery. The 12 mm crank drives a 41 mm rod between two rails. The guide runs parallel to X and lies 9 mm above the fixed pivot in the crank plane.

1. At zero spin, the crank tip lies at (12, 0). The rod spans 40 mm along the guide and 9 mm across it. The crosshead pin lies at (52, 9).
2. Open **Revolute · 2 to 1** and set **Spin** to 180°. The pin moves to (28, 9). With an offset guide these two angles need not give the extrema of travel.
3. Search for **Joint sweep**, sample the input spin and export the CSV. The **Travel mm** field on each carriage placement gives the signed coordinate along the guide. The connecting rod's **Spin deg** field gives its heading relative to the zero-spin plane's X axis.
4. To inspect the other solution, first expand the carriage travel range to include negative positions. At zero spin the backward solution places the crosshead at (−28, 9), outside the physical rails supplied in this example.

## Add a linkage

1. Fix a base occurrence. Mate a later crank to it using **Revolute**. A **Gear** on the same fixed base can also supply the input. Position the crank origin at its bearing with local +X toward the moving pin and +Z along the hinge axis.
2. Select the crank and search for **Slider-crank linkage**. This adds a connecting rod and a carriage in one edit, using two available instance slots. Both begin as copies of the input source. After accepting, use **Replace component** to assign the intended solid to each member.
3. Set **Crank radius** and **Rod length** to the pin-center distances. Set **Guide angle** in degrees from the crank's zero-spin +X axis, measured toward +Y. **Guide offset** is the signed perpendicular distance from the fixed pivot to the guide. Positive values shift the line to its left when looking from +Z along the oriented plane. For a 0° guide this is +Y.
4. Choose **Forward** for the pin ahead of the crank tip's projection along the guide, or **Backward** for the pin behind it. The carriage's +X always follows the guide. Place its part origin at the wrist pin. Place the rod's origin at the crank pin with +X toward the wrist pin.
5. Edit **Carriage** to set inclusive travel stops. Travel zero is the foot of the perpendicular from the fixed pivot to the guide. **Rod offset** and **Carriage offset** are independent axial distances from the input plane. Search for **Dissolve slider-crank linkage** on either passive member to keep both solved poses as free placements. Undo restores the pair together.

The solver places parts rigidly. Pin spacing and rail geometry must be updated separately when changing the joint dimensions. The guide line is a constraint and can be used without rail solids. Suppressing a solid retains its frame. To drive the loop during a sweep, choose the revolute input or the independent joint upstream of a gear. A sweep checks discrete poses and can miss collisions or invalid intervals between samples.

## Validity and files

The distance from the crank tip to the guide must be less than the rod length. The solver rejects tangencies within 10⁻⁹ of the rod length, unreachable poses, a folded pin coincident with the fixed pivot, pin spacing below 0.01 mm and positions outside the configured travel limits. A normal in-line crank at full extension is valid. A failed solve leaves the last accepted placement intact.

The v1 project stores adjacent passive rows. Mate 12 references the earlier grounded input and stores `crank_radius`, `coupler_length`, `branch` (1 forward, 2 backward), and optional `slide_angle` and `slide_offset` (both default to zero). Mate 13 references the rod and stores `travel_min` and `travel_max`. New editor drafts start with the full ±10,000 mm range. Omitting these fields in a hand-authored project uses the standard mate defaults of ±100 mm. Each row stores its axial offset in `z`. Save the project to preserve the linkage. STEP and STL carry the solved pose.
