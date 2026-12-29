# BloodForm feature coverage

**Available** refers to an operation that can be used in the editor. **Limited** describes the specific supported subset. A kernel helper without a user workflow is listed as **Missing**.

| Number | Function | Editor coverage |
| --- | --- | --- |
| 1 | Line | Limited to connected segments of a closed polyline |
| 2 | Arc | Missing as an independent sketch entity |
| 3–6 | Circle, Rectangle, Polygon, Ellipse | Sketch on Top, Front, Right, construction planes and supported planar faces, including flat walls, pocket floors and straight bevels |
| 7–11 | Spline, Trim, Extend, Offset, Mirror | Missing |
| 12 | Sketch pattern | Missing. Repeat the solid feature instead |
| 13 | Project Curve | Missing |
| 14 | Dimensions | Limited to driving profile parameters and position |
| 15 | Constraints | Limited to persistent equal sides for a rectangle. Snapping the first sketch point is a placement aid. No general solver |
| 16 | Plane | Top, Front, Right, signed offsets and line-angle planes about a selectable straight top edge. Includes normal reversal, repair and linked sketches |
| 17–19 | Axis, Coordinate System, Point | World XYZ marker and live coordinates available. User-defined axes, coordinate systems and points are missing |
| 20–23 | Block, Cylinder, Cone, Sphere | Available under Solid. Cone also supports a frustum |
| 24 | Extrude | Linked sketch, forward or reverse, inches or mm, starting offset, blind, symmetric or two depths, join, cut and intersection |
| 25–27 | Revolve, Sweep, Loft | Missing as user-defined operations |
| 28 | Tube | Available under Solid with inner and outer diameters |
| 29 | Hole | Limited to Z drilling with blind or through depth |
| 30 | Thread | Missing |
| 31 | Pocket | Cut a sketch region or select a planar face and start Pocket to sketch on it. Face-based cuts default to 5 mm inward and also support Through all |
| 32 | Slot | Available as a capsule profile or solid tool |
| 33–35 | Rib, Emboss, Text | Missing |
| 36–38 | Unite, Subtract, Intersect | Limited to the current feature against the accumulated solid through Join, Cut and Intersect |
| 39 | Fillet | Select straight prism edges, end rims of cylinders, slots or rounded rectangles, bore rims, pocket edges, sharp chamfer boundaries and exposed prism fillet ends. Edit the set and shared radius in history |
| 40 | Chamfer | Equal setbacks on the same selectable edges and rims as Fillet. Edit the set and shared distance in history |
| 41 | Draft | Limited to a signed angle on blind, one-sided rectangle, circle, slot and polygon extrusions without chamfer |
| 42–47 | Shell, Thicken, Offset Face, Trim Body, Split Body, Scale | Missing |
| 48–49 | Linear Pattern, Circular Pattern | Available for solid features. Grid and full circular patterns |
| 50 | Mirror body | Missing |
| 51 | Move/Copy Body | Limited to feature duplication and assembly instance placement. Ctrl-drag a tree row to preview a copy |
| 52–57 | Helix, 3D Spline, Bridge Curve, Intersection Curve, Section Curve, Wrap Curve | Missing |
| 58–65 | Ruled, Curve Mesh, Fill, Bounded Plane, Offset Surface, Extend, Trim Sheet, Sew | Missing |
| 66–68 | Move Face, Replace Face, Delete Face | Missing |
| 69–70 | Resize Hole, Resize Fillet | Edit the source diameter, profile corner radius or shared Fillet radius in feature history |
| 71–72 | Feature tree, edit, reorder, suppress | Available with context menus, filters, folders, dependency navigation and read-only rollback. Reorders must preserve earlier references |
| 73 | Expressions | Missing from the editor. A standalone arithmetic evaluator has kernel tests |
| 74 | Undo/Redo | Available for accepted changes during the current session |
| 75 | Measure | Point-to-point distance, XYZ delta and selectable edge length |
| 76 | Mass Properties | Limited to volume, area, uniform-density mass estimate and centroid |
| 77 | Section View | Available for axis-aligned temporary sections in Part Studio |
| 78 | STEP import/export | Export via File → Export. STEP AP214 solids in mm with planar faces and faceted curves. Assemblies retain placed solids without mates. Import is unavailable. |
| 79 | STL export | Available for a completed part or assembly as a binary triangle mesh |

Assembly supports linked instances of Part 1, XYZ translations, Z rotation, copy, fixing, isolation, suppression, origin-based fastened mates and a single-part bill of materials. Motion mates, arbitrary connectors, collaboration, multiple documents and independent studio parts remain unavailable.
