# As-built joints

In **Design → Assemble**, search for **As-built joint** to add motion between two parts that are already in place. The current position and orientation become the zero pose. The joint can sit anywhere on the moving instance, including at a bore away from its origin.

1. Choose a **Moving instance** and an earlier **Anchor**. Both must be active. The moving instance must be free. Unfix it or detach an existing mate first.
2. Choose **Revolute**, **Slider**, **Cylindrical**, **Screw**, **Planar** or **Pin-slot**. The existing [mate drives and stops](motion-mates.md) apply.
3. Choose **Moving instance**, **Anchor** or **World** under **Coordinates**. Enter the origin in millimeters and the rotations in degrees. Zero angles align the joint with the chosen axes. Rotation about X applies first, then Y, then Z.
4. Choose **Create joint**, then open the new mate in the browser to change its motion or limits.

Spin and axial travel use joint Z. Planar travel uses joint X and Y. Pin-slot travel uses joint X. Spin never redirects the travel axes. The joint follows the anchor even when its initial coordinates were entered in world space.

## Try the tilting inspection table

Open **Tilting inspection table** in the gallery. The deck is instance 7. Open its revolute mate and try **Spin** values from 0° to 75°. The cross bore stays on the horizontal axle. Run **Joint sweep** to check intermediate positions.

To recreate this joint, set **Spin** to 0°, accept and reopen the mate. Select **Free placement** under **Fasten to** and accept. Create an as-built revolute joint between deck 7 and bed 1. Use **Moving instance** coordinates, set **Joint Y** to −25 mm, **Joint Z** to 4 mm and **Joint rotation Y** to 90°. Leave the other values at zero. Set the spin limits to 0° and 75° in the mate editor.

## Editing and limits

The mate editor shows the joint frame in moving-instance coordinates after capture. Change its offsets to adjust the pivot. At nonzero motion this can move the part. **Fasten to** keeps the solved pose when changing parent. **Free placement** removes the joint at its current pose. Changing the mate type resets the joint frame and drive settings.

The v1 project stores the optional fields `joint_x`, `joint_y`, `joint_z`, `joint_rx`, `joint_ry` and `joint_rz` on the moving instance. Omitted values default to zero. Inputs and stored local coordinates must stay within ±10,000 mm or degrees. A capture that would move a dependent instance, such as a mirror defined in its previous parent frame, is rejected. Each nested assembly moves as one occurrence. Joint placement uses numeric coordinates. It does not infer a pivot from selected faces or prevent collisions.
