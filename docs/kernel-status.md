# BloodForm kernel coverage

This guide lists supported CAD operations, the gallery cases that exercise them and known limits. See [workbench feature coverage](coverage.md) for editor commands and [CAM simulation](manufacturing.md) for milling, turning and sheet cutting.

## What to try

Run `pnpm build` and open `dist/KernelGallery.html`. Filter by test group or use **Find a case**. Open the input for dimensions and operation order. In the workbench, load a downloaded project through **File → Open project**.

| Area | BloodForm cases | Limits of the current implementation |
| --- | --- | --- |
| Midsurfaces | Shear panel midsurface, Inclined diaphragm midsurface | [Extract midsurface](solid-midsurface.md) keeps the source solid and traces through openings on the middle sheet. The gallery STEP represents only the sheet. |
| Airfoils | Survey wing rib, Clocked stator vane | [Airfoil import](airfoil.md) scales and places normalized coordinate lists. Dense input has to fit the 96-corner sketch limit within the specified deviation. |
| History | Twin bearing saddles, Keyed register bed | [Copy, paste and move](history.md) remap internal references in build order. Cross-tab copies must include their own sources. |
| Booleans | Three-island die, Slotted keeper, Lens die from two parts, Asymmetric spherical caps | Exact circular intersections are limited to specific primitives and histories. [Combine parts](combine-parts.md) replays a saved tool independently. General intersections operate on planar partitions. On one spline surface, trim wires support union, cut and intersection. A general 3D Boolean between arbitrary trimmed curved bodies remains open. |
| Fillets and chamfers | [Mitered guide window, Graduated pocket corners](../kernel/gallery/extended_walls.blood), Opposed guide jaws, Relieved angle stop, Blended twin cam, Chamfered optical blank | [Polygon prisms](fillet-prism.md) support independent inside and outside corner radii, including moves, alignment, mirroring and uniform scale. [Rolling fillets and chamfers](seam-finishes.md) support two intersecting spheres or matching parallel cylinders. [Straight cut edges](../kernel/cad/features/finishes/cut_edges.blood) support unequal setbacks. Upright cut corners and blind floors also support faceted linear radius variation. General curved spines, patch networks and mixed corner setbacks remain open. |
| Shells and offsets | [Twin duct tray](../kernel/gallery/extended_walls.blood), Side-loading tray, Offset transition collar, Drafted chute, Hollow sphere | Wall offsets support selected convex solids, simple vertical prisms and round sections. [Shell and Hollow](shell.md) retain straight-sided through windows on a vertical prism. [Arched drive guard](thicken-sheet.md#curved-sheets) uses signed normal thickening on a linked sheet. The standalone kernel also accepts UV holes. [Inset canopy lining](linked-surfaces.md#offset-a-curved-sheet-or-reverse-its-normals) demonstrates exact normal reversal and fitted offsets checked at sample points. [Multi-face shell](multi-shell.md) opens selected supports of a convex planar solid. Topology-changing offsets and multi-sheet thickening remain open. |
| Surfaces and intersections | Two rings through a torus, Three crossings of a wave, Plane-cut aperture, Clipped diamond | [Automatic discovery and seeded tracing](geometry-queries.md#finding-patch-intersections-without-seeds) return sampled paths. Closely spaced branches can be missed. Polygonal UV trims retain their spline images in STEP. Tangency resolution and general curved parameter-space trims remain open. |
| Sweeps and lofts | Offset intake duct, Five-rib canopy, Semicircular return bend, Spatial channel sweep, Raised thread | [Loft through sketches](section-loft.md) joins parallel convex sections or a matched pair of concave sections. Open spline sheets support independent profiles, exact straight and selected circular sweeps and interpolated smooth rails. Solid path and screw sweeps use facets. [Curve mesh](linked-surfaces.md) interpolates three rows and three columns with matched midpoint crossings. Arbitrary guide networks and general smooth closed lofts remain open. |
| Repair and topology | Split seam, Repaired gap, Domed block, Hollow quadrant | Sewing accepts planar perimeters, matching four-sided patches and [trimmed spline panels](sew.md) with complete shared seams. Arbitrary damaged B-reps remain outside this workflow. |
| Sketch and history | Half-ring pull, Cam indexing template, Dogbone mortise, Contoured lever blank, Double-ended drive lug | [Path patterns](path-pattern.md) use both endpoints on open guides. [Open sketches](open-sketch.md) link lines, arcs and cubic guides to planes or points. [Linked sketches](sketch-tools.md) regenerate from earlier outlines. Trim and extension apply to corners. Distinct edges of one polygon can carry linked arcs and cubic Bézier curves. Tangent nose plate and Flared casting shoe use [arc radii and spline slopes](constraints.md#arc-radius-and-line-tangency) with tangency to adjacent straight edges. [SVG](svg.md) and DXF retain these curves. |
| Tangent construction | Pulley belt runs, Spline tangent rail, Roller against two rails, Triangular fixture gauge | [Tangent lines](line-tangents.md) follow planar sources. [Tangent circles](tangent-circles.md) require finite straight contacts. |
| Local edits | [Tapered corner stop](../kernel/gallery/extended_walls.blood), Stepped clamping jaw, Recessed magnetic catch, Tapered mold core, Sliding die shoe | [Split face and Draft faces](direct-face.md#split-face) preserve editable planar supports. Draft accepts a convex solid or one concave vertical prism without holes. |
| Reinforcement | Serpentine stiffener, Crossed web casting | [Web](web.md) grows straight or mitered walls from one or more open sketch guides, with signed depth or a linked end plane. |
| Volumes | Opposed fixture jaws, Cast locator insert | [Boundary fill](boundary-fill.md) resolves up to eight selected cells, including enclosed voids. |
| Forming | Tilted oval fairing, Indicator lens on a bezel, Opposed web beads, Refolded stamped rail | [Dome](dome.md) crowns use faceted sections. [Sheet bead](sheet-bead.md) applies a constant-gauge stamp and marks the flat DXF. |
| Routed sections | Mitered safety rail, Helical cooling line, Sinusoidal spring strip, Variable lead spiral | [Pipe](pipe.md) supports hollow and solid sections. [Equation curve](equation-curve.md) drives guide geometry from coordinate expressions. |
| Axis scaling | Oval exhaust sleeve, Inset tooling tray | [Scale by axis](construction.md#scale-by-axis) accepts separate multipliers about a shared center. Unequal factors switch curved bodies to faceted geometry. |
| Face and pattern edits | Twin-window latch keeper, Clocked hexagonal transition, Honeycomb service cover | [Press Pull, Transform face and Cell Grid](direct-face.md) operate on supported planar faces. Rigid cap transforms require a convex result. |
| Direct editing | [Sloped return rail](../kernel/gallery/extended_walls.blood), Offset right wall, Inclined replacement face, Healed edge chamfer | [Move and Replace](direct-face.md) retain edge connectivity on supported convex solids and concave vertical prisms. [Delete face](delete-face.md) needs a bounded convex result. |
| Face features | Cross-drilled slide, Reversible latch keeper, Triangular reinforcing rib, Engraved asset tag | [Holes and seats](face-drilling.md) follow a planar face. Parallel drillings on eligible stock retain cylindrical and conical supports. [Ribs](rib.md), [relief](relief.md) and [text](lettering.md) need a planar support and compatible surrounding material. |
| Molded features | [Monitor housing](../kernel/gallery/housing.blood), Sensor carrier posts, Stacking seal frame, Twin latch cradle, Three-point support disk | [Bosses, lips, snap fits and pads](molding.md) use planar supports. Independent boss walls on simple stock can retain exact surfaces. [Molded housing](molding.md#resize-a-housing) resizes a rim, four posts, two ribs and two catches on a rectangular floor. [Export checks](../tests/housing-rules.test.ts) measure the static clearances and [offline edits](../tests/housing-rules.spec.ts) exercise rule changes and rollback. |
| Threads | Lead screw journal, Left-hand adjuster sleeve | [Single-start 60° groove](thread.md) on a cylindrical shaft or bore. Uses a faceted helical cut. |
| Sketch links | Adjustable V locator, Projected ramp gauge, Gauge ring stop | [Project earlier sketch geometry](sketch-links.md) into the plane of a closed, straight-sided polyline. Up to 24 one-way relations including signed offsets, projected angles and finite tangent segments. [Explicit lengths and angles](parameters.md#units-in-expressions) drive the solver. |
| Surface corners | Rolled inlet rim, Conical seat bevel, Inlet contact trim, Restored arch | [Fillet, chamfer and trim](sheet-editing.md#round-a-joint) need matching full edges. Untrim restores the original support. |
| Surface shape | Smoothed arch panel, Raised diaphragm | [Fairing and point displacement](sheet-editing.md#reshape-an-interior) on one untrimmed surface, with edge locks through second order. |
| Structural members | Mitered equipment guard, Wraparound pump cradle | [Sharp-corner sections, per-leg STEP and CSV](weldments.md) on straight runs and [closed frames](weldments.md#closed-frames) with matching section orientation. |
| Vector sketch import | Imported cam shoe | [SVG reader](svg-import.md) for one supported shape. Multiple outlines and arbitrary Bézier handles remain unavailable. |
| Drawing views | Bushing seat layout | [Place and scale projected views](drawing.md#position-individual-views) with notes. The fit check uses conservative bounds. |
| Surface continuity | Raised fairing bridge, Reverse camber transition | [Blend, match and measure](linked-surfaces.md#connect-two-sheets) along a whole untrimmed edge. Sampling includes both sides of interior knot lines. |
| Surface development | Half-depth duct skin, Extended drip edge | Interpolate corresponding positions between two skins or [continue one boundary span](linked-surfaces.md#connect-two-sheets). |
| Folded stock | Inclined gauge rail | [Recover existing bends](sheet-metal.md#recover-existing-bends) from a cut-free channel with one or two parallel bends at a common radius. Verify both skins before unfolding. |
| Sheet conversion | Converted instrument bracket | [Recognize and bend a flat plate](sheet-metal.md#convert-a-flat-solid) with through openings. One bend or flange per opposed edge. |
| Joint dynamics | Damped guide carriage, Compound pendulum | [Joint dynamics](joint-dynamics.md) predicts a single free motion and exports the time history to CSV. Other coordinates stay fixed. |
| Sheet extensions | Four-ear mounting channel, Tabbed stiffener blank | [Sheet tab](sheet-tab.md) adds end tabs to a native channel, including their punch marks and cut outlines in the developed blank. |
| Joint limits | Swing arm stops | [Bracket the first detected stop](joint-limits.md) in each direction. The search can miss narrow contacts. |
| Sketch transitions | Four-span cam blank, Fairing rib | [Tangent direction and signed curvature](constraints.md#curvature-continuity) at joins between linked arcs and cubics. |
| Driven motion | Roller cam slide, Synchronized clamp | A [radial cam](cam-follower.md) drives one guided follower. A [motion link](motion-link.md) follows an earlier joint coordinate. |
| Sheet development | Staggered ventilation rail, Unfolded mounting rail, Refolded latch carrier | [Flat cuts and refolding](sheet-metal.md#cutting-the-flat-blank-before-refolding) require clearance from bend tangencies. |
| Datum planes and trimming | Upright drill template, Helical inspection shoe, Diagonal fixture half | [Align body](construction.md#align-a-part) maps a solid between two reference frames. A [path point or plane](spatial-curves.md#point-and-plane-along-a-path) uses an open guide. [Trim and split](trim-body.md) operate on a crossing plane, with independent histories after a split. |
| Assembly features | Articulated probe arm, Tilting inspection table, Rotary fixture nest | [Reach point](motion-mates.md#reach-point) solves position within limits. [As-built joint](as-built-joints.md) stores an offset pivot on an existing placement. |
| Plate joinery | Interlocking drain sled, Tabbed trestle rail, Router-cut instrument shelf | [Tab and slot and finger joints](plate-joints.md) require perpendicular plates with distinct sources and intact edges. |
| Assembly | Rack travel check, Inclined drill jig, Journal and thrust washers | [Embedded part snapshots](assembly-components.md) have separate geometry and materials. Repeated instances share a snapshot. [Joint sweep](motion-mates.md) checks interference only at sampled positions. Twin roller carriage nests rigid snapshots with local mates. [Four-bar crank rocker](four-bar.md) and [Offset slider crank](slider-crank.md) each solve a pair of passive links from a single drive. [Linked jack fixture](assembly-components.md#follow-an-open-tab) follows source edits in the current window. Interference reports compare groups and sum member overlaps. |
| Path flange | Double return cable tray, Folded drawer pull | A [converted plate](sheet-metal.md#path-flange) accepts up to 16 bends per side, with one common radius. |
| Sheet metal | Offset Z bracket, Slotted Z bracket, Hemmed rail with mounting lip | [Bend tables and developed DXF](sheet-metal.md) cover one web with up to four parallel bends including open hems and returns. Slots, rectangles and circular openings must pierce a single straight wall. |
| Drawings | Toleranced pin spacing, Slide rail drawing set, Sectioned guide block, Bridge drill schedule | [Hole tables](drawing.md#hole-tables) update from the part geometry.  [Orthographic DXF](drawing.md) supports three aligned views, edge visibility and optional overall dimensions on a part or assembly. Saved sheets regenerate with a title block. A single axis dimension can use bounds or two construction points, with upper and lower tolerances. Twin bushing section cuts an assembly and hatches its members separately. Pivot arm callouts demonstrates [diameter and radius dimensions](drawing.md#circular-dimensions). Locator seat details combines a section with a [magnified detail](drawing.md#detail-b). Overlapping cut regions are unsupported. Measurements follow the faceted boundary. |
| Configurations | Adjustable indexing jig, Configurable heat sink, Paired swing stops | [Named variations](configurations.md) store dimensions, sketch values, suppression, expressions and materials. Assembly configurations restore local placements and mate inputs. Each uses the same feature or instance references. |
| Profiles and sections | Inclined service bend, Imported indexing key, Twin port section | [DXF import](dxf-import.md) accepts a simple closed profile or an open guide. [Section properties](section-curves.md) use signed polygon integrals, including holes and separate regions. |
| Accessibility | Slotted inspection bridge, Recess with a narrow mouth | [Accessibility analysis](accessibility.md) identifies obstructions to a straight approach on a faceted solid. Tool and holder clearance need separate checks. |
| Repeated parts | Keyed tooling nests, Bushing rails and spare | [Find identical copies](identical-copies.md) compares oriented faceted boundaries up to a rigid motion. Different tessellations can prevent a match. |
| Inspection | Tapered die insert, Anticlastic panel, Balance beam with sliding weights | [Draft analysis](draft-analysis.md) measures local face angles on the faceted boundary. [Curvature analysis](curvature-analysis.md) evaluates open guides and linked sheets at a selected parameter. [Principal moments of inertia](inertia.md) uses solved member poses and per-source densities. Repeated moments have no unique direction. |
| Sheet exchange | Quarter duct liner, Twisted inspection hatch, Inclined access cover, Weighted canopy crown | [Read a planar or spline STEP sheet](step-import.md#open-sheets). Restore the underlying support, move an imported spline or [adjust one pole](sheet-editing.md#edit-a-control-point). |
| Guide offsets | Inset return rail | [Offset curve](open-sketch.md#offset-an-open-guide) preserves straight miters and arcs. Cubic offsets use a bounded polyline approximation. |
| IGES solids | IGES tooling bridge | [IGES](iges.md) opens primitive solids, planar boundaries with shared edges and closed collections of trimmed planes. Export writes a faceted boundary. |
| Measurement and exchange | Drilled plate pair, Arched window frame, Triangular port in a curved sheet | Sewn spline solids and vector extrusions with openings retain their supports in STEP. Measurements use surface integration on these paths. Inertia and STL use triangles. STEP includes supported solids and open sheets. [STEP import](step-import.md) recovers editable planar prisms with end openings, rounded extrusions, parallel drilling, countersinks and coaxial cylinders with supported bores. [Duplex valve station](step-import.md#preserve-a-product-tree) preserves a nested product tree. [Rotated window pair](step-import.md#repeated-products-with-rigid-placements) shows repeated placements of a shared source. [Revised saddle rail](compare-parts.md) measures changes relative to a history step. |

## Additional modeling cases

| Workflow | Editable cases | Checks |
| --- | --- | --- |
| Independent bodies and regions | Selective tooling plates, Twin aperture mask, Split fixture jaws, Mirrored locator set | [Targeted cuts and copy history](history.md#independent-copies), inner loops and [region selection](sketch-regions.md) |
| Motion | Six-bar crosshead, Narrow travel stop | [Coupled loops](four-bar.md) and [contact between samples](joint-limits.md) |
| Changing sections | Stepped corner adapter, Reducing miter elbow | [Matched sections](section-loft.md) and [reducer sweep](rails.md#reducer-sweep) |
| Fabrication | Relieved hinge rail, Coped column tie, Inclined gauge rail | [Cross-bend cuts](bend-reliefs.md), [individual stock](weldments.md#end-copes) and [recovered bends](sheet-metal.md#recover-existing-bends) |
| Local edits | Mitered guide window, Twin duct tray, Tapered corner stop, Sloped return rail, Graduated pocket corners | [Edge, wall and face checks](../tests/extended-walls.test.ts) and [repeated STEP import](../kernel/cad/exchange/step/step_capacity_tests.blood) |
| Bounded surfaces | Parabolic wedge, Sight port canopy | [Join adjacent trims](trim.md), [sew panels](sew.md) and [check continuity](../tests/trimmed-sew.test.ts) |
| Molded features | Monitor housing | [Fit walls, ribs, latches and four bored posts](molding.md#resize-a-housing) |
| Exchange | IGES sensor hood, Twin gauge stand | [Rational spline panels with ports](iges.md) and [named 3MF component hierarchies](mesh-exchange.md#named-3mf-assemblies) |
| Projected constraints | Projected ramp gauge, Gauge ring stop | [Signed offsets and tangency](sketch-links.md), [dimensioned expressions](parameters.md) |

## Solid fillet continuity

The [Fillet continuity study](../kernel/gallery/fillet_continuity.blood) uses a 64 × 48 mm block. In Top view the upper left corner is G1, the lower left G2 and the lower right G3. The upper right stays sharp. Each blend reaches both sides 16 mm from the original corner.

Blood uses a circular section for G1. The [higher-order sections](../kernel/cad/features/finishes/fillet_section.blood) follow the unit superellipse `xⁿ + yⁿ = 1` in the first quadrant. With `n = 3`, the normal departure from each tangent starts with a cubic term, so the cross-section curvature goes to zero at the contact. With `n = 4`, its rate of change also goes to zero. The kernel maps the endpoints to the same tangent points as the equivalent circular fillet, including on angled faces and edges with a linearly varying radius.

Continuity describes each profile where it meets its supports. Separate intersecting blends can still meet at a miter. Blood samples the profiles for solid evaluation, measurements and STEP output. The [export tests](../tests/fillet-export.test.ts) check that higher-order rounds retain their sampled boundaries through STEP and do not acquire circular or toroidal measurements. Dense files can exceed the STEP reader’s limits, for example a tube with all four rims rounded. Save the native project to keep the editable profiles.

## Verification snapshot for 469 cases

The [compiled gallery](../tests/gallery.test.ts) covers 361 solids, 62 open sheets, 10 inspection surfaces and 36 expected refusals. It offers 333 editable projects, including 45 assemblies.

## Verification snapshot for 468 cases

The [compiled gallery](../tests/gallery.test.ts) covers 360 solids, 62 open sheets, 10 inspection surfaces and 36 expected refusals. It offers 332 editable projects, including 45 assemblies.

Two [Offset Edge examples](../kernel/gallery/offset_edge.blood) use [Press Pull](direct-face.md#press-pull) on the new faces. The tests reopen the native projects and import their STEP and IGES exports. Each rebuild must preserve the volume and produce one closed shell with Euler characteristic 2.

| Example | Edit | Volume |
| --- | --- | --- |
| Raised seal tray | Offset all four top edges by 4 mm and raise the rim by 3 mm. The 72 × 40 mm seat stays at its original height. | 25,920 mm³ |
| Overhanging wear rail | Offset one long edge by 4 mm on both faces. Raise the top strip by 2 mm and extend the side strip by 3 mm. | 26,240 mm³ |

## Verification snapshot for 466 cases

The [workflow checklist](workflows.md) links each operation to its supported inputs, limits and tests. The first 443 cases retained their order, names and outcomes. The one changed check describes the new **Mounting fit** sheet in **Bridge drill schedule**. Removing that sheet for comparison left all 307 original project records unchanged.

| Evidence | Result |
| --- | --- |
| Gallery | 358 solids, 62 open sheets, 10 inspection surfaces and 36 specific expected refusals |
| Native files | All 330 editable projects reopened offline, including 45 assemblies |
| STEP | An independent reader checked 358 solids and 62 sheets. The five faces of **Parabolic wedge** enclose 120 mm³. |
| STL | The 358 files contain 1,319,734 finite triangles. Each directed edge has a matching reverse edge. |
| IGES | An independent reader validated all 358 solid exports. The 337 earlier files match byte for byte apart from the updated start record and two dates. |
| OBJ, GLB and 3MF | 355 models per format, 1,307,270 triangles per format. All 1,002 previous files matched exactly. **Inclined drill jig**, **Duplex valve station** and **Slider interference** still have ambiguous contacts. |
| URDF | An independent reader checked 40 gallery packages. Five assemblies outside the supported joint and placement rules returned the expected error. |

The [drawing checks](workflows.md#drawings) cover templates, sheet layout, PDF, SVG, PNG and print. The reopened **Slide rail drawing set** produced two pages in order, A3 followed by Letter, in both the exported PDF and browser print preview.

## Verification snapshot for 443 cases

The compiled gallery produced 337 solids, 60 open faces with STEP files and 10 inspection-only surfaces. The other 36 inputs returned the expected rejection. Offline Chrome opened and saved all 307 editable projects, including 42 assemblies and 27 editable sheet examples. Each round trip preserved the full project, including embedded components, placement data and configuration overrides.

An independent STEP reader reopened all 337 solid files, checked shape validity and compared solid count, volume, surface area and centroid to the Blood results. The tolerances were 10⁻⁸ relative for volume and area and 10⁻⁷ mm for the centroid. The area check on six spline solids used high-order quadrature over the reloaded spline faces. The reader’s default area calculation was insufficient on those faces. All 60 sheet files reopened as a single valid open shell with one face, the expected wire and edge counts, and no solid.

For very thin stock far from the origin, prefer STEP. In one test a 0.01 mm sheet 5,000 mm from the origin had a 2.34% volume discrepancy after binary STL rounding. The STEP boundary retained the modeled volume.

The binary STL check found 1,278,054 triangles with finite coordinates and opposite directed edge pairs. These results cover the tested files. They cannot establish a global tessellation tolerance or rule out every self-intersection.

The [STL reader](stl-import.md) reopened 334 of 337 solids, including all 15 files larger than 1 MB. The rebuilt measurements agreed with the stored triangles to within 3 × 10⁻¹⁴ relative for volume and area and 2 × 10⁻¹² mm for centroid coordinates. Three files contain overlapping material. **Slider interference** models a deliberate clash. In **Duplex valve station** and **Inclined drill jig**, binary32 rounding moves touching surfaces into each other. Use STEP or the editable project for those assemblies.

In [OBJ, binary glTF and 3MF](mesh-exchange.md), 334 of 337 models completed export, import, save and rebuild with the same shell, void and Euler counts in each format. The same three assemblies have intersecting or ambiguous contacts. The 3MF writer refuses them on export. OBJ and GLB can store them as triangle sets, but the solid reader rejects them. An independent package and XML check found identical coordinates and winding in 1,265,590 triangles across the 334 paired 3MF and OBJ files. The largest relative volume difference against the gallery mesh was below 1.1 × 10⁻¹³ for OBJ and 4.1 × 10⁻⁷ for GLB.

The [IGES check](iges.md) exported and reopened all 337 solid examples twice. Both passes preserved shell, void and Euler counts, volume, area and centroid within the test tolerances. A separate reader verified the closed shapes and compared the volume, area and centroid against the source mesh. It used adaptive integration for volume and centroid. A second check covered 216 placements of the six supported solid entities, including reflected axes, different scales and rotated coordinate frames. The largest relative volume error for those placements was below 3 × 10⁻¹⁵. The largest gallery file was 27,783,000 bytes. An offline browser reopened this file and saved the rounded scoop in a 626,802-byte native project.

The [bearing housing test](../tests/mesh-exchange.test.ts) checks all vertex coordinates and the 44,062-triangle count across the three formats, then resizes the saved model. The [offline checks](../tests/mesh-exchange.spec.ts) open each format, edit the recovered depth, reject a damaged selection and save the edit after reloading.

The IGES update left all 442 previous gallery reports and 306 editable projects unchanged. Offline screenshots of Home, Model, Assemble and Extrude at widths of 1,366 and 2,312 pixels matched the earlier build. In a separate history check, copying 298 nonempty part histories into a blank project preserved all 1,028 feature rows. Moving each complete history back to its original position left the saved project unchanged.

Independent checks covered 180 [face edits](direct-face.md) and 88 [plate joints](plate-joints.md) with STEP and STL outputs. Another 224 placements of relieved joints preserved their face counts after moving close to the workspace limits. Binary STL export rejects opposing faces whose gap would disappear when coordinates are rounded. The check covers overlapping faces that become coplanar. It is not a general mesh intersection test.

Further checks compared STEP and STL exports for 160 [face splits](direct-face.md#split-face), 144 [drafts](direct-face.md#draft-faces), 128 [axis scales](construction.md#scale-by-axis) and 86 [webs](web.md). Of 288 [path flange](sheet-metal.md#path-flange) inputs, 183 built and 105 were rejected. An additional 888 flange cut placements tested clearance to [sheet beads](sheet-bead.md) before developing the blank.

An independent reader checked 144 [history translations](history.md) on three principal planes and 96 [airfoil imports](airfoil.md). It also checked 28 [midsurface sheets](solid-midsurface.md). Tests for [sheet tabs](sheet-tab.md) covered 52 STEP/STL pairs and 51 developed DXFs. [Joint response](joint-dynamics.md) tests compared 40 slide motions and 20 pendulum motions to independent solutions. Maximum discrepancies were below 2 × 10⁻¹⁰ mm for travel and 0.0007° for spin.

The [accessibility](accessibility.md) checks compared 660 pairs of opposite tool directions. The maximum discrepancy between the two projected areas was below 5.1 × 10⁻¹² mm². Independent STL measurements checked 80 silhouettes within 0.014% and 70 sample obstruction distances within 0.0001 mm.

For [adjoining pockets](step-import.md#adjoining-blind-pockets), 144 tilted parts with three cuts on either end of the stock retained their expected volume and area after STEP export and import. The largest differences from the calculated values were below 2.4 × 10⁻¹¹ mm³ and 6.4 × 10⁻¹² mm² respectively.

The [workbench reader](step-import.md) reopened all 337 solid STEP files and all 42 structured assembly STEP exports. The [gallery tests](../tests/gallery.test.ts) save, rebuild, re-export and open each project again, comparing shell and void counts, Euler characteristic, volume, surface area and centroid on both passes. All 60 single-face STEP sheets also reopened, exported and imported again with the same topology counts. An independent reader checked the 42 structured assemblies as well. STEP preserves supported geometry and placements. Use the native project for original sketch constraints and mates.

Additional STEP checks covered 144 translated and rotated lofts, drafts and sweeps, 132 placements of posts and connected extrusions, 252 placements of high-sided profiles, 198 assembly placements and 68 reordered faceted parts. Tests of the first three groups rejected 720, 271 and 105 damaged files respectively. The faceted reader rejected 82 broken boundaries.

The curved cases included 120 sharp and 120 finished cylinder pairs, 80 spheres and tori and 24 blocks with rounded edges. A separate check altered the supports, trimming edges, senses or vertices of the rounded block in 2,284 ways. Each damaged boundary failed to import. The six [spline solids](step-import.md#sewn-spline-solids) also rebuilt after reversing the order of faces, with unchanged measurements.

The [sheet reader](step-import.md#open-sheets) passed 318 spline exchanges covering original and independently rewritten STEP files, reversed normals and unit changes. The largest sampled edge difference was below 1.2 × 10⁻¹⁰ mm. Separate checks compared 180 planar exchanges, including slots, ellipses and tilted rounded covers. A broken-reference test rejected all 492 dangling links in four sheet files.

In fabrication tests an independent reader accepted 320 closed-frame STEP files, including the individual pieces. The 45 complete frames also had closed STL boundaries. A DXF audit checked 98 hole table rows on 25 sheets. The offset guide checks sampled 326 cubic offsets at 326,000 points in total. The largest sampled deviation was 0.04625 mm.

An independent reader validated 423 STEP faces from 141 [surface corner](sheet-editing.md) cases, including both trimmed supports. The largest sampled gap on twisted trim wires was 0.000647 mm, below the 0.001 mm trim tolerance. Another 92 edits tested Fair and Morph, including chained edits and locked edges on rational surfaces.

A separate check reopened 59 [structural member](weldments.md) STEP files and compared stock lengths for 39 blanks. The [view layout](drawing.md#position-individual-views) check reproduced 72 default DXF exports byte for byte. Tests of [SVG import](svg-import.md) covered nine scales and checked the resulting SVG, DXF, STL and STEP output with independent readers.

A separate test opened 623 generated spline sheets with an independent STEP reader, saved them with its writer and reopened each as one valid face. The inputs included 406 rational surfaces and all nine pairs of continuity orders for a two-sided blend. The [seam comparison](../kernel/cad/topology/continuity.blood) checked 884 joins at 38,335 positions. At the requested continuity orders, the largest sampled differences were below 10⁻¹² mm in position, 10⁻¹⁰ degrees in normal angle and 10⁻¹² mm⁻¹ in normal curvature. These figures describe the test inputs and sample locations.

A separate STEP check covered 126 rotated parts with molded features. For the 36 analytic carriers, three successive export and import cycles recovered 162 individual posts across 108 imports. Another test opened a mixed carrier with the face list in reverse order. The volume, area and centroid stayed within 10⁻⁶ of the source values. The [thread checks](../tests/thread.test.ts) cover handedness, fractional turns, shoulder clearance and thin walls. An independent reader checked 12 threaded STEP files and 14 closed STL meshes.

The [refolded carrier](sheet-metal.md#cutting-the-flat-blank-before-refolding) retained the positions of all five openings and both bend stations in DXF. A separate set covered 36 placements and bend angles. One independent profile check compared derivatives on both sides of nine exported [curvature joins](constraints.md#curvature-continuity).

The roller cam check compared 25,000 placements against independent calculations. Ten exported poses each contained eight valid solids. The supplied profile and roller dimensions drive the joint. Contact between the displayed facets can differ from the calculated curve. The clamp check compared 181 input angles and five exported poses, each with six solids.

Independent calculations checked 672 draft reports, 882 curvature evaluations and 497 inertia cases. An additional set of 4,008 comparisons with analytic cuboids covered slender members, mixed densities, rigid placements and part rotations. A rotation sweep checked that principal moments stayed in increasing order for 17,496 placements with repeated moments. See [inertia precision](inertia.md#calculation-and-precision) for the limits on very slender parts.

An independent STEP reader checked 97 structured assembly exports and 144 tilted machined parts. The latter set included 48 each of countersunk, drilled and rounded parts. A separate set of 170 round trips exercised turned stock with opposing blind bores. The [Double-ended bearing cup](step-import.md#supported-input) kept its 4 mm web.

The linkage check compared 1,000 tilted poses per mechanism to independent calculations and checked 12 STEP exports per mechanism. The joint sweep fixture reported its first overlap at sample 8 of 11. An independent reader checked the four separate STEP solids. The upright drill template retained its four bores, and the two mirrored guide jaws retained sixteen exact cylindrical walls.

An independent check of 108 loft STEP files covered different numbers of corners, rotations and principal planes. An additional audit covered 270 STEP files with holes, countersinks, counterbores and thickened sheets. It checked face orientation, transforms and later cuts, including 1,344 independent point classifications at the bores and seats.

A separate DXF reader audited an exported three-view drawing of the **Tooling bridge** assembly at 0.5 scale. Regenerating the dimensions preserved the true width of 80 mm, depth of 28 mm and height of 31 mm. Additional checks covered 270 bend rows across 180 channels and 88 openings in eight developed blanks. A reader also verified the dimensions, border and title positions on 24 DXFs with three paper sizes, four scales and dimensions enabled or disabled. Section tests checked hatch boundaries around openings and islands. Tests of magnified details compared 2,340 clipped segments in 302 DXF files to the corresponding lines in their parent views.

## Earlier verification snapshot

The offline BloodForm gallery evaluated 217 inputs. It produced 140 solids and 43 surface results. The other 34 inputs returned their expected diagnostics. All 83 downloadable projects reopened in offline Chrome and retained their feature and placement data after saving.

A separate trim test exercised the three Boolean operations on all ordered pairs of rectangles from a 3 × 3 grid on a curved support. All 3,824 regular results agreed with the expected parameter areas. The other 64 unions correctly refused a connection through a single point.

An independent STEP reader checked all 140 solid files for valid boundaries, solid count, volume and area within 10⁻⁸ relative error, and centroid within 10⁻⁷ mm. For the six integrated spline solids the area check used high-order numerical quadrature of the reopened STEP surfaces and their bounds. The reader's aggregate area routine alone was inaccurate on some curved faces. Each of 33 exported sheets imported as one open shell with one face, the expected wires and edges, and no solid. A separate binary STL check found matching opposite edge uses and finite coordinates across 631,708 triangles. These checks apply to the tested files. They do not establish a global tessellation tolerance or cover all possible self-intersections.

## How to check the results

- `pnpm verify` builds both Blood packages, checks the WebAssembly imports, runs native and compiled tests and exercises the offline workbench and gallery.
- [Blood gallery cases](../kernel/gallery/catalog.blood) exercise the same compiled kernel as the editor. Each completed solid must produce STEP and STL with the expected shell and facet counts. Reference dimensions, point distances and topology checks depend on the case. Expected rejections require the correct diagnostic.
- **Analytic solids** identifies results whose measurements and STEP come from supported analytic surfaces. **NURBS solids** selects measured spline bodies that preserve their original supports in STEP. The viewport always displays triangles. **Faceted solids** identifies results whose triangles define the boundary used for measurement. **Surfaces** includes open and periodic patches. Only eligible open faces offer STEP.

See [editor coverage](coverage.md), [kernel evaluation](kernel.md), [queries](geometry-queries.md), [shells](shell.md), [sewing](sew.md), [sweeps](rails.md), [skin and rail surfaces](skin.md), [trims](trim.md), [sheet thickening](thicken.md) and [spline solids](patch-solids.md).
