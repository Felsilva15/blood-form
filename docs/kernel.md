# BloodForm CAD kernel

Run `pnpm build` from the repository root. The two offline entry points are `dist/BloodForm.html` for modeling and `dist/KernelGallery.html` for inspection. Both use the same Blood kernel and BloodUI binaries. The [editor coverage table](coverage.md) distinguishes selectable tools from programmatic operations.

## Try a solid

Choose **Counterbored hub** in the gallery. Drag to rotate, or focus the view and press an arrow key. Expand **Case input** to see the four features. Choose **Save project** and open the downloaded file in BloodForm. Change the seat depth, accept the edit, and expand **Mass properties** to inspect its effect on the volume and centroid.

The example starts with a 40 mm diameter cylinder 18 mm high and a 26 mm diameter shoulder 12 mm high. The through bore removes a cylinder of radius 4 mm over both heights. The seat widens the bore to a radius of 9 mm over the last 6 mm. The expected volume in cubic millimeters is π × (7200 + 2028 − 480 − 390). The independent volume check excludes the bore from the seat subtraction.

## Evaluation and boundaries

[Feature replay](../kernel/model.blood) solves [polyline constraints](constraints.md), resolves earlier sketches and support frames, builds tools and applies solid operations in document order. Each patterned intersection keeps material inside any copy of the tool. The preview, agent, gallery and exports share this path.

- [Solid operations](../kernel/csg.blood) partition planar polygons and record membership in each operand. The general path approximates curved walls with facets. Circular profiles share one sampling seam so a rotation of a concentric hole cannot fragment a thin wall.
- [Rotational geometry](../kernel/meridian.blood) tracks eligible circular sections as radial intervals over height. This covers centered cylinders, tubes, stepped shoulders, bores and counterbores on a common directed axis. Standalone cones, frusta, spheres, some full revolutions including ring tori, and centered circular sweeps and lofts are also supported. A radial interval must describe the entire section at its height. Separate constructions cover supported [shells](shell.md), [rim finishes](../kernel/analytic_rims.blood) and [rounded blocks](../kernel/ball_box.blood). Arbitrary blends and disconnected radial spans generally use the faceted boundary.
- [Drilling](../kernel/drilled.blood) tracks disjoint pockets on parallel end faces of rectangular or round stock. Each center stores a stack of circular sections. A blind cut retains a floor, and an expanding bore adds an annular shoulder. Exact measurement and STEP require direct stock and circular tools, with clearance from other holes and from the outer perimeter.
- [Crossing cylinders](../kernel/cylinder_pair.blood) preserve the common generators and cap arcs for two parallel cylinders with matching end planes. A cut or intersection tool can extend past both ends. [Intersecting spheres](../kernel/sphere_pair.blood) retain two spherical caps sharing the intersection circle. These exact paths recognize direct features with transverse contact. [Independent histories](../kernel/compound_round.blood) also preserve supported sphere pairs and matching-height cylinders, including parallel or reversed axes and specific containment cases. General CSG and unsupported cases use the faceted boundary or report a modeling error.
- [Path sweeps, lofts and screw sweeps](rails.md) connect sections of one profile. Their facets define the final solid. [Whole-body transformations](../kernel/bodies.blood) update the evaluated faces and all partition planes for subsequent operations. A mirror reverses face winding.
- [Incidence](../kernel/incidence.blood) requires opposite edge uses and one incident fan per vertex. It groups connected triangles by plane, finds oriented shells, and attaches each void to its smallest enclosing positive shell in the same instance. These checks do not prove the absence of all possible self-intersections.
- [Planar faces](../kernel/planar.blood) contain an outer loop followed by any holes. Each loop lists vertex indices without repeating the first point. Adjacent faces use their shared edges in opposite directions.
- [Plane splits](../kernel/split.blood) partition the original faces once. Material common to both sides supplies matching caps with opposite normals. Both results must pass topology and volume checks before either is returned. A plane that only touches the boundary or passes through the gap between solids is rejected.

## Compiled interface

The [transport adapter](../src/engine.ts) loads `src/bloodform.wasm`. Use `engine.build(features)` for a part. Passing an array of placements selects assembly evaluation, where an empty array gives no solid. The operations below use millimeters, square millimeters and cubic millimeters.

| Value or method | Meaning |
| --- | --- |
| `part.analytic` | Volume, area and centroid from the analytical model when available. Otherwise null. The editor uses these values when present. |
| `part.volume`, `area`, `centroid`, `box` | Measurements of the tessellation. The display boundary always consists of triangles. |
| `part.inertia` | Unit-density centroidal tensor of the tessellation in mm⁵. Component order is xx, yy, zz, xy, xz, yz with signed off-diagonal terms. |
| `part.topology` | Shell count including voids, void count, Euler characteristic and number of connected planar patches. |
| `engine.boundary(part)` | Planar shells and faces. Parent zero identifies an outer shell. Other parents are one-based shell numbers. Instance and vertex indices start at zero. Vertex i starts at offset 3i in `part.mesh.vertProperties`. |
| `engine.combine(first, second, operation, finish?)` | Replay two independent feature arrays and return their union, difference or common region. Use `'union'`, `'cut'` or `'intersection'`. The optional [seam finish](seam-finishes.md) rounds or bevels the intersection between two supported cylinders or spheres. |
| `engine.filletPrism(points, radii, height)` | [Extrude a polygon with tangent arcs](fillet-prism.md) at selected concave or convex corners. |
| `engine.openShell(features, thickness, openings)` | [Open multiple faces](multi-shell.md) on one convex polyhedron and offset the remaining supports. |
| `engine.sew(faces, tolerance)` | [Join planar faces](sew.md) into an oriented solid. Open seams, ambiguous welds and intersecting shells are rejected. |
| `engine.step(part)`, `engine.facetedStep(part)` | Export the best available STEP representation or explicitly write the planar faces of the evaluated display boundary. |
| `engine.split(features, origin, normal)` | Two exportable faceted results, `negative` and `positive`. Pass world coordinates as objects with x, y and z. The positive side follows the normal. |
| `engine.splitAt(features, normal, percent)` | Same result with the position measured from the minimum to the maximum projection along the normal. Position must lie strictly between 0 and 100. |

Treat the returned buffers as read-only. Use the original evaluated part and the same engine for STEP. For an analytic part, the adapter retains an immutable snapshot of the input so later edits cannot change that export. Saving a project preserves the history needed to rebuild it.

[Geometry queries](geometry-queries.md) cover solid classification and nearest points, NURBS evaluation, derivatives, sampling and selected intersections. [Skin and sweep constructors](skin.md) return new control nets. [Trim regions](trim.md) support holes, plane cuts and Booleans in one chart. The API supports [faceted normal thickening](thicken.md) as well as [curved vector extrusions and sewn NURBS solids](patch-solids.md). The last two integrate the source geometry for volume, area and centroid and share edge curves between STEP faces. Arbitrary Booleans on trimmed spline solids remain unavailable.

## Export and verification

[Analytic STEP](../kernel/analytic_step.blood) preserves circles and supported rotational surfaces. [Faceted STEP](../kernel/step.blood) reconstructs connected planar faces with shared edges. Placed occurrences remain separate solids even if they overlap. [STL](../kernel/export.blood) validates the rounded binary32 vertices and face orientations before writing. DXF exports the nominal 2D profile. A tube has two circles, and an ellipse stores its rotated major axis and radius ratio.

## Gallery source and tests

Open [catalog.blood](../kernel/gallery/catalog.blood) and search for a case title. Each `GalleryCase` defines its operation, request, camera and expected results. The compact JSON literals use the public request formats and [feature defaults](../kernel/lib.blood). For example, `reference_hub` computes the expected volume of **Counterbored hub** from its dimensions.

The [Blood runner](../kernel/gallery/runner.blood) evaluates cases in batches so the browser can repaint between them. It checks [solid measurements and topology](../kernel/gallery/solids.blood), [surface construction](../kernel/gallery/gallery_shapes.blood), [trims and intersections](../kernel/gallery/gallery_intersections.blood) and [open sheets](../kernel/gallery/sheets.blood). A solid must write a complete STEP file with the expected number of closed shells and an STL with the expected facet count. Rejection cases check the operation's error code or the invalid trim geometry. When a preview shows the input to a rejected operation, the gallery disables downloads.

The [gallery interface](../ui/gallery.blood) owns the controls, filters, report, selection, orbit and download permissions. The browser forwards events, draws the supplied buffers and saves bytes. Blood regenerates downloads from the selected request. [Project serialization](../kernel/gallery/project.blood) preserves the original feature and placement inputs, including optional fields.

After installing the local compiler and fetching the UI dependencies, you can run the [gallery tests](../kernel/gallery/tests.blood) directly from the repository root without launching a browser.

```sh
(cd kernel && ../.tools/bin/blood --slot bloodform-tests test gallery)
(cd ui && ../.tools/bin/blood --slot bloodform-tests test gallery.blood)
```

Run `pnpm kernel` for all native kernel tests and the kernel build. Run `pnpm gallery` to rebuild both packages and the offline page. Run `pnpm verify` for the complete suite, including WebAssembly policy, file round trips and offline browser tests. Independent file reader validation is a separate check.
