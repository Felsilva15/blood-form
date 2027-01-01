# Planar surfaces

In **Design → Model**, finish and select a single closed sketch. Press **/** and choose **Planar surface**. Check the boundary in the viewport, then accept. The sheet appears in the feature tree and has area without adding solid volume or a part.

With a sheet selected, **Offset surface** adds a linked sheet 5 mm along its normal. **Extend surface** adds one with a 1 mm outward extension. Both commands open the same inspector. You can change the source, the signed **Offset** and the signed **Extension** before accepting or by double-clicking the feature later. A negative offset moves against the normal. A negative extension shrinks the boundary. Each value is relative to the chosen source.

To download a sheet, select it and choose **Export surface STEP** in command search. The file contains one trimmed planar face in an open shell. The standard solid exports exclude sheets. Save a BloodForm project to keep the editable links.

## Geometry and limits

- The [Blood kernel](../kernel/cad/surfaces/planar_sheet.blood) resolves the source sketch, including its dimensions, position, rotation and supporting face. The sheet uses its sketch coordinate frame, so downstream sketches can use that frame too. Changing an earlier feature recomputes each linked sheet. Suppressing a source makes dependent sheets unavailable until the source returns.
- Use one unpatterned contour. A sketch pattern, a solid, a construction plane, a disconnected region or a profile with holes cannot be used directly. For a sheet built from open guides, see [Offset a curved sheet or reverse its normals](linked-surfaces.md#offset-a-curved-sheet-or-reverse-its-normals).
- Straight boundaries extend along their outward normals. Adjacent straight edges meet at miters. A collapsing edge, a self-intersection or a lost corner radius fails the edit. Noncircular ellipses support normal offsets only.
- The [STEP writer](../kernel/cad/exchange/step/planar_sheet_step.blood) uses lines, circles and ellipses for the corresponding sketch geometry. Slots and rounded rectangles retain their tangent circular arcs. An outline stored as a list of vertices exports as straight segments. Preview curves use sampled points.
- In a project file, `datum` 21 denotes a sheet. `reference` is the one-based index of an earlier sketch or sheet, `z` is the normal offset and `offset_x` is the boundary extension. Both distances use millimeters.

The [gallery example](../kernel/gallery/planar_sheet.blood) starts with a 40 × 24 mm L-shaped sketch. Extending each edge by 2 mm gives a 44 × 28 mm envelope with a 30 × 18 mm corner removed. The result is a single 692 mm² face 5 mm above the sketch.
