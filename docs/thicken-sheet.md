# Thicken a surface

Select a [planar surface](planar-sheet.md) or a [linked curved sheet](linked-surfaces.md) in **Design → Model**. Press **/** and choose **Thicken surface**. Set **Thickness** in millimeters. A positive value creates material along the surface normal. A negative value goes the other way. Accept the preview to create a linked solid.

The first thickened sheet creates a solid. If there is already a body, choose an operation in the inspector.

- **Join** adds material. A separate, disjoint region becomes another closed shell.
- **Cut** removes the overlapping material. For a sheet on an outward-facing wall, use negative thickness to cut inward.
- **Intersect** keeps the material common to both volumes.

The sign of **Thickness** always controls the direction. Changing the operation preserves that sign. A preview with no change in volume is invalid. Adjust the thickness or operation until the preview is valid.

## Editing and export

Double-click the feature to select another earlier sheet or change the thickness. Edits to the sketch, its face support and any linked sheet offsets or boundary extensions regenerate the solid. Suppressing the source removes its contribution. The source sheet remains available from the tree for **Export surface STEP**. Standard STEP and STL exports include the resulting closed body.

The [gallery spacer](../kernel/gallery/thicken_sheet.blood) uses a 36 mm diameter circle with 2 mm of boundary extension. A thickness of −8 mm produces a 40 mm diameter blank. The same thickness on a second sheet cuts a 20 mm concentric bore. The finished volume is 2,400π mm³.

## Curved sheets

Open **Arched drive guard** in the Body gallery. The guide rises 11.25 mm at its midpoint. A 1.5 mm wall raises the crown to 12.75 mm and flares out at the ends. Change the guide, depth or signed wall thickness and reopen the project to check the result. To put the wall on the other side, negate the thickness or apply **Reverse normals** to the source before thickening.

On a curved sheet the thickness follows the local normal at each sample. The feature accepts linked offsets and trims, keeps the original open sheet for separate export and closes the solid along the retained boundary. The solid, its measurements and its STEP and STL exports use the faceted wall. The source STEP retains its spline surface and any trimmed edges.

The kernel uses 24 subdivisions along each parameter direction with additional knot stations where needed. [Offset checks](thicken.md) reject detected creases, curvature collapse, inverted elements and intersections. The samples cannot rule out every fold between stations. Use a smaller thickness near a tight bend. The display triangles on a curved skin are not independent planar sketch supports.

## Limits

- Use one sheet and a thickness magnitude from 0.01 to 10,000 mm. A planar profile must fit the standard linear extrusion limits.
- Straight profiles preserve their planar edges. Single circular cylinders and supported coaxial operations retain analytic measurements and exact cylindrical STEP faces. Other curved walls use the standard extrusion facets.
- The [Blood implementation](../kernel/cad/surfaces/thicken_sheet.blood) resolves an editable feature with `shell_kind` 15, a one-based sheet `reference` and signed `thickness`. A `cut` or `intersect` flag selects the corresponding Boolean operation. The linked sheet stays in the project.
