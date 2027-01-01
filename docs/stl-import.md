# Open an STL mesh

Use **File → Open project** or **Home → Open** and choose a binary or ASCII `.stl`. The coordinates are in millimeters. STL carries no unit declaration, assembly constraints or construction history.

## Try a round trip

1. Open **STL stop wedge** in the Exchange gallery and choose **Save STL**.
2. Open the STL in the workbench. The triangle is a 12 × 9 mm sketch with an extrusion 10 mm deep.
3. Double-click the extrusion, set the depth to 15 mm and accept. The volume increases from 540 to 810 mm³. Save a `.bloodform` file to keep the dimensions.

For a model without a recognizable sketch, try **Offset survey marker**. Its peak lies off center. Double-click **Imported solid**, change **Width** to 96 mm and leave the center fixed. The peak moves from X = 12 to X = 24 mm. The volume doubles to 27,648 mm³.

## What stays editable

- When the supplied faces match a supported profile and its walls, the [Blood reader](../kernel/cad/exchange/mesh/stl_import.blood) can recover a sketch and the extrusion, sweep or loft. A many-sided outline retains the actual polygon.
- For other supported boundaries, [Imported solid](../kernel/cad/exchange/mesh/imported_stock.blood) stores the original indexed triangles. **Width**, **Length** and **Depth** move the faces along X, Y and Z about the bounding box center. **Center X**, **Center Y** and **Center Z** place it. Each edit starts from the original coordinates. The parameters are `width`, `length`, `depth`, `x`, `y` and `z` in millimeters.
- Connected coplanar triangles share one selectable support. A later [Press Pull](direct-face.md) can move that face, including a planar base split across several triangles.
- Enclosed shells subtract material from the surrounding part. Separate solids open in Assemble as independent components with their positions preserved. An island inside a cavity has its own component.

## Touching parts

Try **Tabbed trestle rail**. The tab shoulders sit flush on the cap and the tips pass through its slots. The [contact check](../kernel/cad/exchange/mesh/stl_slots.blood) projects the triangles in the thickness of the cap to verify clearance. When the test can establish separate interiors, a flush face or a shared point can belong to two independent parts. An entire shared mesh edge, a pinched cavity or a tab piercing a slot wall is invalid.

## Limits

A binary file can contain up to 2,250,000 bytes or 44,998 triangles. ASCII input is limited to 1 MB and one `solid` block. Both formats allow up to 32 solid components across 128 boundary shells. The recovered project must fit in 1 MB. Above 19,998 binary triangles, [compact storage](../kernel/cad/exchange/mesh/stock_encoding.blood) keeps the source float32 coordinates and unsigned 16-bit triangle indices for mesh stock without reducing the coordinate precision.

Zero normals are inferred. A supplied nonzero normal must agree with its triangle. Corners on shared edges must have matching coordinates.

Invalid or ambiguous inputs leave the current document open. Examples include missing faces, nonfinite coordinates, zero-area triangles, nonmanifold seams, crossing surfaces and ambiguous contact between shells. No vertices are moved to close gaps. Very thin detail can be lost during binary STL rounding. Use [STEP](step-import.md) for supported analytic dimensions and curved surfaces.

The [compiled tests](../tests/stl-import.test.ts) and [large mesh checks](../tests/stl-compact.test.ts) cover both file encodings, internal voids, assemblies and damaged input. The [offline test](../tests/stl-import.spec.ts) exercises the file picker, editing and saving.
