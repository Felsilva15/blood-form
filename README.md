<h1 align="center">
  <img src="brand/BloodForm.svg" width="340" alt="BloodForm">
</h1>

**BloodForm** is a parametric CAD workbench that runs locally in your browser. Change a sketch dimension and BloodForm updates the dependent features and every linked instance in the assembly.

BloodForm is an independent, experimental community project. Its CAD and CAM kernel, test gallery and [BloodUI](https://github.com/withden/blood-ui) interface are written in [Blood](https://blood-lang.org/) and compiled to WebAssembly. The [Manufacturing workspace](docs/manufacturing.md) lets you create and simulate toolpaths offline. Try the [linked job, stock and review walkthrough](docs/integrated-manufacturing.md).

[Watch the 60-second fixture collision demo](docs/demo/BloodForm-Demo.mp4) · [Download subtitles](docs/demo/BloodForm-Demo.srt)

[Quick start](#quick-start) · [Kernel gallery](#kernel-gallery) · [Modeling](#modeling) · [Files and exports](#files-and-exports) · [Controls](#controls) · [Limitations](#limitations) · [Development](#development)

![BloodForm displaying a bearing housing, its feature history, and the 3D viewport](docs/BloodForm.png)

## Quick start

If you already have `BloodForm.html`, open it in a browser with WebGL 2 support. It includes both compiled Blood modules, the renderer, and the icons. You can model offline without an account.

Open [**Home**](docs/home.png) with the house icon at the top left. From **Projects**, choose **Design (mm)** or **Design (in)** for the extrusion units, open a file, or try one of six editable samples. On narrow screens, expand **Actions** for the sidebar commands. Try the centrifugal impeller, machinist’s vise, five-link clevis chain, air-cooled cylinder, brass drive gear or twisted transition duct. Each opens with an editable history. Press **Esc** or click the arrow beside the document name to return to the same camera view.

### Run from source

Install Node.js 24 or later, pnpm, Blood 0.0.25 with its standard library, Clang, and LLVM's `wasm-ld`. Make the compiler and linker available on your `PATH` or place them in `.tools/bin/`.

From the repository root, install the dependencies and start the development server. The first build requires network access.

```sh
pnpm install --frozen-lockfile
pnpm dev
```

Open the `127.0.0.1` URL printed by the development server. To create a standalone build, run `pnpm build` and open `dist/BloodForm.html`.

## Connected features

Use **Model → Link sketch** to [link sketch geometry](docs/sketch-links.md), **Sheet Metal → Convert** to [bend a plate](docs/sheet-metal.md#convert-a-flat-solid), or **Surface** to [blend and match sheet boundaries](docs/linked-surfaces.md#connect-two-sheets). In Assemble, [**Motion → Limits**](docs/joint-limits.md) checks travel in both directions. Try **Adjustable V locator**, **Converted instrument bracket**, **Raised fairing bridge** and **Swing arm stops** in the gallery.

[Surface editing](docs/sheet-editing.md) includes fillets, chamfers, contact trims, untrimming, fairing and point-driven morphing. Open an [SVG outline](docs/svg-import.md) as a sketch or use a polyline as the path of a [structural member](docs/weldments.md). You can also [offset an open guide](docs/open-sketch.md#offset-an-open-guide), build a [closed frame](docs/weldments.md#closed-frames) and add a [hole table](docs/drawing.md#hole-tables) to a part drawing. To place or scale individual drawing views, expand [View layout](docs/drawing.md#position-individual-views).

To edit existing faces, select one and search for [Press Pull](docs/direct-face.md#press-pull), [Transform face](docs/direct-face.md#transform-face) or [Cell Grid](docs/direct-face.md#cell-grid). In Sketch, try [tangent guides](docs/open-sketch.md#tangent-guides) and [Auto constrain](docs/constraints.md#auto-constrain). In Assemble, use [Reach point](docs/motion-mates.md#reach-point) to position a tool, [Rigid group](docs/motion-mates.md#rigid-group) to keep parts together or [plate joinery](docs/plate-joints.md) to cut matching joints across parts.

Use [As-built joint](docs/as-built-joints.md) to add a pivot to parts already in position. For a folded part, [Path flange](docs/sheet-metal.md#path-flange) follows a series of corners on a converted plate. For sketch construction, try [Common tangent and Tangent at point](docs/line-tangents.md) or create a [circle tangent to two or three segments](docs/tangent-circles.md).

Use [Accessibility analysis](docs/accessibility.md) on **Slotted inspection bridge** to locate the first obstruction from above. In Assemble, try [Find identical copies](docs/identical-copies.md) on **Keyed tooling nests**.

Use [Joint dynamics](docs/joint-dynamics.md) with **Compound pendulum** to plot a swing from the exported CSV. In Model, [Extract midsurface](docs/solid-midsurface.md) keeps the solid beneath **Shear panel midsurface**. [Sheet tab](docs/sheet-tab.md) adds the ears on **Four-ear mounting channel**.

Search for [Insert airfoil](docs/airfoil.md) to load a .dat section or paste coordinates. **Survey wing rib** illustrates a section with two holes.

Try **Variable lead spiral** to edit an [equation curve](docs/equation-curve.md) that drives a sweep. To reinforce a part, use [Web](docs/web.md) on guide lines or [Sheet bead](docs/sheet-bead.md) on the flat wall of a channel. **Tapered mold core** shows how [Draft faces](docs/direct-face.md#draft-faces) holds the neutral section fixed.

## Kernel gallery

Open `dist/KernelGallery.html` after a build, or visit `/gallery/` on the development server. The [Blood runner](kernel/gallery/runner.blood) evaluates the [test cases](kernel/gallery/catalog.blood) in the same kernel as the workbench. Filter by operation, outcome or result type, select a case to rotate the model, and expand **Case input** to see the dimensions. **Run again** rebuilds every result.

Try **Counterbored hub** for an analytic solid, **Oblique cavity split** for a section through a void, or **Conflicting lengths** for a rejected sketch. Use **Save project** on an editable example to open its history in the workbench. Try **Arched drive guard** for a thickened canopy, **Hemmed rail with mounting lip** for a developed sheet or **Twin roller carriage** for a nested assembly. Completed solids also offer STEP and STL downloads. For an open NURBS face, try **Quarter cylinder** and choose **Save STEP**. The [kernel guide](docs/kernel.md) explains the geometry checks. See [kernel coverage](docs/kernel-status.md) for supported operations, known limits and validation results.

In **History**, open **Blended twin cam** or **Chamfered optical blank** to edit a fillet or chamfer on a [round seam](docs/seam-finishes.md). Try **Inset canopy lining** in **Surfaces** to change a [normal offset](docs/linked-surfaces.md#offset-a-curved-sheet-or-reverse-its-normals).

In **Fillets**, try **Four corner radii** for [independent polygon fillets](docs/fillet-prism.md) or **Rounded spherical scoop** for a [toroidal blend](docs/seam-finishes.md). In **Shells**, open **Drafted chute** to see [several faces removed together](docs/multi-shell.md). In **NURBS**, **Two rings through a torus** shows [intersection discovery without starting points](docs/geometry-queries.md#finding-patch-intersections-without-seeds).

Open **Offset intake duct** to see how [Loft through sketches](docs/section-loft.md) connects independent profiles. **Cam indexing template** uses [Pattern on path](docs/path-pattern.md) to place eleven windows at equal distances along a cubic guide. **Inclined service bend** shows an open arc you can export and reopen as a [DXF sketch](docs/dxf-import.md#open-guides).

For free-form modeling, filter by **Patch solids** to inspect **Domed block** and **Arched window frame**. In **Trim**, try **Cross on a saddle** for a Boolean on a curved surface. In **Thicken**, compare the faceted **Windowed liner** with the spline geometry of **Translated circular arc** in **Patch solids**. These cases are available through the gallery and kernel API.

![BloodForm kernel gallery showing solid and surface test cases](docs/kernel-gallery.png)

## Modeling

Open **Design**, the first icon in the modeling toolbar, to switch between **Model**, **Assemble** and **Manufacturing** in the same document. **Home → New assembly** starts a separate blank document. Choose **Insert** to [add parts from open tabs](docs/assembly-components.md). Try **Journal and thrust washers** in the gallery to see a shaft, a bearing and two copies of one washer.

Select a ribbon tab to change the commands below it. The first tab returns to the current mode’s tools. Hover over a tool for details or press **/** to search the full command list.

- In **Model**, use **Regions** to define closed contours and **Bodies** to choose which solid to edit. [**Insert**](docs/insert.png) adds solids and forms. **Modify** edits faces and bodies. **Construct** creates references and guides for **Surface** tools.
- **Sheet Metal** creates and unfolds stock. **Weldments** creates members and exports cut lists. **Mold** applies plastic rules to housings, ribs and bosses.
- Under **Design → Manufacturing**, choose **Milling**, **Turning** or **Sheet Cutting** and select **Create toolpath**. Use **Milling → Part relief** for the active solid. After generating a path, open **Simulation** to [review motion and remaining stock](docs/manufacturing.md).
- In **Assemble**, **Components** manages source links and patterns. **Motion** sets up linkages and checks joint travel.
- Model and Assemble include **Drawings** for sheets and PDF export, **Inspect** for measurements, **Manage** for configurations and file exchange, and **View** for camera and display settings.

The file controls are at the top left. Click **+** at the bottom left to add a numbered **Part Studio**. **Home → New assembly** opens an assembly tab. Each project has its own history and camera. Use the pencil on the active tab to rename it. The browser restores open projects and the active tab on reload. **File → Save project** downloads the active project only.

![Open Part Studios and an assembly in the bottom bar](docs/projects.png)

The bottom right shows **Agent**, appearance settings and the current tool status.

Use [Copy features, Paste features or Move features](docs/history.md) in command search to edit several steps together. Include the source sketches to copy linked extrusions between Part Studios.

The **Model browser** docks on the left. Type in the filter above the feature history or use the filter icon to pick a category. **Parts** and model details stay at the bottom while you scroll. Drag the right edge to resize the sidebar or collapse it for more drawing space.

### Create a part and a linked instance

You can start with **Extrude** even when nothing is selected. Pick a sketch in the panel, the Browser, or the viewport. To draw one first, choose **New sketch** in the panel. Accepting that sketch opens the depth preview.

1. Click **+** to the left of the document name in the bottom bar or choose **File → New part**. Select **Top** under **Origin** in the Browser and choose **New Sketch**. The view aligns with the sketch plane.
2. Choose **Rectangle**. With **Snap** enabled, click near the origin to place the first corner, then click the opposite corner. Set **Width** to **80 mm** and **Length** to **40 mm**. Click the green check to accept the sketch.
3. The sketch stays selected. Choose **Extrude** or press **E**, then accept the default depth of **1 in**.
4. Double-click **Extrude 1** and change **Depth** to **2 in**. The preview should show a volume of **162.56 cm³**. Accept the edit.
5. Choose **Design → Assemble**, select **Insert → Part 1**, and accept the placement. Return to **Design → Model** to edit the source part.

| Sketch on the Top plane | Preview the extrusion |
| --- | --- |
| ![Rectangle with its first corner snapped to the origin](docs/sketch.png) | ![Extrusion with the depth set to two inches](docs/extrude.png) |

Snapping sets the initial position without adding a constraint. Press **Backspace** to reposition the first point, or draw a two-point profile by dragging. For a polyline, click each vertex and press **Enter** to close the loop.

### Constrain and shape a sketch

For a closed polyline, open **Constraints** to pin a vertex, set an edge length, or relate two edges. Use **Tangent nose plate** to drive an [arc radius](docs/constraints.md#arc-radius-and-line-tangency) or **Flared casting shoe** to adjust [spline slopes](docs/constraints.md#cubic-spline-tangency-and-end-slopes) while keeping straight sides tangent. Try **Contoured lever blank** to edit [arcs and Bézier curves](docs/sketch-tools.md#mixing-arcs-and-bézier-curves) on different edges of the same profile. For a square insert, use [Dogbone relief](docs/sketch-tools.md#dogbone-relief) before Pocket. The **Dogbone mortise** gallery example uses a 3 mm cutter radius.

Select a sketch in the tree and open **Solid**. **Revolve** turns the profile 0.1° to 360° about a line parallel to sketch Y at **Axis X**. Keep the profile to the right of the axis. A straight edge may lie on the axis. **Sweep** follows a straight path set by depth and end offsets. **Loft** connects the sketch to a uniformly scaled parallel copy. Each operation supports Join, Cut and Intersect.

Choose [Path sweep, Multi-section loft or Screw sweep](docs/rails.md) for bends, twist or helical motion. In a path or loft, **Add station** extends the list. Each position is measured from the initial sketch center. Try **Three-axis miter**, **Twisted transition** or **Raised thread** from the gallery.

### Edit a solid

Open **Solid → Body tools**. [Shell](docs/shell.md) removes a face and leaves a wall of the specified thickness. **Hollow body** keeps a sealed cavity. **Offset body** moves all eligible supports and **Thicken face** extends one planar support. For **Move body**, **Mirror body** or **Scale body**, select **Keep original** to join, subtract or intersect a transformed copy. Search for [Scale by axis](docs/construction.md#scale-by-axis) to apply different factors along X, Y and Z.

Select a rectangular block in the tree and choose **Round block** to apply one radius to its twelve edges. The **Three-way corner blends** gallery case shows the cylindrical walls and spherical corners. For a straight polyline extrusion, select the extrusion and search for [Corner radii](docs/fillet-prism.md) to set each radius separately. Try **Relieved angle stop** for a mix of inside and outside fillets.

### Find modeling commands

Press **/** in Model to find [construction points, axes and planes](docs/construction.md), [parameters](docs/parameters.md) and [bounding stock](docs/bounding.md). Create a [circle, slot or rectangle](docs/point-sketch.md) from construction points. Select a sketch for [offset, mirror, projection, pattern, fillet, arc and spline tools](docs/sketch-tools.md) or [Trim and Extend corner](docs/sketch-corners.md). Use [Extrude to reference or Pocket to reference](docs/extent.md) to end a feature at a parallel construction plane or the height of a point. Select a solid feature for [Pattern on path](docs/path-pattern.md). [Align body](docs/construction.md#align-a-part) moves the part between two planes or coordinate systems. Try **Upright drill template** to see the bore axes follow an alignment.

Create a [Helix, 3D spline or Bridge curve](docs/spatial-curves.md) and use **Sweep on curve** to follow it. Select a closed sketch for [Planar surface](docs/planar-sheet.md) and export an open STEP face or [thicken it into a solid](docs/thicken-sheet.md). Use [linked surfaces](docs/linked-surfaces.md) to extrude, sweep, revolve, loft or blend guides. [Trim sheet](docs/trim.md) cuts a linked surface with a plane. [Thicken surface](docs/thicken-sheet.md#curved-sheets) follows its local normals, including after a trim. [Sew sheets](docs/sew.md) joins straight-edged planar sheets into a closed solid. Try **Square wire spring**, **Crossed canopy ribs** and **Three-axis fixture** in the gallery.

To combine separate Part Studios, search for [Combine parts](docs/combine-parts.md) in the target tab. The saved tool can join, cut or intersect the target. Try **Three-island die** to see how openings in a punch leave material behind. For multiple openings in one solid, try [Multi-face shell](docs/multi-shell.md).

Choose [**Sheet Metal → Channel**](docs/sheet-metal.md) in an empty Part Studio to make a bracket. Select the accepted feature and choose **Flat DXF** for the original blank and bend lines. Choose **Developed DXF** to include supported through cuts on the web and flanges. **Bends CSV** exports the bend table. **Stock** shows the sheet metal properties. [Part configurations](docs/configurations.md) save named variants of dimensions, expressions and suppression in the project.

Use [Parameters](docs/parameters.md) to drive a sketch constraint or pattern from earlier dimensions. The **Adjustable indexing jig** example changes its size, material and number of slots with [Part configurations](docs/configurations.md). In Assemble, **Assembly configurations** saves named positions and materials. Try **Paired swing stops** to switch a geared assembly between working and service positions.

Try **Twin aperture mask** to [extrude a sketch with holes](docs/sketch-regions.md). In **Split fixture jaws**, open [Body targets](docs/history.md#body-targets) to inspect each jaw separately. In Assemble, use [Export URDF](docs/urdf.md) to download a robot description with link meshes.

Use [Drawing templates](docs/drawing.md#templates-and-view-arrangement) to share a sheet setup between projects. [Export drawing PDF](docs/drawing.md#export-and-print) combines named sheets at their saved scales. SVG, PNG and print are available from the same command search.

Search for [Export drawing DXF](docs/drawing.md) for three views of the current part or assembly. Choose scale, hidden edges and overall dimensions. Use **Toleranced pin spacing** to measure between construction points with upper and lower tolerances. Add a hatched section to a part or an assembly. Try **Twin bushing section** for a section through two installed sleeves. Use [Drawing sheets](docs/drawing.md#named-sheets) to keep several named layouts with borders and title blocks. Try **Pivot arm callouts** for [diameter and radius dimensions](docs/drawing.md#circular-dimensions), or **Locator seat details** to [magnify a circular region](docs/drawing.md#detail-b).

In Assemble, search for [Exploded view](docs/exploded-view.md) to separate instances temporarily. Restore the assembly to edit or export. Choose [Joint sweep](docs/motion-mates.md) to sample a mate’s range and report overlaps. The **Rack travel check** example first reports an overlap at 126° with 11 samples. Contact between samples can go undetected.

Use [Compare parts](docs/compare-parts.md) to measure added and removed material against a different tab or an earlier step. Try **Revised saddle rail** in the gallery.

On **Tapered die insert**, use [Draft analysis](docs/draft-analysis.md) to measure how much wall area falls within a chosen angle of the pull direction. Select **Anticlastic panel** for [Curvature analysis](docs/curvature-analysis.md) and check how its bend changes across the sheet. In **Balance beam with sliding weights**, change a shoe’s offset and use [Principal moments of inertia](docs/inertia.md) to measure the effect on the assembly.

Select one or more construction points and use [Classify points](docs/geometry-queries.md#solid-classification-and-clearance) to check signed distance from the part. Select a planar face to add a [Rib](docs/rib.md) or [Text](docs/lettering.md). On a convex polyhedron, try [Move face and Replace face](docs/direct-face.md) or [Delete face](docs/delete-face.md). Use face-linked sketches for [Emboss and Deboss](docs/relief.md). See [feature coverage](docs/coverage.md) for the supported inputs.

Use [Thread](docs/thread.md) on a shaft or sleeve for a custom 60° helical groove. To build [molded parts](docs/molding.md), create a **Plastic rule**, select a planar face and search for **Molded boss**, **Locating lip**, **Lip groove**, **Snap fit** or **Rest pad**. Try **Sensor carrier posts** in the gallery and edit the shared rule.

For a [flat sheet with cuts](docs/sheet-metal.md#cutting-the-flat-blank-before-refolding), use **Unfold sheet**, cut the blank, then run **Refold sheet**. For smooth sketch transitions, edit the later arc or spline and use [curve tangency](docs/constraints.md#curve-tangency) or [curvature matching](docs/constraints.md#curvature-continuity).

In Assemble, use [Cam follower](docs/cam-follower.md) to drive a slider from a radial cam or [Motion link](docs/motion-link.md) to couple two moving joints by a signed ratio.

### Inspect a section

Choose **Section → Custom**. Enter the X, Y and Z components of a nonzero plane normal. **Position** sets the percentage along that direction. Choose **Negative** or **Positive** to inspect either half. Use **Save STEP** or **Save STL** to export the visible half. Press **Esc** to restore the complete part. For measurements or closed contours, search for [Section properties or Export section DXF](docs/section-curves.md). To keep a cut, select a crossing construction plane and search for [Trim body or Split body into parts](docs/trim-body.md).

### Cut a pocket

Right-click a planar face and choose **Pocket**. Draw a closed profile and accept the sketch to open the [cut preview](docs/pocket.png). Face-based pockets default to a depth of **5 mm**. Adjust the depth or choose **Through all**, then accept the cut.

The sketch and pocket remain separate features. To add material, select the face, choose **Sketch**, and use **Extrude** on the accepted region.

Sketches follow their supporting face, including pocket floors and flat walls. Suppressing or removing the support deactivates the sketch. If a cut divides a face, the remaining regions share the original sketch origin.

For a hole normal to a selected flat face, search for [Hole on face, Counterbore or Countersink](docs/face-drilling.md). These commands use local face coordinates. Try **Cross-drilled slide** for side holes or **Reversible latch keeper** for two blind countersinks.

### Edit features and finish edges

Double-click a feature to edit it. Use the green check to accept a preview or **Esc** to cancel it. Right-click a feature and choose **Show dependencies** to inspect its references or **Roll to here** to review an earlier state.

Drag the red arrow or its number along the shaft to increase the dimension. Drag back to decrease it. The preview and inspector update together. Hold **Shift** for 0.01 mm steps, or type an exact value. The arrow controls the primary size for edge finishes, blind extrusions and pockets, solid heights, plane offsets, face edits, shell thickness, blind drills and bounding stock. Linked dimensions stay under **Parameters**.

For **Fillet**, the arrow sits on the rounded face and follows its surface normal as you orbit or adjust the radius. The dashed line marks the original sharp edge.

Choose **Model → Fillet → Continuity** before or after picking edges. **G1 Tangent** uses a circular section and is the default for existing projects. **G2 Curvature** also matches the adjoining faces’ curvature at each contact. **G3 Curvature rate** additionally matches how fast that curvature changes. For G2 and G3, **Radius** sets the same contact points as a circular fillet while the curvature varies across the blend.

Open **Fillets → Fillet continuity study** in the gallery and switch to **Top** to compare all three profiles at 16 mm. Save a `.bloodform` project to keep them editable. STEP exports the [sampled boundary](docs/kernel-status.md#solid-fillet-continuity) for G2 and G3.

Select an edge or rim and choose **Modify → Offset Edge** to drag the arrow. Press **O** for a [free mouse preview](docs/direct-face.md#offset-edge) instead. Press **S** to offset both faces, then right-click to accept. Select a new planar strip and press **Q** to raise or recess it.

Select edges before or after starting **Fillet** or **Chamfer**. Click an edge to toggle it in the preview, or use **×** to remove a reference. For eligible straight edges, expand **Variable radius** or **Unequal setbacks** to set the second value. A zero second value uses the initial size for both. Accept the preview to create one feature for the selected set.

In **Mitered guide window**, **Distance** sets the axial drop and **Second distance** sets the width added to each side of the opening. In **Graduated pocket corners**, **Radius** controls the lower end of each upright cut edge and **End radius** controls the upper end. Blind floor edges also allow two radii. Opening lips require a constant radius.

Selectable edges turn orange on hover. They include hole rims, pocket openings, floor edges, upright corners, sharp chamfer boundaries, and exposed ends of prism fillets. Smooth tangent seams have no selectable edge.

To chamfer the top of a block with four rounded uprights, select all four straight sides and the four corner arcs in one **Chamfer** feature. You can pick them in any order. On a circular corner, a 1 mm equal setback reduces a 3 mm top radius to 2 mm. Keep the distance at or below the smallest selected corner radius.

## Files and exports

### Import a model

Choose **File → Import model…**, **Home → Import model**, or **Insert → Import** in Model. You can also drag one file onto the workbench. BloodForm opens the model in a tab named after the file and keeps your other projects open. Save as a `.bloodform` project to retain the recovered features.

- Import [STEP](docs/step-import.md) or [IGES](docs/iges.md) parts, [STL](docs/stl-import.md), [OBJ, GLB or 3MF](docs/mesh-exchange.md) meshes, or a [DXF](docs/dxf-import.md) or [SVG](docs/svg-import.md) sketch. The format guides describe supported geometry and size limits.
- In [**Design → Assemble**](docs/assembly-components.md), choose **Insert → From file…** to place a solid or subassembly directly. Set its position and choose **Accept** or press **Esc** to discard the placement.

### Open and save projects

Use **Home → Save** or **File → Save project** to download an editable `.bloodform` file with feature history, assembly placements, and mates. **File → Open project…** accepts valid v1 projects up to 1 MB, including `.bloodcraft`, `.bloodcad`, and `.json` files. The Open picker also accepts the model formats above. Search for **Export OBJ**, **Export 3MF** or **Export GLB** to save the current mesh. **Export IGES** writes a faceted solid in millimeters.

To preserve a [STEP assembly tree](docs/step-import.md#preserve-a-product-tree), search for **Export STEP assembly** in Assemble and **Open STEP assembly** when reopening it. Try **Duplex valve station** to see repeated components under a shared subassembly. These files carry solved placements. Save the native project to retain mates, materials and feature history.

**Home → Save As** downloads a named copy without renaming the active design. **Home → Design properties** shows the material, default extrusion units, feature count and instance count.

### Export geometry

Accept or cancel the current edit, then choose **File → Export**. STEP and STL require a solid.

| Format | Menu command | Output |
| --- | --- | --- |
| STEP AP214 | **Solid as STEP** or **Assembly as STEP** | Solids in millimeters. Each unsuppressed assembly instance retains its position as a separate solid. Mates are omitted. |
| STL | **Solid as STL** | Binary triangle mesh of the part or assembly. Interpret the unitless coordinates as millimeters. |
| SVG | [Export profile SVG](docs/svg.md) in command search | The selected sketch or feature profile, with exact supported curves and pattern placements in millimeters. |
| DXF | **Selected profile** | The selected 2D profile in Part Studio, before solid operations and edge finishes. |

You can also right-click a part and choose **Export STEP**. Expand **Mass properties** to see the geometry type. **Analytic** preserves supported rotational surfaces, including stepped bores, drilled plates, circular rim treatments and selected intersections of cylinders and spheres. **Faceted** merges connected coplanar triangles into planar faces with shared edges. Curved walls in those models remain faceted. Use **Open project** for [editable STEP import](docs/step-import.md) of supported prisms, lofts, turned parts, rounded edges and faceted stock. Try **Four rounded rims** to edit a tube fillet or **Offset survey marker** to resize an imported solid. Multiple supported solids in a shared coordinate system open as an assembly. Try **Rotated window pair** to see how [repeated STEP products](docs/step-import.md#repeated-products-with-rigid-placements) retain a common editable source.

### Browser storage

BloodForm autosaves one project per server address and port when browser storage is available. Standalone files may have separate storage. **Save a project file before switching addresses, moving the standalone build, or replacing the current project.**

On the same address and port, BloodForm can copy a previous v1 autosave and theme while preserving the original data and any newer project.

**Home → Recent projects** keeps local copies of up to six projects you open or save. **Recover** reopens the last nonempty project you replaced in this tab. Browser storage limits can reduce how many copies survive a reload.

Open **Design** and click **×** beside a view to close it. Choose its name in the same menu to reopen it. Closing a view preserves the document. **File → Clear local document…** removes the autosave, its matching recent entry and the recovery copy, then resets session history after confirmation. Downloaded files and appearance settings remain intact.

## Controls

On a touchscreen, tap to select. In Select mode, drag one finger to orbit or press and hold for the context menu. Drag two fingers together to pan, or pinch to zoom around the point between them. Both gestures work while sketching. Tap two opposite corners to draw a rectangle.

On macOS, use **⌘** in place of **Ctrl**. Press **P** or **?** to open **File → Controls & shortcuts**. The mouse icon in the viewport opens the same guide.

| Action | Mouse or keyboard |
| --- | --- |
| Select an item | Left-click |
| Add or remove an item | Hold **Ctrl** or **Shift** and click |
| Open the context menu | Right-click |
| Select an area | Left-drag from left to right to select enclosed items, or right to left to select everything the box touches. Hold **Shift** to add. Right-click for **Lasso selection**. |
| Copy a feature or instance | **Ctrl** + drag its tree row, then review and accept the copy |
| Pan | Drag with the middle mouse button |
| Orbit | **Shift** + middle drag, right drag, or **Ctrl/Cmd** + left drag from empty space. Hold **Shift** while right-dragging to snap to standard and diagonal views. |
| Zoom toward the cursor | Scroll the mouse wheel |
| Zoom in or out | **Ctrl/Cmd + Shift** + middle-button drag up or down |
| Change view | **N** for normal, **H** for isometric, **F** to fit |
| Search tools | **/** or **Alt+C** |
| Undo or redo | **Ctrl+Z** to undo, **Ctrl+Shift+Z** to redo |
| Save or open a project | **Ctrl+S** to save, **Ctrl+O** to open |

Box and lasso selection include visible faces, sketch regions, and assembly instances. Fillet and Chamfer use all selected edges. Other editing tools use the last item selected.

The workbench starts in dark mode with the grid visible. The gear menu and **File → Appearance** provide the same theme, dimension and grid settings. BloodForm keeps your saved theme.

The [reference planes](docs/planes.png) are color-coded by their normal axes. **Right** corresponds to X (red), **Front** to Y (green), and **Top** to Z (blue). The X, Y and Z arrows meet at world zero and rotate with the model. Use the view cube at the top right to align the camera. The bottom-right corner of the viewport shows world coordinates in millimeters. The small cross on a sketch marks its local origin, which can differ from world zero.

## Limitations

- **Sketches** can use a reference plane, construction plane or supported planar face. [Sketch regions](docs/sketch-regions.md) groups up to 16 closed contours for extrusion with openings and separate islands. [Open lines, polylines, arcs and splines](docs/open-sketch.md) serve as guides for paths and surfaces. Try **Half-ring pull** for a solid swept along an arc. Rectangles support equal sides and polylines support point and segment relations. See [curve constraints](docs/constraints.md#curve-tangency) and [sketch links](docs/sketch-links.md) for supported tangent, curvature and projection relationships.
- **Part Studio** supports separate solids with [Body targets](docs/history.md#body-targets). **Assembly** supports up to 32 instances of [different parts](docs/assembly-components.md), XYZ translation, [3D rotation](docs/assembly-orientation.md), [instance arrays](docs/instance-patterns.md), [mirroring](docs/instance-mirror.md), [CSV exports](docs/assembly-csv.md), [motion mates](docs/motion-mates.md) and [interference and clearance checks](docs/interference.md). [Nested assemblies](docs/assembly-components.md) move as rigid groups with their own local mates. Try **Linked jack fixture** to [follow edits in an open tab](docs/assembly-components.md#follow-an-open-tab). Links follow open tabs by default. [Save a link in this browser](docs/assembly-components.md#save-a-link-in-this-browser) to restore it after closing the source or reloading. Downloaded projects retain an independent snapshot. Closed loops are limited to [four-bar linkages](docs/four-bar.md) and [slider cranks](docs/slider-crank.md) with parallel pin axes.
- **Edge finishes** exclude patterned or drafted cuts and arbitrary intersections. A pocket cannot combine an upright edge finish with a flared opening.
- **Mass properties** use analytic volume, area and centroid when available. Sewn and extruded spline solids use numerical integration of the source geometry. Other measurements use tessellated geometry. BloodForm uses millimeters internally.
- **Free-form geometry** supports [NURBS queries](docs/geometry-queries.md), [skins and sweeps](docs/skin.md), [trimming](docs/trim.md), [thickening](docs/thicken.md) and [spline solids](docs/patch-solids.md) in the kernel API. The editor cannot yet trim or join arbitrary surface patches into solids.

Review the [feature coverage table](docs/coverage.md) for operation-specific limits. Verify geometry independently before manufacturing.

## Development

For an experimental [CAM simulation](docs/manufacturing.md), build the kernel with `pnpm kernel` and run `pnpm --silent cam examples/cam/shaft.json`. The command prints motion, remaining stock and an inert NC preview. Milling, turning and sheet cutting examples are in [examples/cam](examples/cam/).

Run `pnpm blood:review` to read the latest commit in a [syntax-highlighted Blood viewer](tools/blood-syntax/). The guide also covers GitHub diffs in Chrome and the VS Code grammar.

The [engineering requirements](AGENTS.md) define the responsibilities of the Blood packages and the browser host. CAD, CAM and the gallery share [one kernel package](kernel/package.blood). External CAD and CAM projects are for reference only.

| Component | Responsibilities |
| --- | --- |
| [Shared kernel code](kernel/shared/) | Points, vectors, bounds, polygon geometry, tolerances and decimal formatting |
| [CAD](kernel/cad/) | Profile construction, feature evaluation, solid operations, topology, assembly placement, measurements, sectioning, and file conversion |
| [CAM](kernel/cam/) | [Milling](kernel/cam/milling/), [turning](kernel/cam/turning/), [sheet cutting](kernel/cam/sheet_cutting/), [stock simulation and checks](kernel/cam/simulation/), and [motion previews](kernel/cam/post/) |
| [Test gallery](kernel/gallery/) | Case definitions, geometry checks, expected rejections, file validation and project serialization. The [BloodUI gallery](ui/gallery.blood) handles filtering, selection, camera controls and download commands. |
| [Workbench UI](ui/) | [Home](ui/home.blood), [sample projects](ui/home_samples.blood), [Ribbon](ui/ribbon.blood), [Browser](ui/browser.blood), commands, interaction modes, menus, inspectors, the agent panel, the [DOM adapter](ui/dom.blood), and [theme tokens](ui/theme.blood) |
| [TypeScript host](src/) | Browser events, file access, local storage, viewport rendering, and picking |

### Build and test

After editing Blood source, rebuild the affected package with `pnpm kernel` or `pnpm ui:build`.

| Command | Result |
| --- | --- |
| `pnpm build` | Checks, tests, and compiles both Blood packages, verifies their WebAssembly interfaces, type-checks the host, and produces `dist/BloodForm.html` and `dist/KernelGallery.html` |
| `pnpm gallery` | Rebuilds both Blood packages and the offline gallery |
| `pnpm test` | Runs CAD, export and CAM simulation tests against the compiled kernel |
| `pnpm ui` | Runs the Playwright suite against the built workbench and tests the local agent with an isolated CLI |
| `pnpm verify` | Runs the full build, model tests, and browser tests |
| `pnpm artwork` | Regenerates the logo PNGs and workbench screenshots from a completed build |

Browser tests and artwork generation use Chrome by default.

### WebAssembly interfaces and dependencies

The kernel imports one output callback, `cad_receive`. The compiled UI has no WebAssembly imports. The build checks both interfaces and verifies BloodUI source files against the checksums in [ui/registry.json](ui/registry.json).

The registry records the [upstream BloodUI base](https://github.com/withden/blood-ui/tree/8e6415f5ee491d1eb2cfb272db10372e0cf69ab9) in `revision` and the local BloodUI commit in `localRevision`. The sources in [ui/src/](ui/src/) include named field text options and updated copy behavior for the textarea and toast palettes. Builds use these files directly. For Blood 0.0.25 compatibility, the accordion imports `Token`, `Spring`, and `Pose` from `motion`. See the [third-party notices](public/THIRD-PARTY-NOTICES.txt).

### Optional design agent

The design agent uses a local CLI to propose edits. It runs through the development server and is unavailable in the standalone build.

1. Sign in through a CLI that supports the login check and read-only, schema-constrained execution defined in [scripts/agent.ts](scripts/agent.ts).
2. Set `BLOODFORM_AGENT_BIN` in a private `.env.local` file to the executable name or absolute path. Keep credentials in the CLI's own store.
3. Restart `pnpm dev`, open the printed `127.0.0.1` URL, and select **Agent**.

Each request includes the prompt, project, selection, measurements, diagnostics, and recent chat history. **The CLI may send this data to its configured service.**

Blood evaluates proposed edits before preview. If validation fails, the agent can retry once with the diagnostic. Choose **Apply changes** to commit the proposal as one undoable edit or **Discard** to leave the project unchanged.
