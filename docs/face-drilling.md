# Drill from a planar face

Select one flat face of a solid. Press **/** and choose **Hole on face**, **Counterbore** or **Countersink**. Each tool cuts inward along the face normal. The original **Hole** command and **D** shortcut still drill along Z.

**Face X** and **Face Y** are millimeters from the center of the surviving face bounds in its local axes. The positive directions can differ on opposite sides of the same part. The preview follows the selected support when an earlier feature changes.

- **Diameter** sets the straight bore.
- **Through all** drills from the selected face through material in the inward direction. **Blind** sets a total depth from the original face, including the seat.
- **Counterbore** adds a wider cylindrical seat with a flat shoulder. Set **Seat diameter** and **Seat depth**.
- **Countersink** uses **Seat diameter** and **Included angle**. The angle is the full angle between opposite cone walls. For example, a 90° seat widening from 4 to 8 mm occupies 2 mm of the total depth.

Keep the full opening inside one face. The seat and blind bore must fit in the material. Leave at least 0.01 mm of straight bore after the seat. Both seat types need a diameter at least 0.01 mm larger than the pilot. A countersink accepts angles from 1° to 179° subject to these limits.

## Editable examples

Open **Cross-drilled slide** from the Body gallery. Double-click **Right counterbore** to change the seat depth or its position. In **Parameters**, change the named value `pilot` to resize both holes and keep the counterbore diameter proportional. **Reversible latch keeper** uses two blind countersinks from opposite sides.

The [Blood feature](../kernel/cad/features/face_drill.blood) stores a one-based `reference` and the generating feature's `face` code. Its `shell_kind` is 25. The `open_face` value selects a plain hole (0), counterbore (1) or countersink (2). The dimensions are `width` for bore diameter, `offset_x` and `offset_y` for position, `depth` for a blind cut, `length` for seat diameter, `thickness` for counterbore depth, and `angle` for the countersink angle.

## Measurement and export

The [drilled solid evaluator](../kernel/cad/solid/drilled.blood) retains cylindrical and conical supports for eligible rectangular blocks and round blanks with parallel, separate drillings. It integrates volume, area and center of mass and uses the same supports for point queries and STEP export. A countersink and bore share a circular boundary. A counterbore has an annular shoulder.

Other histories, including intersecting drill axes and many sketch-based extrusions, use the faceted boundary. STL always uses triangles. These features do not choose screw fits, tapping allowances or drill tip geometry.
