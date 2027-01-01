# Editable STEP import

Use **File → Import model…** or drop a `.step` or `.stp` file onto the workbench to open it under its filename. **File → Open project** and **Home → Open** still use **Imported part** for a standalone solid. Double-click a recovered feature to change it, then save as a `.bloodform` project. If the file is unsupported the current project stays open. See [file limits](#file-limits) for large parts and assemblies.

Try **Angled locating key** and **Stepped gauge plate** in the gallery. Choose **Save STEP**, then open that file in the workbench. The gauge has two through windows and two opposing blind pockets. Increase its thickness to check that the top pocket follows the extruded end.

Try **Inclined spindle bush** to import a rotated spindle with a through bore and recessed seat. Double-click a circular sketch to change a diameter, or edit its extrusion to adjust the height.

## Recovered features

| Try this gallery STEP | What you can edit |
| --- | --- |
| **Offset reducer** or **Angled sweep** | The [transition reader](../kernel/cad/exchange/step/step_transition.blood) checks the end profiles and matching sides. Edit the recovered sweep or loft in the sketch frame. A compatible draft keeps its angle. |
| **Damped guide carriage** or **Compound pendulum** | The [connected extrusion reader](../kernel/cad/exchange/step/step_stack.blood) identifies raised features, lower pockets and posts joining plates. Each level must reproduce its walls and openings. |
| **Three-way corner blends** | Edit the block dimensions and the [common fillet radius](../kernel/cad/exchange/step/step_blended_box.blood). The 12 quarter cylinders and eight spherical corners must meet the six planes tangentially. |
| **Domed block** or **Arched window frame** | Inspect the [linked spline panels](#sewn-spline-solids), their control nets and any supported openings. |
| **Four rounded rims** or **Direct bushing** | A cylinder or tube with separate [rim features](../kernel/cad/exchange/step/step_rim.blood). Edit one outer or bore fillet or 45° chamfer. The other end keeps its setback. |
| **Sealed frustum** or **Hollow sphere** | A supported [coaxial cavity](../kernel/cad/exchange/step/step_void.blood) or [concentric spherical wall](../kernel/cad/exchange/step/step_periodic.blood) recovers its wall thickness. Enclosed rectangular cuts can retain offsets and rotation. |
| **Rolling fillet between drums** or **Soft lens edge** | Supported cylinder and sphere intersections, unions and cuts can recover their operands. A finished seam uses [Combine](../kernel/cad/exchange/step/step_finished_pair.blood) with its round or bevel. |
| **Offset survey marker** or **Raised thread** | When the faces do not identify a supported history, [Imported solid](stl-import.md#what-stays-editable) preserves the planar boundary. Resize or move the stock and select connected planar faces for later features. A faceted screw keeps its geometry without acquiring a pitch parameter. |

The recovered history is one construction that fits the file. The sender's feature names, design intent and constraints are generally absent. Keep the native project for those details. The reader rejects unsupported curved faces instead of replacing them with guessed flat walls.

## Sewn spline solids

Open **Arched window frame** as STEP. The tree lists the original surfaces followed by **Sew surfaces**. Double-click that feature to inspect the linked panels. Saving as a project retains each control net, its weights and the trim loops. Exporting to STEP keeps the spline supports. Volume, area and centroid come from surface integration. STL and inertia use triangles.

The [spline reader](../kernel/cad/exchange/step/step_patch_solid.blood) accepts a closed shell of 4 to 32 outward-oriented spline faces and up to 4,096 source poles. The reader supports complete rectangular patches, translated trimmed skins with ruled walls and [independently bounded spline panels](sew.md#closed-spline-shells) with recoverable UV line segments. Each edge needs two opposite uses on distinct faces. A gap, a broken trim or a mixture of analytic and spline supports fails this import. [Rebuild tests](../tests/step-patch-solid.test.ts) include changing an interior pole and displacing a shared seam.

## Adjoining blind pockets

Save **Keyed tooling nests** as a project from the gallery. Open the project, use **Export STEP assembly**, then use **Open STEP assembly** on the result. The socket and its narrower keyway share one opening. Open the nest in Part Studio and edit the 3 mm keyway depth. The 4 mm socket keeps its own sketch and depth.

The [pocket reader](../kernel/cad/exchange/step/step_pockets.blood) can recover adjoining levels when each floor has a single flat outline parallel to the stock end and at least one floor vertex projects onto an edge of the opening. This includes a step in the middle of a rectangular opening. Each proposal must reproduce the entire supplied boundary, including the vertical walls between levels. Parts with adjoining levels are limited to 16 total cuts. A ledge that completely surrounds a deeper pocket falls outside this case.

## Open sheets

Save **Quarter duct liner** as STEP in the gallery and open the file with **File → Open project**. The imported sheet has a 24 mm radius and a 36 mm height. Double-click **Imported surface** to translate the entire control net. Use **/** to find [Edit surface pole](sheet-editing.md#edit-a-control-point), **Offset surface**, **Trim sheet** or **Thicken surface**. Select a surface row and run **Export surface STEP** to save just that face.

For a cut boundary, try **Twisted inspection hatch**. Opening its STEP retains the diamond opening. Translate the face to move the opening with it. **Untrim surface** adds the complete support as a separate row. A later pole edit can use that row.

**Inclined access cover** opens with a coordinate system, sketch and planar surface. Edit the sketch dimensions and corner radius, or edit the surface to offset or extend it. The reader supports one simple straight-sided outline, circles and ellipses with a shared conic, and supported tangential four-corner rounds and capsules. Multiple boundaries on an analytic plane and arbitrary line and arc chains remain unsupported.

### What the reader checks

- One shell-based surface model must identify one open shell with one face. Mixed solids and sheets, disconnected sheets and multiple faces require separate files.
- The [spline reader](../kernel/cad/exchange/step/step_spline.blood) reconstructs clamped polynomial and positive-weight rational B-splines. It transposes STEP columns into rows with U varying fastest and normalizes each knot domain to 0–1. Degree is limited to 1–12, with up to 256 control points per axis and 4,096 in the net. The regularity and tessellation limits of [sheet export](../kernel/cad/exchange/step/patch_step.blood) also apply.
- A [full boundary](../kernel/cad/exchange/step/step_sheet.blood) needs four connected edges that agree with the four boundary curves. Where the STEP supplies a supported parameter-space curve, the reader checks it against the same edge on the same face. A reversed face reverses the U direction to preserve the outward normal.
- For [trims](../kernel/cad/exchange/step/step_sheet_trim.blood), the reader projects the edge endpoints to the patch and reconstructs straight segments in its parameter domain. Their images in 3D may be curved. The complete lifted splines must agree with the file’s degrees, normalized knots, poles and relative weights. The reader accepts one outer boundary and up to 15 disjoint holes, with up to 192 segments total. It rejects folds, intersecting wires, ambiguous exteriors and unsupported edge representations. A geometrically equivalent curve encoded with a different degree or additional knots may also be rejected.
- The tests cover [round trips and invalid inputs](../tests/step-sheet.test.ts) and [editing offline](../tests/step-sheet.spec.ts).

## Machined parts

Save the gallery STEP file, open it in BloodForm and double-click a recovered feature.

- **Manifold drill pattern** has two through holes, two wider seats and two blind ports. The [drilling reader](../kernel/cad/exchange/step/step_drilled.blood) recovers a rectangular block or round blank with parallel, nonintersecting bores. The holes can enter from either end. A stepped bore becomes a series of circular cuts, starting with the smallest diameter. Each cut must be reachable from one end. The installed orientation follows the cuts in the history.
- **Flush sensor wheel** includes [countersinks](face-drilling.md) from opposite faces. Change **Included angle** to edit a seat. The [conical reader](../kernel/cad/exchange/step/step_seat.blood) checks the source slope, wall orientations, straight generators and shared pilot rim. Each supported seat meets one straight pilot and opens at the stock surface. A straight pilot can be blind or through.
- **Sensor carrier posts** recovers [molded bosses](molding.md) with a floor at the stock face. Both walls must be straight or have equal and opposite draft and share the same end planes. The reader verifies opposite half walls, cap loops, volume and area. Each post receives local dimensions. A STEP file has no shared plastic rule.
- **Radiused fork lug** reopens as a closed polyline and an extrusion with [Corner radii](fillet-prism.md). The [rounded prism reader](../kernel/cad/exchange/step/step_rounded.blood) intersects adjacent tangents to recover each original vertex, including concave corners, then regenerates the lines and arcs and compares both caps and every side. This requires a single unbroken outside profile with straight segments between rounds, no holes and at most 96 polygon corners. Arcs must be shorter than a semicircle.

Check [boss round trips](../tests/molding.test.ts), [drilling tests](../tests/step-drilled.test.ts), [rounded profiles](../tests/step-rounded.test.ts) and [offline editing](../tests/step-machining.spec.ts).

## Editable assemblies

Try **Inclined drill jig** in the gallery. Choose **Save STEP** and open the file. BloodForm opens **Imported assembly** in Assemble mode. Each of the three solids has a separate editable part history, even though the two guide bushes have identical dimensions.

1. Select **Component 1 <1>** and run **Open component in Part Studio** from Search.
2. Change the plate extrusion or the chip window. Return to the **Imported assembly** tab and select the same component.
3. Run **Update component from tab**, choose the changed part and click **Update all**. Save a `.bloodform` project to keep the component histories.

Each imported part rotates about its volume centroid. When no supported material is assigned, BloodForm uses Aluminum. It keeps distinct source solids separate even if they coincide.

### Flat multi-solid files

A flat file can contain 2–32 solids directly in one `ADVANCED_BREP_SHAPE_REPRESENTATION` or `FACETED_BREP_SHAPE_REPRESENTATION`. Each solid needs its own closed shell and faces. The importer numbers components in representation order. It recovers the original orientation in the sketch or coordinate system, so each instance starts with a translation and zero additional rotation.

### Repeated products with rigid placements

Choose **Rotated window pair** in the Exchange gallery. Download its STEP file and open it in the workbench. The file stores one window block and two placements. **Bill of materials** shows one row with quantity 2. Open either occurrence in Part Studio, change the opening and use **Update component from tab** to revise both copies. Moving either instance still leaves the other in place.

The [product reader](../kernel/cad/exchange/step/step_products.blood) follows explicit relationships. A product with a single supported solid becomes one editable source. A product with children supplies their placement frames. With **Open project**, the importer combines nested rotations and offsets into independent world placements and keeps all references to the same source together. For the assembly tree, use **Open STEP assembly**. The regular STEP export writes installed solids in shared model coordinates.

The following requirements apply to product files.

- The product graph needs a single root. Every `NEXT_ASSEMBLY_USAGE_OCCURRENCE` needs a matching `PRODUCT_DEFINITION_SHAPE` and `CONTEXT_DEPENDENT_SHAPE_REPRESENTATION`.
- The complex relationship identifies the child representation first and the parent second. Its `REPRESENTATION_RELATIONSHIP_WITH_TRANSFORMATION` uses an `ITEM_DEFINED_TRANSFORMATION` with explicit `AXIS2_PLACEMENT_3D` frames. Both source and destination can have a rigid rotation and translation. The reader composes the destination with the inverse of the source frame before positioning the local centroid.
- The leaf representation may contain the solid directly or use a `SHAPE_REPRESENTATION_RELATIONSHIP` to a separate B-rep representation. All 3D contexts must use the same SI length scale.
- The limits are 64 product definitions, 128 uses, 128 expanded nodes, 32 source solids and 32 installed part occurrences. Cycles, disconnected roots, unresolved or ambiguous links, unsupported members and mapped items reject the whole import. The recovered project must fit in 1 MB.

See the [product tests](../tests/step-occurrences.test.ts) and [offline edit and reopen test](../tests/step-occurrences.spec.ts).

### Preserve a product tree

1. Download **Duplex valve station** as STEP from the Exchange gallery. Press **/** and choose **Open STEP assembly**. The two instances share the same manifold source.
2. Select a manifold, then search for **Open subassembly**. Each manifold contains one base and two copies of the same collar. Open the collar in a Part Studio to edit it. Use **Update component from tab** at each level to propagate the change.
3. In Assemble, use **Export STEP assembly**. This writes an AP214 product for each active source in a local component library, including **Part 1** when used. Repeated rows reference one definition. Each instance has its own solved rigid placement. Suppressed rows and unused components are omitted.

The [structured reader](../kernel/cad/exchange/step/step_tree.blood) preserves up to four levels of embedded subassemblies and shares components within a parent. If a source is used by two different parent definitions, each gets its own copy. A child datum may be displaced or rotated. The reader maps it onto the destination frame before placing the part's centroid. The ordinary flat import applies the same datum mapping and retains root and leaf product names while flattening the occurrences. The root and component names come from the PRODUCT names when available. Unsupported, blank or oversized labels receive generated names.

The [structured writer](../kernel/cad/exchange/step/step_install.blood) attaches a MATERIAL_DESIGNATION to each active product definition. Both import routes recover Aluminum, Steel, Brass and Graphite by definition reference. Older files without a designation and unrecognized material labels use the existing Aluminum default. Check the assigned material before relying on a mass report. Conflicting assignments, invalid targets and broken references fail import.

Try **Twin roller carriage** in the gallery. Use **Export STEP assembly** and reopen via **Open STEP assembly** for the shared truck or **Open** for all seven placements. The aluminum deck and steel bolsters both have a product named **Part 1**. Their material assignments remain distinct. With four brass rollers the model weighs 125.6797 g and the center of mass is 11.4076 mm above the origin. See the [mass and placement checks](../tests/step-material.test.ts) and [offline material edit](../tests/step-material.spec.ts).

Reopening requires an explicit product tree with supported geometry and the [assembly limits](assembly-components.md#limits). A product with multiple solids needs the body labels described below. The rebuilt project must fit in 1 MB, including UTF-8 names and expanded feature fields. Save a `.bloodform` project for native features, constraints and configurations.

See [product tree tests](../tests/structured-step.test.ts) and the [offline import and export workflow](../tests/structured-step.spec.ts).

## Supported input

- An [open sheet](#open-sheets) with a supported analytic plane or clamped spline surface.
- A straight prism with simple polygonal end profiles and planar walls. The profile may be concave. The file can contain a faceted B-rep with polygon loops or a manifold solid with planar faces and straight edges.
- A coaxial turned part with cylindrical walls and flat circular or annular ends and shoulders. Each cylindrical wall needs two matching half-cylinder faces. Supported bores include straight through holes, blind holes and stepped seats. **Double-ended bearing cup** demonstrates two independent coaxial blind bores separated by a solid web. The sockets must open at opposite stock ends. This case is limited to centered bores on turned stock. A rotated axis is allowed. The boundary can contain up to 128 faces.
- A single SI length unit in meters, centimeters, millimeters or micrometers. The kernel converts coordinates to millimeters.
- Conical seats and drafted bosses require one consistent [plane angle unit](../kernel/cad/exchange/step/step_angle.blood) in the shape contexts. The reader accepts radians, milliradians, microradians and direct conversion factors to those units, including degrees. The assigned measure sets the angle. A missing, conflicting or unsupported assignment prevents import.
- For planar walls, pockets and through openings must follow the extrusion direction to reopen as sketch cuts. A face with openings must identify the outer loop. A profile can retain up to 768 corners after removing collinear splits. Interactive sketch constraints keep their own 96-point limit.
- The [machined parts](#machined-parts) above, including tilted stock. Holes must share one drilling direction up to reversal. The circular rims of each bore are two semicircular edges.
- A single data section with model coordinates. Intersecting or oblique drillings, arbitrary conical transitions, scaled or reflected placements, multi-face open shells and arbitrary B-reps are outside this importer. The original construction sequence, tolerances and manufacturing annotations cannot be recovered from these boundaries. Material recovery requires product metadata.

## File limits

The [record reader](../kernel/cad/exchange/step/step_records.blood) checks both the file size and the actual geometry. A valid recovered project must fit in 1 MB.

| Input | Limits |
| --- | --- |
| Ordinary part or sheet | 1 MB and 9,999 entity records. [Dense aperture arrays](#dense-aperture-arrays) allow 23,999 records. |
| Assemblies and detailed boundaries | Up to 3 MB and 60,000 records. Assembly shells share a 2,048-face budget, at most 896 faces per shell. |
| Dense assemblies | Up to 6 MB and 120,000 records for 2–32 single-shell solids with 2,049–4,096 faces in total. The 896-face limit still applies to each shell. |
| Detailed standalone planar solid | Up to 7 MB and 150,000 records for a single shell with more than 896 faces. The [panel reader](../kernel/cad/exchange/step/step_triangle_stock.blood) allows up to 8,192 faces, 32,768 edge uses, 1,024 vertices per loop, 2,048 per face, 16 openings per face and 19,998 triangles. |

These are upper bounds. The kernel also limits triangulation work and checks every shared edge. A boundary can fall within the file limit and still fail those checks. A recovered solid must preserve its openings, walls, orientation and material regions.

## Dense aperture arrays

Export **Honeycomb service cover** from the gallery to STEP and open the file again. The [pattern reader](../kernel/cad/exchange/step/step_patterns.blood) groups translated copies of a profile at the same depth and on the same face. It recovers editable sketches and pocket arrays. Adjust a row's pitch or cut depth after import. The original **Cell Grid** settings belong to the project file.

A single planar solid with more than 16 inner loops on one face can have up to 512 faces, 96 openings and 96 corners per outline after collinear splits are removed. The 1 MB file limit and the checks on every opening still apply. Openings must fit into at most 16 recovered cut features. Missing cells cannot be filled in to complete an array.

## Export one body

In Model, select a body creator or a feature targeting it. Press **/**, choose **Export body**, confirm the body and format, then choose **Download**. You can also choose any other active body from the list. STEP, STL, IGES, OBJ, GLB and 3MF keep the chosen body's position. A body includes its patterned pieces. Only the active body list and its faceted volumes appear in the dialog.

In **Selective tooling plates**, select **Upper slot**. Export body 70 as STEP. The upper plate reopens at Z 10–16 mm with the through slot and volume 4,608 mm³. Use **File → Export → Solid as STEP** for both plates. Reopen the file, double-click **Lower plate** and change the depth to 8 mm. **Body targets** now reports 6,400 mm³ for body 30. The upper plate stays at 4,608 mm³.

The [Blood writer and reader](../kernel/cad/exchange/body_exchange.blood) use the representation label *BloodForm bodies*, the body's feature name on the B-rep and a part-local number on the closed shell. The reader checks every shell before grouping pieces with the same number and label. Selected and complete body exports carry the part's material designation through the product definition. Structured STEP assemblies can reuse a multi-body product at different placements. A file without the representation label follows the existing single-solid or multi-component import path. Other applications can discard these labels.

STEP recovers features from the exported boundaries, subject to the existing reader limits. Keep the original project to retain the shared sketch, expressions, feature sequence and configurations. The other export formats carry geometry only. The [compiled checks](../tests/body-exchange.test.ts) inspect STEP edges and binary STL volumes directly and the [offline test](../tests/body-exchange.spec.ts) exercises the workbench.

## Checks

The [record reader](../kernel/cad/exchange/step/step_records.blood) resolves forward references, comments and quoted labels. The [face reader](../kernel/cad/exchange/step/step_faces.blood) checks the straight edges against their lines, loop continuity and planar supports. The kernel validates a simple prism by sewing the boundary and comparing its measurements, bounds and centroid with the regenerated part. For pockets, it also needs a one-to-one match between the input faces and the recovered outer and inner loops after removing redundant collinear vertices.

A faceted solid declaration restricts the boundary to planes with straight edges. Curved edges or supports require an appropriate solid representation, even if another component of the same assembly is faceted.

The [turned-part reader](../kernel/cad/exchange/step/step_turning.blood) checks edge pairing and orientation, verifies both halves of each cylinder and matches every circular end to its adjacent walls. It reconstructs outer sections and bore cuts, then compares the analytic result with the source boundary. Damaged or unmatched sections fail the import.

The importer uses the same Blood history evaluator as the editor. See the [compiled tests](../tests/step-import.test.ts) and [offline workflow](../tests/step-import.spec.ts).

The [assembly reader](../kernel/cad/exchange/step/step_assembly.blood) checks shell ownership, rebuilds each component in its local frame and validates the combined assembly before returning a project. See the [multi-solid tests](../tests/step-assembly-import.test.ts) and [offline edit and reopen test](../tests/step-assembly-import.spec.ts).
