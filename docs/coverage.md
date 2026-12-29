# BloodForm feature coverage

**Available** refers to an operation that can be used in the editor. **Limited** describes the specific supported subset. A kernel helper without a user workflow is listed as **Missing**. See the [kernel guide](kernel.md) and [geometry queries](geometry-queries.md) for API coverage.

| Number | Function | Editor coverage |
| --- | --- | --- |
| 1 | Line | Limited to connected segments of a closed polyline |
| 2 | Arc | Missing as an independent sketch entity |
| 3–6 | Circle, Rectangle, Polygon, Ellipse | Sketch on Top, Front, Right, construction planes and supported planar faces, including flat walls, pocket floors and straight bevels |
| 7–11 | Spline, Trim, Extend, Offset, Mirror | Missing |
| 12 | Sketch pattern | Missing. Repeat the solid feature instead |
| 13 | Project Curve | Missing |
| 14 | Dimensions | Limited to driving profile parameters and position |
| 15 | Constraints | Equal sides for rectangles. [Polyline constraints](constraints.md) include horizontal, vertical, length, pin, parallel, perpendicular and equal length |
| 16 | Plane | Top, Front, Right, signed offsets and line-angle planes about a selectable straight top edge. Includes normal reversal, repair and linked sketches |
| 17–19 | Axis, Coordinate System, Point | World XYZ marker and live coordinates available. User-defined axes, coordinate systems and points are missing |
| 20–23 | Block, Cylinder, Cone, Sphere | Available under Solid. Cone also supports a frustum |
| 24 | Extrude | Linked sketch, forward or reverse, inches or mm, starting offset, blind, symmetric or two depths, join, cut and intersection |
| 25 | Revolve | Select one sketch and use Solid → Revolve. Partial or full turn around a local Y-parallel axis. A straight profile edge may lie on the axis |
| 26 | Sweep | Straight path with end offsets or a [3D polyline path](rails.md) with mitered bends. Screw sweep follows a helix with signed pitch and fractional turns |
| 27 | Loft | A translated, scaled end section or a [multi-section loft](rails.md) with offset, twist and scale at each parallel station. All sections use one sketch |
| 28 | Tube | Available under Solid with inner and outer diameters |
| 29 | Hole | Z drilling with blind or through depth. Concentric cuts can form a stepped bore. Rectangular and bolt-circle arrays are supported |
| 30 | Thread | A linked sketch and Screw sweep can join an external thread or cut a helical groove. No automatic standard or fit selection |
| 31 | Pocket | Cut a sketch region or select a planar face and start Pocket to sketch on it. Face-based cuts default to 5 mm inward and also support Through all |
| 32 | Slot | Available as a capsule profile or solid tool |
| 33–35 | Rib, Emboss, Text | Missing |
| 36–38 | Unite, Subtract, Intersect | Join, Cut and Intersect against the accumulated solid or a retained transformed copy. Patterned intersection keeps the union of overlapping regions. Combining two independent histories is available through the API |
| 39 | Fillet | Sharp prism edges, cylindrical and tube rims, slots, rounded rectangles, bore and pocket edges, chamfer boundaries and exposed fillet ends. Linear radius changes on eligible straight edges. Round block treats twelve edges and eight corners together. The API adds [independent prism corner radii](fillet-prism.md) and [rolling blends on cylinder and sphere seams](seam-finishes.md) |
| 40 | Chamfer | Equal distances on selectable edges. Unequal setbacks are available on straight prism edges of additive features. The API supports [chord setbacks on round seams](seam-finishes.md) |
| 41 | Draft | Limited to a signed angle on blind, one-sided rectangle, circle, slot and polygon extrusions without chamfer |
| 42–45 | Shell, Thicken, Offset Face, Trim Body | [Shell or Hollow body](shell.md) makes an open or sealed cavity on supported solids. Thicken face moves one planar support outward. Offset body moves all supports. The API supports [multi-face shells](multi-shell.md) on convex polyhedra, [sheet thickening](thicken.md) with holes and [trimmed extrusion](patch-solids.md). Face trimming in an arbitrary solid remains unavailable |
| 46 | Split Body | Section → Custom splits on a plane. Inspect and export either half. Saving two independent editable parts in one document is unavailable |
| 47 | Scale | Positive uniform scale about a pivot. Keep original combines the scaled copy with the source |
| 48–49 | Linear Pattern, Circular Pattern | Grid and full circular patterns for supported solid tools. Revolve, Sweep and Loft cannot be patterned |
| 50 | Mirror body | Plane defined by a point and normal. Replace or keep the original |
| 51 | Move/Copy Body | Rotate around an axis through a pivot, then translate in XYZ. Keep original can join, cut or intersect the copy. Feature duplication and assembly placements remain separate commands |
| 52–57 | Helix, 3D Spline, Bridge Curve, Intersection Curve, Section Curve, Wrap Curve | Screw sweep provides a helical solid. The [query API](geometry-queries.md) includes NURBS curves, selected analytic intersections, plane sections, automatic intersection discovery and seeded surface tracing. Standalone curve tools are missing in the editor |
| 58–65 | Ruled, Curve Mesh, Fill, Bounded Plane, Offset Surface, Extend, Trim Sheet, Sew | API and gallery support ruled, Coons, extrusion, revolution, [skin and sweep](skin.md), offsets and [UV trims](trim.md). Sewing accepts [planar perimeters](sew.md) or [matching patch networks](patch-solids.md). General sheet extension and arbitrary seams are missing |
| 66–68 | Move Face, Replace Face, Delete Face | Missing |
| 69–70 | Resize Hole, Resize Fillet | Edit the source diameter, profile corner radius or shared Fillet radius in feature history |
| 71–72 | Feature tree, edit, reorder, suppress | Available with context menus, filters, folders, dependency navigation and read-only rollback. Reorders must preserve earlier references |
| 73 | Expressions | Missing from the editor. A standalone arithmetic evaluator has kernel tests |
| 74 | Undo/Redo | Available for accepted changes during the current session |
| 75 | Measure | Point-to-point distance, XYZ delta and selectable edge length |
| 76 | Mass Properties | Analytic or faceted volume, area, uniform-density mass estimate and centroid. Includes shell and void counts |
| 77 | Section View | Temporary X, Y, Z and custom plane sections with STEP and STL export |
| 78 | STEP import/export | File → Export writes AP214 solids in mm. Eligible trimmed analytic surfaces retain circles, cylinders, cones, tori and spheres. The gallery also exports open and trimmed NURBS faces, sewn solids and trimmed sheet extrusions. Assemblies retain placed solids without mates. Import is unavailable |
| 79 | STL export | Available for a completed part or assembly as a binary triangle mesh |

Assembly supports linked instances of Part 1, XYZ translations, Z rotation, copy, fixing, isolation, suppression, origin-based fastened mates and a single-part bill of materials. Motion mates, arbitrary connectors, collaboration, multiple documents and independent studio parts remain unavailable.
