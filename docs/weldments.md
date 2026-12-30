# Structural members and cut lists

In Model, search for **Structural member** for an open run or **Closed structural member** for a complete frame. Each feature uses one section of straight stock throughout the run.

## Open runs

- Select an **Open line** or **Open polyline** in the tree. The member follows the sketch in world space, including its supporting plane. To switch guides, edit **Member path**.
- Select two to 64 construction points in order for a spatial path. The station selectors let you change which points drive the run.
- Clear the selection to enter absolute XYZ stations directly. Edit the starter elbow, add stations or remove the last one for a single length.

## Closed frames

Select a sharp rectangle, regular polygon or closed polyline in the tree, then search for **Closed structural member**. **Structural member** also recognizes a selected closed sketch. Edit **Member path** to switch sketches. Sketch dimensions, constraints, offsets and supporting planes drive both the solid and the cut list.

For a spatial loop, select three to 64 construction points in order. With no selection, start from a four-station frame and enter XYZ values directly. Enter each corner once. The last piece runs from the last station to the first, with miters at both ends. **Add station** splits that closing leg at its midpoint. A straight splice has two square ends.

At zero roll, the section width lies across the path and its height is normal to the plane of a planar loop. Local +U points inward. Reversing the winding reverses the height direction. For a spatial loop, the starting corner establishes the initial section plane axes. The kernel transports those axes around the run and checks that the section matches at the first miter. If a loop would require twisting straight stock, move the points to a compatible path or model it as separate open runs. The check requires matching axes even on symmetric sections.

The **Wraparound pump cradle** example uses six points and a 15° section roll. In **Parameters**, edit `span`, `reach` or `rise` to resize both matching legs of the frame. At the initial dimensions, the six center lengths total 370 mm. The 12 × 8 × 1 mm tube has a sealed inner cavity and 13,320 mm³ of material. Each STEP piece has open tube ends. The welded STEP contains one solid with an enclosed void until a cut vents it.

## Sections

Choose **Rectangular tube**, **Channel**, **Angle**, **I beam**, **T bar** or **Solid bar**. Width and height are the outer envelope. The wall dimension applies to all webs and flanges, except on a solid bar. Each profile uses sharp corners. The path runs through the envelope center, which can differ from the material centroid. **Roll** rotates the initial section around the first leg in degrees. A channel opens toward local +U, an angle has its outside corner at −U, −V, and a T bar has its flange at +V.

In **Parameters**, use `width`, `length` (section height), `thickness` (wall) and `angle` (roll). The section type and dimensions can also vary in part configurations. Moving a linked point or editing the polyline updates the miters. Suppressing an input makes the member inactive until the input is restored. Remove dependent members before deleting their source geometry.

## Stock and fabrication

Select a finished member and search for **Weldment cut list**. The report gives section area, total center length, total stock and mass in the current material. Each leg has an **Export piece STEP** action for its individually closed saw blank, located in model coordinates. The regular STEP export gives the joined model with later operations included. Use **Export cut list CSV** for the selected run's numeric cut schedule.

For example, the equipment guard has a 12 × 8 × 1 mm tube section. Its area is 36 mm². Three perpendicular centerline lengths of 60, 80 and 50 mm produce 6,840 mm³ of cut material. The stock lengths are 66, 90 and 54 mm because the two cuts on the middle leg project along different section axes.

- Lengths are in mm. Stock is the distance between the extreme saw tips along a leg. The list assumes one independent blank per piece, before subsequent booleans, machining or body transforms. It excludes kerf, weld metal, end allowance and stock nesting.
- A square cut reads 0°. The CSV includes the signed U and V slopes of each end plane for compound cuts. Take the unit direction from start to end as the local longitudinal axis, use the exported U vector and take V as direction crossed with U. Relative to that end's center, the axial displacement is `slopeU × u + slopeV × v`. This describes the plane independently of the saw setup.
- Section axes are transported along the path without additional twist. Interior saw planes bisect the adjacent directions. The welded skin has no internal caps. Piece volumes include the actual miter wedges, which matter on asymmetric profiles.

## End copes

Open **Coped column tie**, edit **Tie** and choose **Cope end to**. The tie must be a straight run ending inside an earlier straight structural member. The end follows the support's section, including I-beam flanges and web. For a hollow support the outside envelope stops the tie at the tube wall. The start must remain intact. The kernel rejects parallel axes, grazing contacts, partial captures and chained copes.

Change the column wall from 2 to 3 mm. The nominal path stays at 30 mm. **Weldment cut list** reports 28.5 mm of stock and the individual STEP blank occupies 1,602 mm³. The CSV identifies the support by feature number. Its end slopes describe the original saw plane. Use the piece STEP for the finished end profile.

## Limits

Open runs support up to 63 legs. Closed frames support three to 64 legs. Curved or patterned sketches, branches, automatic coping and weld bead geometry are outside this operation. Closed-loop points within 0.00000001 mm of their common plane are projected onto it to remove solver round-off. A leg must be at least 0.01 mm long and retain positive length at every vertex after both miters. Reversals, overlapping miters and contact between nonadjacent legs are rejected. Separation checks are conservative for close, concave profiles. The cut list covers the selected run only. A later union with another body does not change the original saw blanks.
