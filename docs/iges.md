# IGES exchange

Use **File → Open project…** for an `.igs` or `.iges` file. With a solid in the project, search for **Export IGES** to download it. The same command in Assemble writes the placed solids together. Export reads the accepted model, so finish the current edit first.

Try **IGES tooling bridge** in the [gallery](kernel-status.md). Its source travels through the IGES writer and reader before the gallery measures it. The 96 × 24 × 38 mm bridge has a 60 × 25 mm opening, two square holes and a recessed tool seat. Save the project, open it in the workbench and change the width. The opening and holes scale with the stock.

For an open sheet, select **Imported surface** in **IGES sensor hood** and search for **Export surface IGES**. Reopen the file and use **Trim UV boundary** to edit the port. Its height spans the middle 15 mm of a 30 mm quarter cylinder. The supporting radius remains 16 mm. When a set of panels forms a solid, use **Export IGES** on the completed solid.

## What survives

| Input | Result in BloodForm |
| --- | --- |
| Block, wedge, cylinder, cone or frustum, sphere, ring torus | Editable dimensions or a sketch and solid operation, with the recovered placement. |
| Closed planar boundary with shared edges | A recovered profile and operation where possible, otherwise indexed stock with editable dimensions and position. |
| Closed set of planar trimmed surfaces | The planar boundaries are checked, triangulated and joined. Open or intersecting sheets fail the import. |
| One spline sheet, with or without polygonal UV boundaries | An editable control net, knot vectors, rational weights where present and normalized trim loops. |
| Closed set of compatible spline panels | Editable surfaces and one linked sew operation. The reader checks seams and rebuilds the solid. |
| Several independent solids | Separate components with their solved positions. A cavity stays with its enclosing solid. |

The [spline writer](../kernel/cad/exchange/iges/iges_sheet_write.blood) keeps the supports and boundaries of selected spline sheets and supported single sewn spline solids in millimeters. It restores both caps and ruled walls for translated skins. Other solids, explicit multi-body projects and assemblies use planar faces. Coplanar triangles can share one face. Faceting curved walls can change area and volume. Use [STEP](step-import.md) for supported analytic surfaces and product trees. Save the native project to keep constraints, mates, configurations, feature order and materials.

## Reader scope

- [Fixed ASCII records](../kernel/cad/exchange/iges/iges_records.blood) have 80 columns, with a consistent line ending or consecutive records. The reader checks section order, directory backreferences, unit scale, field delimiters, numeric bounds and termination. It accepts both E and D exponents.
- [Solid entities](../kernel/cad/exchange/iges/iges_primitives.blood) include 150, 152, 154, 156, 158 and 160. Type 186 uses 514 closed shells, 510 faces, 508 loops, 504 edges and 502 vertices. Each edge requires a matching 110 line and two oppositely directed uses. Plane surfaces use type 190 with a location and normal.
- [Planar trims](../kernel/cad/exchange/iges/iges_trim.blood) support explicit outer and inner boundaries on type 108 planes. Type 144 references type 142 model-space curves, with lines, supported copious-data polylines or type 102 chains. All faces must form closed material. A single open type 108 plane is unsupported.
- [Spline panels](../kernel/cad/exchange/iges/iges_sheet.blood) use open, nonperiodic type 128 supports with clamped knots, the full active range, degree 1–12 and positive weights. A type 144 trim can use the natural outer boundary or type 142 parameter-space loops formed by lines, copious-data polylines or composite chains. The reader accepts preferences 0 and 1. It rejects simultaneous model-space curves, trim gaps, invalid domains and unused entities. Units apply to model coordinates. The reader normalizes UV coordinates to the unit square.
- [Placement matrices](../kernel/cad/exchange/iges/iges_transform.blood) on a complete solid support rotation, translation and reflected axes. Uniform scale is also accepted. A chain can contain up to 32 matrices. The reader rejects shear, nonuniform scale, cycles, singular transforms and matrices on individual planar faces or trim curves. A spline support can have its own matrix, applied before its bounded face placement.
- The reader handles one family at a time. Primitive and type 186 solids can share a file. A collection of trimmed planes must be separate from those solids. Type 402 groups are checked for dangling pointers, duplicate membership and cycles. Assembly links and group history are omitted.

## Limits

Both directions have a 30 MB file ceiling. A file must also fit the reader’s structural limits and the resulting 1 MB editable project. A valid export for another application can exceed these import limits.

| Resource | Reader limit |
| --- | --- |
| Directory entities and parameter fields | 100,000 entities, 1,000,000 fields total and 250,000 per entity |
| Solids | 32, with up to 32 enclosed shells per type 186 solid. The [assembly limit](../kernel/cad/assembly/components.blood) of 1,000,000 triangles also applies. |
| Type 186 boundary | 16,384 faces, 16,384 vertices, 32,768 shared edges and 32,768 triangles after triangulation |
| Spline panels | 32 supports or trimmed faces with 4,096 control points total. Up to 256 poles per direction and 192 corners per UV loop. |
| Planar type 144 set | 8,192 faces, 32,768 edge uses and 16 holes per face |
| Planar face | 1,024 corners per ring and 2,048 total. Type 186 allows up to 96 inner rings. |

The [spline tests](../tests/iges-sheet.test.ts) exercise rational surfaces, mirrored solids, suppression and damaged boundaries. The [offline sheet test](../tests/iges-sheet.spec.ts) edits a port after exchange and verifies the saved trim and weights. The [reader tests](../tests/iges.test.ts) cover a hand-specified tetrahedron in millimeters and inches, a reflected body, tilted primitives, large files and invalid references. The [offline browser tests](../tests/mesh-exchange.spec.ts) cover command search, opening, editing a depth, rejecting a damaged file and saving after reload.
