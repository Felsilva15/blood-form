# 3D assembly orientation

Open **Design → Assemble**, insert an instance or select a free instance
and choose **Transform**. Set **Rotation X**, **Rotation Y** and
**Rotation Z** in degrees. Accept to keep the placement, or cancel to
restore the original. Fixed instances must be unfixed before editing.

## Reference frames

A free instance uses the world axes. A linked instance uses the resolved
frame of its parent, even when the parent is suppressed.

- The XYZ offsets locate the instance origin in that reference frame.
- Positive angles follow the right-hand rule. Rotate about the reference
  X axis first, then Y and finally Z. The rotations leave the origin fixed.
- An attached [motion mate](motion-mates.md) uses those rotations as its
  neutral connector. A slider moves along its local Z. A revolute mate turns
  around that same axis. Planar, pin-slot and rack translations follow the
  neutral local X and Y axes.
- [Instance patterns](instance-patterns.md) use all three resolved source
  axes. A circular pattern revolves around the source's local Z direction.

For example, rotate a plate 90° about X. Its positive Z direction now
points along negative world Y. A slider with a 12 mm travel and no other
offset moves 12 mm in that direction. Rotate the parent 90° about world Z
to make the slider advance along world X instead.

The **Three-axis fixture** gallery project places three perforated plates
at right angles using one fixed instance and two linked copies.

## Saving and inspection

Project files store `angle_x`, `angle_y` and `angle` for the X, Y and Z
angles. Missing X or Y angles default to zero. Older Z-only placements
retain their signed turn counts. Changing the parent or detaching a tilted
instance preserves its world pose. The resulting Euler angles may differ
from the original entries. At a pitch of ±90° the equivalent orientation
uses a zero X angle.

The viewport, picking, mass properties, clearance and interference checks,
STEP and STL all use the same resolved placement. A [placement CSV](assembly-csv.md)
with tilted instances includes both additional angles. Mates describe
positions at the specified travel and spin. The workbench does not solve
closed kinematic chains or physical contact.
