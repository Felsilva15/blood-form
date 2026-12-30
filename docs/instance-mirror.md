# Mirror instance

In **Design → Assemble**, select a placed instance, open command search
and choose **Mirror instance**. Set the source, plane and signed offset in
the existing mate editor. Check the preview and accept to add the occurrence,
or cancel to discard it. The command requires at least one unsuppressed
source and a free slot within the 32-instance assembly limit.

## Plane and orientation

The mirror acts on the placement origin in the source’s parent frame.
A free or fixed source uses world coordinates. An attached source uses its
parent’s moving axes. **Plane offset** sets the plane’s position in mm,
measured from that frame’s origin.

| Plane | Reflected coordinate | Reflect heading |
| --- | --- | --- |
| YZ | X becomes twice the offset minus X | 180° minus the local heading |
| XZ | Y becomes twice the offset minus Y | Negative local heading |
| XY | Z becomes twice the offset minus Z | Unchanged |

For example, a source at (20, 5, 3) mm with a 45° heading and a YZ plane
at 4 mm gives (−12, 5, 3) mm and a 135° heading. **Keep heading** retains
45°. The **XY** plane leaves the heading unchanged in either case.

The original solid keeps its handedness. For [tilted instances](assembly-orientation.md)
the YZ and XZ planes reflect the local X and Z directions, then reconstruct
Y to preserve a right-handed orientation. **Keep heading** preserves the
full orientation. The XY plane always preserves it.
A placement origin can lie on its mirror plane. Use **Check interference** to inspect possible overlap.

## Editing and detaching

Select the **Mirror** entry under **Mate features** to edit the link.
Moving the source updates the copy and any downstream mates. Choosing a
different earlier source reapplies the same plane settings in the new
frame. Choosing **Free placement** detaches the copy at its current world
position and orientation. Suppressed sources keep their frame, as with
other [motion mates](motion-mates.md).

Project files store mate type 9 with the one-based source in `parent`,
`mirror_axis` 1, 2 or 3 for YZ, XZ or XY, `mirror_offset` in mm and
`mirror_heading` 1 for reflected or 0 for unchanged. The link determines
the complete pose. Its independent XYZ offsets and rotation stay zero.
