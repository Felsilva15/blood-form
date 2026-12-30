# Four-bar linkages

A four-bar linkage closes a loop between two fixed bearings. One revolute input sets the crank angle. The solver positions the connecting rod (coupler) and output lever (rocker) so their far pins share an axis. Each change to the input, including a gear-driven rotation, solves the loop again.

## Try the gallery mechanism

Open **Four-bar crank rocker** in Assemble. The base has bearing holes 48 mm apart. The input crank, connecting rod and output lever have pin spacings of 12, 45 and 27 mm. At zero spin the elbow is at (48, 27) in the crank plane and the rocker points along +Y.

1. Open **Revolute · 2 to 1**, change **Spin**, and accept. The two passive links follow the crank.
2. Open **Coupler · 3 to 2** and change **Linkage branch**. At zero spin the right-hand solution places the elbow at (48, −27).
3. Search for **Joint sweep** and run the study on the revolute input. The CSV records each sampled world pose and the passive link headings in the input plane. Sweep the independent input of a gear-driven mechanism.
4. Save and reopen the project to continue editing the mechanism. STEP and STL export the current pose. The v1 project retains the motion constraints.

## Build one in an assembly

1. Fix a base occurrence. Mate a later crank to it with **Revolute**, or choose a **Gear** driven by a revolute on that same base. Set the crank origin at its fixed pin, its local +X toward the other pin and its local +Z along the hinge axis.
2. Select that crank in the assembly tree and search for **Four-bar linkage**. The command needs room for two additional instances within the 32-instance limit.
3. Set the three moving link lengths using pin-center spacing. Set **Fixed pivot X** and **Fixed pivot Y** to the second bearing's coordinates in the input's zero-spin frame. This frame includes the input's mounting translation and all three mounting rotations. A tilted fixture works in its own plane.
4. Choose a branch by looking from +Z toward the mechanism. Follow the line from the moving crank tip to the second fixed pivot. The elbow can lie to its left or right. The chosen side stays fixed throughout a sweep.
5. Set **Coupler offset** along the input axis and accept. Open the **Rocker** mate to adjust **Rocker offset** separately. Both offsets are measured from the input plane, in millimeters.
6. Each link starts as another instance of the crank's source part. Use **Replace component** on each to choose the intended solid. Locate each part's first pin at the local origin with +X toward the second pin. The coupler starts at the crank tip and the rocker starts at the second fixed bearing. The lengths control joint placement only. Edit the part geometry separately if its pin spacing changes.

Search for **Dissolve four-bar linkage** with either passive member selected to keep both solved poses as free placements. Undo restores the loop in one step. Dissolve before removing a passive member. Update or delete any saved assembly configuration that still refers to that pair before removing its members.

## Drive a second closed loop

Open **Six-bar crosshead** in the Motion gallery. The first loop uses the same 12, 45 and 27 mm links as **Four-bar crank rocker**. A second pin 15 mm from the rocker pivot drives a 39 mm rod and guided carriage. At zero input spin the two triangles have legs 36 and 27 mm, then 36 and 15 mm. The carriage center lies at X = 84 mm and Y = 0 mm. Sweep **Revolute · 2 to 1** to move both loops.

To build one, select an output rocker and search for **Slider-crank linkage** or **Four-bar linkage**. Set **Crank radius** to the distance from the rocker pivot to the new drive pin. The guide or next fixed pivot uses the rocker's zero-angle frame. Axial offsets start at the rocker plane. Use **Replace component** to choose the new parts.

The added pair follows the rocker heading automatically. Each loop retains its own branch and must close at the requested pose. To release the driver, dissolve the downstream pair first. The model stores ordinary four-bar or slider-crank rows with the earlier rocker as the input. The existing requirement for a fixed base still applies to the initial crank.

## Validity and limits

A valid pose has two distinct circle intersections. If the crank-tip distance to the second fixed pivot is *d*, the coupler length is *a*, and the rocker length is *b*, then |a − b| < *d* < *a* + *b*. The solver rejects toggles and positions within 10⁻⁹ × (*a* + *b*) of either boundary. Coincident centers, zero ground span, lengths below 0.01 mm and unreachable positions are rejected. A sweep stops if any sampled pose fails. Sampling can miss singularities and collisions between samples.

The loop supports parallel pin axes and a fixed ground, including inside a rigid subassembly. Suppressing an occurrence hides its solid from the assembly while retaining its joint frame. The solver does not infer pin spacing from holes, change link geometry, enforce collision avoidance or simulate loads.

For v1 files, the two adjacent passive rows use mate codes 10 and 11. The coupler's parent is the earlier input. It stores `crank_radius`, `coupler_length`, `rocker_length`, `pivot_x`, `pivot_y` and `branch` (1 left, 2 right). The rocker references the coupler. Each stores its own axial offset in `z`. Independent translations in the linkage plane, rotations and motion drives on these two rows are invalid.
