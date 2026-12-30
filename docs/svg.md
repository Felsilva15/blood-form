# Profile SVG export

Select a sketch or a feature with a planar profile in Model, open command search and choose **Export profile SVG**. To try a pattern, open the **Slotted encoder disk** gallery project and select **Tangent slots**. The file has four 12 × 4 mm slots on a 32 mm pitch circle, within a 36 × 36 mm page. Selecting the pitch circle itself exports a single 32 mm circle.

The file uses the sketch plane's local coordinates. A single reflection maps positive sketch Y upward. The SVG width and height are physical millimeters even when the project displays inches. One SVG user unit represents one millimeter. The page fits the geometric outlines, including negative offsets and rotations. The thin black stroke is centered on the geometry, so a viewer that clips to the page may crop the outer half of the stroke. Use the path centerline and preserve physical size when importing.

## Geometry

- Rectangles, rounded corners, slots, circles, annuli and ellipses retain native SVG shapes. Equal-sided slots and circular ellipses become circles.
- Regular polygons and straight sketch contours become closed paths. Verified sketch arcs, chains of arcs and tangent corner fillets use circular arc segments. Each cubic sketch edge uses its original two control points. One path can contain both arc and cubic segments. Page bounds include extrema along the actual curves.
- Rectangular grids, polar arrays and guided patterns retain each placement, including rotation and reversed guide travel. A full circuit places no duplicate at the seam. Circular guides use exact angles. Other guides use the same chord distances and tangents as model replay.
- A linked extrusion uses its source sketch and the pattern defined on the selected feature. The export contains the original planar profile, without 3D depth, edge treatments or later Boolean edits. It does not project a finished part or combine overlapping placements.

## Kernel contract

`cad_svg` accepts one resolved feature. Obtain linked and parameterized rows from `engine.resolveSketches(features)` before calling `engine.svg(row)`. Exact arc and cubic annotations must agree with the materialized contour. Missing annotations on an ordinary vertex path identify straight segments. The [sketch tools](sketch-tools.md#mixing-arcs-and-bézier-curves) allow any sequence of cubic edges and circular arcs up to 180° each within the 96-point preview limit.

For a guide pattern or a linked extrusion with its own array, pass the history ending at the selected feature to `engine.patternSvg(rows)`. The `cad_pattern_svg` entry point resolves dimensions and sketch links, then uses the model's placement rules. The same limits apply as for modeling, including 128 rows and 64 placements per feature.

Both entry points accept UTF-8 JSON and write UTF-8 SVG. Each has a 1 MiB input and output limit. Invalid profiles, inconsistent curve hints, unsupported operations, missing pattern sources or short buffers return zero without a partial file. Names, expressions and other project text are never interpolated into the SVG.

## DXF compatibility

DXF and SVG resolve the same linked sketch, dimensions, annotation checks and pattern stations. When the feature owns the array, use `engine.patternDxf(rows)` for the DXF equivalent. Each station contributes one closed lightweight polyline with bulges for an arc chain, or one closed degree-three spline for a contour with cubic edges. A spline that also contains circular arcs uses rational weights to preserve each arc. A circular ring contributes two circles per station.
