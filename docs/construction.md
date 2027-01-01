# Construction geometry

Choose **Design → Model** and press **/**. Each command creates a reference in the feature tree. A sketch on a plane or coordinate system follows changes to the reference. Move, Mirror and Scale can use earlier references for their direction or pivot. Suppressed references deactivate their dependents until restored.

## Locate a sketch in space

1. Use **Construction point** to place the origin. Enter coordinates in the chosen support's local axes.
2. Use **Coordinate system**. Choose that point and enter the direction of the new Z axis. **Roll** rotates the X and Y axes about it. A second point can define the direction instead.
3. Accept, select the coordinate system and choose **Sketch**. Finish a closed profile, then **Extrude**. Edit the point or the coordinate system to move the resulting feature.

## Align a part

Search for **Align body** with a completed solid. Choose **From frame** on the source and **To frame** on the target. You can use Top, Front, Right, an earlier construction plane or a coordinate system. Selecting a plane in the tree first makes it the default target.

The source origin moves to the target origin and all three axes line up. **Twist** rotates about target Z in degrees. **Target X**, **Target Y** and **Target Z** shift the part along the original target axes in millimeters. The offsets stay fixed as twist changes. Use `x`, `y`, `z` and `angle` in [Parameters](parameters.md) to drive these values.

**Replace** moves the entire part. **Keep original** joins, cuts or intersects the original with an aligned copy. Source and target must be distinct references. The operation follows changes to either frame. Suppressing a referenced plane suspends the alignment until the plane is restored.

Try **Upright drill template**. Its center plane aligns with the upright datum. The four holes retain their cylindrical walls in STEP. Double-click **Align body** to adjust the 8° twist.

## Other constructions

| Input | Search commands | Limits |
| --- | --- | --- |
| Coordinates or earlier points | Construction axis, Average point, Three-point plane | A direction must have length. Three plane points must be noncollinear. Average point uses two or three points. |
| Two or three planes | Midplane, Axis through two planes, Point through three planes | The midplane needs distinct parallel planes. Intersections must have a unique result. |
| Axis and point | Plane through axis and point, Plane normal to axis at point | A point on the axis leaves the first plane undetermined. |
| Axis and plane | Axis and plane intersection | A parallel axis gives no unique point. |
| Two axes | Point through two axes, Plane through two axes | Skew and coincident lines cannot define the plane. Parallel axes can define a plane but have no unique intersection point. |
| Straight edge | Axis through edge, Point along edge | Select an eligible straight top edge. The point uses a fraction of the surviving edge. |
| Round profile | Round center point, Axis of revolution, Tangent plane | The center and axis can use a circular sketch. The tangent plane uses the supported analytic round solid at its middle height and a chosen azimuth. |

Top, Front and Right are permanent references. The original offset and line-angle plane tools remain available. The stored one-based references follow feature reordering. Deleting a referenced feature requires removing or repairing its dependents first.

See [reference tests](../tests/references.test.ts) and [offline editor tests](../tests/references.spec.ts).
## Scale by axis

In **Model**, press **/** and select **Scale by axis**. Enter a positive multiplier for each world axis. Leave a value at 1 to keep that dimension unchanged. **Scale center** accepts a point or another datum's origin. Select **Manual** to enter the pivot coordinates directly. A linked datum moves the pivot when its construction changes. Its orientation has no effect on the scaling axes.

**Replace** updates the complete part. **Keep original** turns the scaled copy into a tool for **Join**, **Cut** or **Intersect**. Each factor can range from 0.000001 to 10,000. The result must remain a valid solid within the modeling bounds.

The [kernel](../kernel/cad/features/bodies.blood) transforms boundary planes and all earlier Boolean partitions together so subsequent cuts meet the scaled faces. Equal factors retain eligible analytic solids. Different factors use faceted curves for measurements and exchange. The [gallery](../kernel/gallery/axis_scale.blood) demonstrates an oval tube and a tray inset from a copy of its own stock.
