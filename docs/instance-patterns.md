# Assembly instance patterns

In **Design → Assemble**, place a part and select it. Open command search
and choose **Linear instance pattern** or **Circular instance pattern**.
The dialog can also choose any unsuppressed source, including a fixed or
mated instance. Count includes the source.

## Linear

Set **Count** to the number of instances per row. **Step X**, **Step Y**
and **Step Z** form the vector from each instance to the next. **Rows**
includes the first row. For a grid, use the three **Row step** entries as a
second direction. The two directions need not be perpendicular.

For example, Count 3 and Rows 2 with a 40 mm X step and 20 mm Y row step
make six instances. Five new copies follow the source. All offsets use the
source axes, including when the source rotates.

## Circular

Enter the center's X and Y offsets from the source, in its local frame.
The rotation axis runs parallel to local Z. Positive sweeps turn
counterclockwise viewed from positive Z. Negative sweeps reverse the
direction. **Follow arc** turns each copy with the arc. **Keep orientation**
translates the copies and keeps them aligned to the source.

For Count 4, Center X −40 mm, Center Y 0 and Sweep 360°, copies land at
90°, 180° and 270°. Sweep 180° instead places them at 60°, 120° and 180°.

## Editing and limits

Apply adds the copies together as one undo step. Each new instance is a
[fastened mate](motion-mates.md) relative to the chosen source. Changes to
the source placement move its copies. Each copy can be edited or detached
independently. The pattern settings are used only when creating the copies.
To change the count or spacing as a group, undo and run the command again.

The assembly can hold up to 32 instances. Each pattern needs at least two
positions. Within a pattern the origins must be at least 0.01 mm apart.
Coincident or collinear grid directions and sweeps above 360° are rejected.
The spacing check concerns origins only. Use **Check interference** to
inspect overlapping solids.
