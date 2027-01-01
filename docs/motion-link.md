# Motion links

A motion link makes one coordinate of a moving mate follow a coordinate on an earlier mate. A signed ratio converts the change in the input into a change in the output. Each joint keeps its own mounting frame, so moving an entire assembly does not add motion to a linked axis.

## Try the synchronized clamp

Open **Synchronized clamp** in the Motion gallery. Edit **Revolute · 4 to 1** and change **Spin** from −90° to 90°. Each degree moves the left jaw 0.1 mm to the right. The right jaw follows the left jaw's travel with a ratio of −1. The jaw faces move from 48 mm apart to 12 mm apart.

Search for **Joint sweep**, choose the pointer's spin and export the CSV. For each sample, the **Travel mm** entries for placements 5 and 6 should have opposite signs and equal magnitudes. The placement CSV from **Export instance placements CSV** includes the current world coordinates and the driver instance number.

## Link two mates

1. Give both occurrences moving mates. Select the later occurrence in Assemble and search for **Motion link**. The earlier occurrence supplies the input. They may have different parents.
2. Select an **Input** by instance number and coordinate. Choose the **Output** coordinate on the selected occurrence. Selecting a different input or output captures the current solved position so the mechanism stays in place.
3. Set **Link ratio** in output units per input unit. Use a negative ratio to reverse motion. For example, use 0.05 mm/° for 18 mm per full turn. Set **Input zero** and the output's **at zero** value to adjust the starting position. The solved output equals its value at zero plus the ratio times the difference between the input and its zero.
4. Click **Accept**. Open the ordinary mate entry to edit the link. To stop following the driver, select the driven occurrence and search for **Remove motion link**. This keeps the underlying joint and its current solved coordinates.

## Supported coordinates

| Mate | Coordinates |
| --- | --- |
| Revolute and screw | Spin in degrees |
| Slider | Travel in mm |
| Cylindrical and pin-slot | Spin or travel |
| Planar | Spin, X travel or Y cross travel |
| Gear | Spin as an input |
| Rack, slider-crank carriage and cam follower | Travel as an input |

Links use signed local coordinates, including multiple turns. A screw's input is its spin. The screw lead controls the associated axial displacement. A link can drive one coordinate per occurrence. Unlinked coordinates retain their own values and may still drive a [joint sweep](motion-mates.md). A driven coordinate cannot independently drive a sweep. To sweep a chain, choose its independent upstream coordinate. If a sampled pose exceeds a motion limit, the study rejects the whole run. Limits are inclusive. A discrete sweep can miss violations between samples.

A driven mate may supply the input to a later link. Requiring earlier drivers prevents dependency cycles. Suppression hides a solid while retaining its datum. Changing the parent of a driven mate keeps its current world position and link. Changing the mate type or detaching the mate establishes a new neutral position and clears its link. An edit that invalidates a dependent joint is refused. Release dependencies before deleting a driver, including links in saved configurations.

## Project storage

V1 projects use the existing one-based `driver` reference and `ratio` and `drive_zero` fields. A motion link adds `link_source` and `link_target`. Both identify a coordinate using 1 for spin, 2 for travel and 3 for cross travel. The authored `spin`, `travel` or `cross_travel` is the output at input zero. Each reference is local to the current assembly. The ratio must be nonzero. The same ±10,000 numeric bounds apply as for other motion mates.

The [solver](../kernel/cad/assembly/motion/motion_link.blood) computes the resolved coordinate before applying the neutral joint transform and parent placement. Project files retain links. STEP, STL and drawings carry the solved pose. Motion links describe a kinematic relation without modeling forces, backlash or contact.
