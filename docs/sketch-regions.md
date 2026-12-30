# Sketch regions

Use **Sketch regions** to group closed contours in one editable sketch. Extrude can use the whole sketch or one filled region with its openings.

1. Finish two or more sketches on the same plane. Leave space between their edges.
2. Press **/** and choose **Sketch regions**. Give the result a name and choose **Include** beside each boundary. Click **Create**.
3. Click **Extrude**. **All regions** uses every filled area. Choose a named outer contour to use just that region. An enclosed contour makes a hole. A contour inside that hole makes a separate island.
4. Set the depth and accept. To edit the membership, double-click the grouped sketch. To resize a boundary, edit its original sketch. Undo, redo and project files keep the links.

## Try the gallery examples

**Twin aperture mask** has a 40 × 24 mm outline and two 4 × 6 mm windows. At 5 mm thick it contains 4,560 mm³. Edit the width of **Outline** to 48 mm. Both windows stay open and the new volume is 5,520 mm³. Removing one window from the group adds 120 mm³.

**Split fixture jaws** uses two extrusions of **Jaw sketch**. **Left jaw** uses the left region and **Right jaw** uses the right. Use [Body targets](history.md#body-targets) to inspect the individual volumes. Changing the left outline from 20 to 24 mm wide increases its volume from 2,400 to 2,880 mm³. The right jaw keeps its through slot and volume of 3,400 mm³.

## Limits

A group accepts 2 to 16 individual, unpatterned closed contours. The kernel solves linked profiles and constraints before testing the boundaries. Coplanarity and containment use the evaluated wires. Curves use their sampled boundaries. Coincident, crossing, collapsed or touching boundaries fail. Suppressing a required source makes the group inactive.

Use a straight extrusion, join, cut or intersection. Grouped sketches do not support edge finishes, draft, patterns, sweeps, lofts or revolutions. Use the individual source sketches for single-profile export. Separate bodies require clearance.
