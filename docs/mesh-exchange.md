# Exchange mesh models

Use **File → Open project** or **Home → Open** to load a closed mesh. To save a model, complete any active edit and search for **Export OBJ**, **Export GLB** or **Export 3MF**. **File → Export** still offers STEP and STL. These operations run in the offline workbench.

A recognized profile can become a sketch and extrusion, sweep or loft. Other closed boundaries become [indexed solids](stl-import.md#what-stays-editable). You can change their dimensions and position. Separate solids open as independent assembly components. The import preserves supported geometry and placements. Keep a native project for original features, mates and configurations.

## Try the Exchange gallery

1. Open **OBJ fork gauge**. Its source has two concave ten-sided faces, quadrilateral walls, negative indices and normal references. Edit the 8 mm extrusion to 10 mm. The volume increases from 10,144 to 12,680 mm³.
2. Open **3MF detent ladder**. Check the six slots, the raised back rail and a volume of 9,048 mm³. Use **Export 3MF**, then reopen the package from the file picker.
3. Open **GLB registration pair**. The two shims are 125 mm apart along X. The higher shim has a quarter turn and an additional 15.625 mm of elevation. Export as GLB and reopen it to check the axis convention and scale.
4. Open **Twin gauge stand** and search for **Export 3MF assembly** in Assemble. Reopen the file. Both towers share the same source and retain their opposing 30° rotations. Open a tower with **Open subassembly**, then open **Gauge block** in a Part Studio. The initial four solids occupy 1,632 mm³. Increasing both blocks from 4 to 6 mm adds 384 mm³.

## Named 3MF assemblies

**Export 3MF assembly** writes [one definition per active component in each library](../kernel/cad/exchange/3mf/mf_scene_write.blood). It stores solved transforms and omits suppressed occurrences. Use labels up to 64 ASCII characters. The writer escapes XML punctuation. **Export 3MF** still produces one flat mesh. Both commands check the installed geometry and refuse ambiguous contacts or interference. Examples that require the native project or STEP include **Slider interference**, **Inclined drill jig** and **Duplex valve station**.

The [assembly reader](../kernel/cad/exchange/3mf/mf_tree.blood) preserves named rigid component graphs when their source meshes rebuild to matching measurements and topology. Names, shared definitions and local placements survive. Units apply once to lengths and translations. A single identity group can become the root project. Unnamed, scaled, reflected or sheared scenes and sources that cannot rebuild as a tree use the installed solid geometry. Save the native project to keep materials, mates, configurations and editing history.

## Format limits

| Format | File limit on open | Geometry and units |
| --- | ---: | --- |
| [OBJ](../kernel/cad/exchange/mesh/obj_import.blood) | 3 MB | Millimeters with Z up. One-based and relative indices, triangles and simple planar polygons through 512 corners. Texture coordinates and normals can have their own indices. |
| [3MF](../kernel/cad/exchange/3mf/mf_import.blood) | 6 MB | Core mesh objects and build placements. Supports microns, millimeters, centimeters, inches, feet and meters. Export uses millimeters. |
| [GLB](../kernel/cad/exchange/mesh/glb.blood) | 1 MB | Static binary glTF 2.0 with one scene and one embedded binary buffer. Positions in meters with Y up convert to millimeters with Z up. |
| [STL](stl-import.md) | 2.25 MB binary or 1 MB text | Triangle coordinates in millimeters. |

- **OBJ** uses XYZ positions with an optional weight of 1. The reader validates references to texture coordinates and normals. It ignores shading and material names and never fetches external files. Lines, free-form curves, nonplanar faces and self-crossing outlines fail the import. The [writer](../kernel/cad/exchange/mesh/obj_export.blood) emits indexed triangles.
- **3MF** supports [stored or Deflate-compressed packages](../kernel/cad/exchange/3mf/mf_package.blood) up to 6 MB expanded. The supported package contains three ASCII XML parts for content types, relationships and one core model. The reader verifies lengths and checksums. [Nested components](../kernel/cad/exchange/3mf/mf_components.blood) can refer to earlier mesh or component definitions. The limits are 32 definitions and 32 expanded mesh placements. A reflection reverses the winding and units apply once to the placed vertices. Extra archive entries such as thumbnails, extensions, encryption, ZIP64, stream descriptors and material resources are unsupported. Export validates a closed, consistently wound mesh before writing the package.
- **GLB** accepts triangle primitives, interleaved position data and unsigned 8-, 16- or 32-bit indices. [Scene placement](../kernel/cad/exchange/mesh/glb_scene.blood) resolves nested transforms and reflections. The reader checks attribute and material references. It omits appearance information. External resources, multiple scenes, animation, skins, sparse accessors, morph targets and compression extensions are unsupported. GLB stores single-precision positions in meters. Rounding can affect clearances and very thin walls.

## Boundary checks and storage

The readers share [boundary validation](../kernel/cad/exchange/mesh/stl_import.blood). A mesh must have paired edges, valid vertex fans and a consistent material region. The kernel checks for crossings and can recognize some [flush contacts](stl-import.md#touching-parts). Ambiguous contacts or intersecting shells can make an assembly unreadable. Use [STEP](step-import.md) or the project file for fitted assemblies.

A mesh import can have up to 44,998 triangles, 128 boundary shells and 32 solid components. The editable project must fit in 1 MB. For large meshes, [compact storage](../kernel/cad/exchange/mesh/stock_encoding.blood) uses single-precision coordinates only when each value is exactly representable. Otherwise [binary64 storage](../kernel/cad/exchange/mesh/stock_precise.blood) preserves the coordinates and uses short references to recently numbered vertices. Both forms retain the original triangle order in mesh stock. The kernel revalidates them when rebuilding.

The [3MF assembly tests](../tests/mf-assembly.test.ts) check rotation, suppression, shared edits and refusals. The [offline 3MF test](../tests/mf-assembly.spec.ts) opens a nested component, edits its extrusion and verifies recovery after a rejected file. The [exchange tests](../tests/mesh-exchange.test.ts) check cross-format geometry, internal cavities, damaged records and the 44,062-triangle bearing housing. The [offline browser tests](../tests/mesh-exchange.spec.ts) cover search, download, opening, editing, invalid input and saving.
