# BloodForm CAD and CAM kernel

Run `pnpm build` from the repository root. The two offline entry points are `dist/BloodForm.html` for modeling and `dist/KernelGallery.html` for inspection. Both use the same Blood kernel and BloodUI binaries. The [editor coverage table](coverage.md) distinguishes selectable tools from programmatic operations.

## Source layout

One [Blood package](../kernel/package.blood) builds `src/bloodform.wasm`. The workbench, gallery and [CAM command line](manufacturing.md) load that module. The directories group related source and tests within the `bloodform` namespace.

- [Shared](../kernel/shared/) defines points, vectors, bounds, polygon geometry and decimal formatting.
- [CAD](../kernel/cad/) owns the feature history, sketches, solids, surfaces, assemblies, drawings and file exchange.
- [CAM](../kernel/cam/) plans operations and simulates material removal. The [part adapter](../kernel/cam/model.blood) replays CAD features in the kernel to derive a milling target.
- [Gallery](../kernel/gallery/) runs examples against the same implementations.

## Try a solid

Choose **Counterbored hub** in the gallery. Drag to rotate, or focus the view and press an arrow key. Expand **Case input** to see the four features. Choose **Save project** and open the downloaded file in BloodForm. Change the seat depth, accept the edit, and expand **Mass properties** to inspect its effect on the volume and centroid.

The example starts with a 40 mm diameter cylinder 18 mm high and a 26 mm diameter shoulder 12 mm high. The through bore removes a cylinder of radius 4 mm over both heights. The seat widens the bore to a radius of 9 mm over the last 6 mm. The expected volume in cubic millimeters is π × (7200 + 2028 − 480 − 390). The independent volume check excludes the bore from the seat subtraction.

## Evaluation and boundaries

[Feature replay](../kernel/cad/model/model.blood) solves [point, polyline, arc and spline constraints](constraints.md), resolves earlier sketches and support frames, builds tools and applies solid operations in document order. Each patterned intersection keeps material inside any copy of the tool. The preview, agent, gallery and exports share this path.

- [Solid operations](../kernel/cad/solid/csg.blood) partition planar polygons and record membership in each operand. The general path approximates curved walls with facets. Circular profiles share one sampling seam so a rotation of a concentric hole cannot fragment a thin wall.
- [Rotational geometry](../kernel/cad/solid/meridian.blood) tracks eligible circular sections as radial intervals over height. This covers centered cylinders, tubes, stepped shoulders, bores and counterbores on a common directed axis. Standalone cones, frusta, spheres, some full revolutions including ring tori, and centered circular sweeps and lofts are also supported. A radial interval must describe the entire section at its height. Separate constructions cover supported [shells](shell.md), [rim finishes](../kernel/cad/features/finishes/analytic_rims.blood) and [rounded blocks](../kernel/cad/solid/ball_box.blood). Arbitrary blends and disconnected radial spans generally use the faceted boundary.
- [Drilling](../kernel/cad/solid/drilled.blood) tracks disjoint pockets on parallel end faces of rectangular or round stock. Each center stores a stack of circular sections. A blind cut retains a floor, and an expanding bore adds an annular shoulder. Exact measurement and STEP require direct stock and circular tools, with clearance from other holes and from the outer perimeter.
- [Crossing cylinders](../kernel/cad/solid/cylinder_pair.blood) preserve the common generators and cap arcs for two parallel cylinders with matching end planes. A cut or intersection tool can extend past both ends. [Intersecting spheres](../kernel/cad/solid/sphere_pair.blood) retain two spherical caps sharing the intersection circle. These exact paths recognize direct features with transverse contact. [Independent histories](../kernel/cad/solid/compound_round.blood) also preserve supported sphere pairs and matching-height cylinders, including parallel or reversed axes and specific containment cases. General CSG and unsupported cases use the faceted boundary or report a modeling error.
- [Path sweeps, lofts and screw sweeps](rails.md) connect sections of one profile. Their facets define the final solid. [Whole-body transformations](../kernel/cad/features/bodies.blood) update the evaluated faces and all partition planes for subsequent operations. A mirror reverses face winding.
- [Incidence](../kernel/cad/topology/incidence.blood) requires opposite edge uses and one incident fan per vertex. It groups connected triangles by plane, finds oriented shells, and attaches each void to its smallest enclosing positive shell in the same instance. These checks do not prove the absence of all possible self-intersections.
- [Planar faces](../kernel/cad/topology/planar.blood) contain an outer loop followed by any holes. Each loop lists vertex indices without repeating the first point. Adjacent faces use their shared edges in opposite directions.
- [Plane splits](../kernel/cad/solid/split.blood) partition the original faces once. Material common to both sides supplies matching caps with opposite normals. Both results must pass topology and volume checks before either is returned. A plane that only touches the boundary or passes through the gap between solids is rejected.

## Compiled interface

The [transport adapter](../src/engine.ts) loads `src/bloodform.wasm`. Use `engine.build(features)` for a part. Passing an array of placements selects assembly evaluation, where an empty array gives no solid. The operations below use millimeters, square millimeters and cubic millimeters.

| Value or method | Meaning |
| --- | --- |
| `engine.planCam(job, features?)` | [Simulate a job](manufacturing.md) and return motion, remaining stock, volume estimates and a comment-only preview. Supply a part history for a single milling relief operation. |
| `engine.camTarget(features, stock, columns, rows)` | Compute [target heights](manufacturing.md#relief-from-a-part) from a supported part history for inspection before planning. |
| `part.analytic` | Volume, area and centroid from the analytical model when available. On a mixed assembly these totals use the STEP representation of each source, including planar facets where required. Otherwise null. |
| `engine.build(features, instances, components?, material?)` | [Multiple part histories](assembly-components.md). Instance `component` is zero or absent for the local part, otherwise a one-based index into the embedded components. The final argument supplies the local material and defaults to Aluminum. |
| `part.weighed` | For assemblies with embedded histories, mass in grams, center of mass in mm, average density in g/cm³ and a flag for mixed analytic and faceted boundaries. |
| `part.volume`, `area`, `centroid`, `box` | Measurements of the tessellation. The display boundary always consists of triangles. |
| `part.inertia` | Unit-density centroidal tensor of the tessellation in mm⁵. Component order is xx, yy, zz, xy, xz, yz with signed off-diagonal terms. |
| `part.topology` | Shell count including voids, void count, Euler characteristic and number of connected planar patches. |
| `engine.drawingDxf(features, scale?, hidden?)` | [Front, top and right projections](drawing.md) in DXF model space. Default scale is 1 with hidden edges enabled. Optional arguments include an assembly, section, sheet frame, dimension and [magnified detail](drawing.md#detail-b). |
| `engine.analyzeArc(features, index)`, `engine.analyzeSpline(features, index)` | Return [constraint diagnostics](constraints.md#degrees-of-freedom) for a linked curve at a zero-based index. |
| `engine.jointSweep(project, driver, axis, samples)` | Sample [motion and interference](motion-mates.md#sweep-a-joint-for-interference) at 2 to 101 positions. For a [four-bar linkage](four-bar.md) or [slider crank](slider-crank.md), sweep the drive to move both passive links. |
| `engine.principalInertia(project, assembly?)` | [Centered mass tensor and principal axes](inertia.md) from faceted geometry. Use `true` for the active assembly placements and their individual material densities. |
| `engine.boundary(part)` | Planar shells and faces. Parent zero identifies an outer shell. Other parents are one-based shell numbers. Instance and vertex indices start at zero. Vertex i starts at offset 3i in `part.mesh.vertProperties`. |
| `engine.svg(row)` and `engine.patternSvg(rows)` | [Planar SVG](svg.md) in physical millimeters, preserving supported arcs, cubic edges, ellipses and repeated profiles. |
| `engine.combine(first, second, operation, finish?)` | Replay two independent feature arrays and return their union, difference or common region. Use `'union'`, `'cut'` or `'intersection'`. The optional [seam finish](seam-finishes.md) rounds or bevels the intersection between two supported cylinders or spheres. |
| `engine.filletPrism(points, radii, height)` | [Extrude a polygon with tangent arcs](fillet-prism.md) at selected concave or convex corners. |
| `engine.openShell(features, thickness, openings)` | [Open multiple faces](multi-shell.md) on one convex polyhedron and offset the remaining supports. |
| `engine.sew(faces, tolerance)` | [Join planar faces](sew.md) into an oriented solid. Open seams, ambiguous welds and intersecting shells are rejected. |
| `engine.curvePaths(features)`, `engine.curveDxf(features, index)` | Inspect world-space vertices or export a [3D curve](spatial-curves.md) by its zero-based feature index. |
| `engine.patchWires(features)` | Read world-space parameter lines and control net sizes (`nu`, `nv`) of active [linked surfaces](linked-surfaces.md), with zero-based feature indices. |
| `engine.sheetStep(features, index)` | Write one planar or spline sheet to an open STEP shell by zero-based feature index. |
| `engine.planarSheets(features)` | Get [bounded planar sheets](planar-sheet.md) and their areas. |
| `engine.obj`, `engine['3mf']`, `engine.glb`, `engine.stl` | Pass the current part to export its mesh as bytes. See [mesh exchange](mesh-exchange.md) for units. |
| `engine.importObj(bytes)`, `engine.import3mf(bytes)`, `engine.importGlb(bytes)`, `engine.importStl(bytes)` | Read a closed mesh as a native project. Use `readProject` on the returned JSON string. |
| `engine.importStep(bytes)` | Reconstruct an editable project from a supported [STEP part, flat assembly or open sheet](step-import.md). Pass the returned JSON string to `readProject`. |
| `engine.assemblyStep(project)`, `engine.importStepAssembly(bytes)` | Write or read a [STEP product tree](step-import.md#preserve-a-product-tree) with installed poses. The reader requires one supported solid per leaf. It returns project JSON with nested components. |
| `engine.step(part)`, `engine.facetedStep(part)` | Export the best available STEP representation or explicitly write the planar faces of the evaluated display boundary. |
| `engine.split(features, origin, normal)` | Two exportable faceted results, `negative` and `positive`. Pass world coordinates as objects with x, y and z. The positive side follows the normal. |
| `engine.splitAt(features, normal, percent)` | Same result with the position measured from the minimum to the maximum projection along the normal. Position must lie strictly between 0 and 100. |

Treat the returned buffers as read-only. Use the original evaluated part and the same engine for STEP. For an analytic part, the adapter retains an immutable snapshot of the input so later edits cannot change that export. Saving a project preserves the history needed to rebuild it.

[Geometry queries](geometry-queries.md) cover solid classification and nearest points, NURBS evaluation, derivatives, sampling and selected intersections. [Skin and sweep constructors](skin.md) return new control nets. [Trim regions](trim.md) support holes, plane cuts and Booleans in one chart. The API supports [faceted normal thickening](thicken.md) as well as [curved vector extrusions and sewn NURBS solids](patch-solids.md). The last two integrate the source geometry for volume, area and centroid and share edge curves between STEP faces. Arbitrary Booleans on trimmed spline solids remain unavailable.

## Import, export and verification

The [STEP reader](step-import.md) checks boundary ownership and reconstructs supported parts and assemblies. The [mesh readers](mesh-exchange.md) build shared edges, check vertex fans and intersections, and identify enclosed voids. Each can recover an editable [indexed solid](../kernel/cad/exchange/mesh/imported_stock.blood) from a closed polygonal boundary. Saved projects validate the boundary again on replay.

[Analytic STEP](../kernel/cad/exchange/step/analytic_step.blood) preserves circles and supported rotational surfaces. [Faceted STEP](../kernel/cad/exchange/step/step.blood) reconstructs connected planar faces with shared edges. Placed occurrences remain separate solids even if they overlap. [STL](../kernel/cad/exchange/mesh/stl_export.blood) validates the rounded binary32 vertices and face orientations before writing. [DXF](../kernel/cad/exchange/dxf/dxf_export.blood) exports the nominal 2D profile. A tube has two circles, and an ellipse stores its rotated major axis and radius ratio.

## Gallery source and tests

Open [catalog.blood](../kernel/gallery/catalog.blood) and search for a case title. Each `GalleryCase` defines its operation, request, camera and expected results. The compact JSON literals use the public request formats and [feature defaults](../kernel/cad/model/feature.blood). For example, `reference_hub` computes the expected volume of **Counterbored hub** from its dimensions.

The [Blood runner](../kernel/gallery/runner.blood) evaluates cases in batches so the browser can repaint between them. It checks [solid measurements and topology](../kernel/gallery/solids.blood), [surface construction](../kernel/gallery/gallery_shapes.blood), [trims and intersections](../kernel/gallery/gallery_intersections.blood) and [open sheets](../kernel/gallery/sheets.blood). A solid must write a complete STEP file with the expected number of closed shells and an STL with the expected facet count. Rejection cases check the operation's error code or the invalid trim geometry. When a preview shows the input to a rejected operation, the gallery disables downloads.

The [gallery interface](../ui/gallery.blood) owns the controls, filters, report, selection, orbit and download permissions. The browser forwards events, draws the supplied buffers and saves bytes. Blood regenerates downloads from the selected request. [Project serialization](../kernel/gallery/project.blood) preserves the original feature and placement inputs, including optional fields.

After installing the local compiler and fetching the UI dependencies, you can run the [CAM](../kernel/cam/) and [gallery](../kernel/gallery/tests.blood) tests directly from the repository root without launching a browser.

```sh
(cd kernel && ../.tools/bin/blood --slot bloodform-tests test cam)
(cd kernel && ../.tools/bin/blood --slot bloodform-tests test gallery)
(cd ui && ../.tools/bin/blood --slot bloodform-tests test gallery.blood)
```

Run `pnpm kernel` for all native kernel tests and the kernel build. Run `pnpm gallery` to rebuild both packages and the offline page. Run `pnpm verify` for the complete suite, including WebAssembly policy, file round trips and offline browser tests. Independent file reader validation is a separate check.

`pnpm run dev` runs the kernel tests before starting Vite. The kernel build allows 120 seconds per native test because some STEP and drawing cases take longer when run together. Set `BLOOD_TEST_TIMEOUT_MS` to override the limit in milliseconds. Direct `blood test` commands use the compiler default unless you specify a timeout.
