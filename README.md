<h1 align="center">
  <img src="brand/BloodForm.svg" width="340" alt="BloodForm">
</h1>

**BloodForm** is a parametric CAD workbench that runs locally in your browser. Change a sketch dimension and BloodForm updates the dependent features and every linked instance in the assembly.

BloodForm is an independent, experimental community project. Its CAD kernel, test gallery and [BloodUI](https://github.com/withden/blood-ui) interface are written in [Blood](https://blood-lang.org/) and compiled to WebAssembly.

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

## Kernel gallery

Open `dist/KernelGallery.html` after a build, or visit `/gallery/` on the development server. The [Blood runner](kernel/gallery/runner.blood) evaluates all 217 [test cases](kernel/gallery/catalog.blood) in the same kernel as the workbench. Filter by operation, outcome or result type, select a case to rotate the model, and expand **Case input** to see the dimensions. **Run again** rebuilds every result.

Try **Counterbored hub** for an analytic solid, **Oblique cavity split** for a section through a void, or **Conflicting lengths** for a rejected sketch. Use **Save project** on an editable example to open its history in the workbench. Completed solids also offer STEP and STL downloads. For an open NURBS face, try **Quarter cylinder** and choose **Save STEP**. The [kernel guide](docs/kernel.md) explains the geometry checks. See [kernel coverage](docs/kernel-status.md) for supported operations, known limits and validation results.

In **Fillets**, try **Four corner radii** for [independent polygon fillets](docs/fillet-prism.md) or **Rounded spherical scoop** for a [toroidal blend](docs/seam-finishes.md). In **Shells**, open **Drafted chute** to see [several faces removed together](docs/multi-shell.md). In **NURBS**, **Two rings through a torus** shows [intersection discovery without starting points](docs/geometry-queries.md#finding-patch-intersections-without-seeds).

For free-form modeling, filter by **Patch solids** to inspect **Domed block** and **Arched window frame**. In **Trim**, try **Cross on a saddle** for a Boolean on a curved surface. In **Thicken**, compare the faceted **Windowed liner** with the spline geometry of **Translated circular arc** in **Patch solids**. These cases are available through the gallery and kernel API.

![BloodForm kernel gallery showing solid and surface test cases](docs/kernel-gallery.png)

## Modeling

Open **Design**, the first icon in the modeling toolbar, to switch between **Model** and **Assemble** in the same document. **Home → New assembly** starts a separate blank document.

Select a ribbon tab to change the tools below it. [**Insert**](docs/insert.png) adds solids and sketch-based features in Model. **Inspect** shows measurement tools, **Manage** handles project files and exports, and **View** controls the camera and display. Select the first tab to return to the active mode’s tools. Use **/** or **Search commands** at the top right to find a tool.

The file controls are at the top left. Click **+** at the bottom left to add a numbered **Part Studio**. **Home → New assembly** opens an assembly tab. Each project has its own history and camera. Use the pencil on the active tab to rename it. The browser restores open projects and the active tab on reload. **File → Save project** downloads the active project only.

![Open Part Studios and an assembly in the bottom bar](docs/projects.png)

The bottom right shows **Agent**, appearance settings and the current tool status.

The **Model browser** docks on the left. Type in the filter above the feature history or use the filter icon to pick a category. **Parts** and model details stay at the bottom while you scroll. Drag the right edge to resize the sidebar or collapse it for more drawing space.

### Create a part and a linked instance

1. Click **+** to the left of the document name in the bottom bar or choose **File → New part**. Select **Top** under **Origin** in the Browser and choose **New Sketch**. The view aligns with the sketch plane.
2. Choose **Rectangle**. With **Snap** enabled, click near the origin to place the first corner, then click the opposite corner. Set **Width** to **80 mm** and **Length** to **40 mm**. Click the green check to accept the sketch.
3. Select the shaded region, choose **Extrude**, and accept the default depth of **1 in**.
4. Double-click **Extrude 1** and change **Depth** to **2 in**. The preview should show a volume of **162.56 cm³**. Accept the edit.
5. Choose **Design → Assemble**, select **Insert → Part 1**, and accept the placement. Return to **Design → Model** to edit the source part.

| Sketch on the Top plane | Preview the extrusion |
| --- | --- |
| ![Rectangle with its first corner snapped to the origin](docs/sketch.png) | ![Extrusion with the depth set to two inches](docs/extrude.png) |

Snapping sets the initial position without adding a constraint. Press **Backspace** to reposition the first point, or draw a two-point profile by dragging. For a polyline, click each vertex and press **Enter** to close the loop.

### Constrain and shape a sketch

For a closed polyline, open **Constraints** to pin a vertex, set an edge length, or relate two edges. The [constraint guide](docs/constraints.md) covers the editor and solver.

Select a sketch in the tree and open **Solid**. **Revolve** turns the profile 0.1° to 360° about a line parallel to sketch Y at **Axis X**. Keep the profile to the right of the axis. A straight edge may lie on the axis. **Sweep** follows a straight path set by depth and end offsets. **Loft** connects the sketch to a uniformly scaled parallel copy. Each operation supports Join, Cut and Intersect.

Choose [Path sweep, Multi-section loft or Screw sweep](docs/rails.md) for bends, twist or helical motion. In a path or loft, **Add station** extends the list. Each position is measured from the initial sketch center. Try **Three-axis miter**, **Twisted transition** or **Raised thread** from the gallery.

### Edit a solid

Open **Solid → Body tools**. [Shell](docs/shell.md) removes a face and leaves a wall of the specified thickness. **Hollow body** keeps a sealed cavity. **Offset body** moves all eligible supports and **Thicken face** extends one planar support. For **Move body**, **Mirror body** or **Scale body**, select **Keep original** to join, subtract or intersect a transformed copy.

Select a rectangular block in the tree and choose **Round block** to apply one radius to its twelve edges. The **Three-way corner blends** gallery case shows the cylindrical walls and spherical corners.

### Inspect a section

Choose **Section → Custom**. Enter the X, Y and Z components of a nonzero plane normal. **Position** sets the percentage along that direction. Choose **Negative** or **Positive** to inspect either half. Use **Save STEP** or **Save STL** to export the visible half. Press **Esc** to restore the complete part. The split is temporary.

### Cut a pocket

Right-click a planar face and choose **Pocket**. Draw a closed profile and accept the sketch to open the [cut preview](docs/pocket.png). Face-based pockets default to a depth of **5 mm**. Adjust the depth or choose **Through all**, then accept the cut.

The sketch and pocket remain separate features. To add material, select the face, choose **Sketch**, and use **Extrude** on the accepted region.

Sketches follow their supporting face, including pocket floors and flat walls. Suppressing or removing the support deactivates the sketch. If a cut divides a face, the remaining regions share the original sketch origin.

### Edit features and finish edges

Double-click a feature to edit it. Use the green check to accept a preview or **Esc** to cancel it. Right-click a feature and choose **Show dependencies** to inspect its references or **Roll to here** to review an earlier state.

Select edges before or after starting **Fillet** or **Chamfer**. Click an edge to toggle it in the preview, or use **×** to remove a reference. For eligible straight edges, expand **Variable radius** or **Unequal setbacks** to set the second value. A zero second value uses the initial size for both. Accept the preview to create one feature for the selected set.

Selectable edges turn orange on hover. They include hole rims, pocket openings, floor edges, upright corners, sharp chamfer boundaries, and exposed ends of prism fillets. Smooth tangent seams have no selectable edge.

## Files and exports

Use **Home → Save** or **File → Save project** to download an editable `.bloodform` file with feature history, assembly placements, and mates. **File → Open project…** accepts valid v1 projects up to 1 MB, including `.bloodcraft`, `.bloodcad`, and `.json` files.

**Home → Save As** downloads a named copy without renaming the active design. **Home → Design properties** shows the material, default extrusion units, feature count and instance count.

### Export geometry

Accept or cancel the current edit, then choose **File → Export**. STEP and STL require a solid.

| Format | Menu command | Output |
| --- | --- | --- |
| STEP AP214 | **Solid as STEP** or **Assembly as STEP** | Solids in millimeters. Each unsuppressed assembly instance retains its position as a separate solid. Mates are omitted. |
| STL | **Solid as STL** | Binary triangle mesh of the part or assembly. Interpret the unitless coordinates as millimeters. |
| DXF | **Selected profile** | The selected 2D profile in Part Studio, before solid operations and edge finishes. |

You can also right-click a part and choose **Export STEP**. Expand **Mass properties** to see the geometry type. **Analytic** preserves supported rotational surfaces, including stepped bores, drilled plates, circular rim treatments and selected intersections of cylinders and spheres. **Faceted** merges connected coplanar triangles into planar faces with shared edges. Curved walls in those models remain faceted. BloodForm does not import STEP files.

### Browser storage

BloodForm autosaves one project per server address and port when browser storage is available. Standalone files may have separate storage. **Save a project file before switching addresses, moving the standalone build, or replacing the current project.**

On the same address and port, BloodForm can copy a previous v1 autosave and theme while preserving the original data and any newer project.

**Home → Recent projects** keeps local copies of up to six projects you open or save. **Recover** reopens the last nonempty project you replaced in this tab. Browser storage limits can reduce how many copies survive a reload.

Open **Design** and click **×** beside a view to close it. Choose its name in the same menu to reopen it. Closing a view preserves the document. **File → Clear local document…** removes the autosave, its matching recent entry and the recovery copy, then resets session history after confirmation. Downloaded files and appearance settings remain intact.

## Controls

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

The [reference planes](docs/planes.png) are color-coded by their normal axes. **Right** corresponds to X (red), **Front** to Y (green), and **Top** to Z (blue). The X, Y and Z arrows meet at world zero and rotate with the model. Use the view cube at the top right to align the camera. The status bar shows world coordinates in millimeters. The small cross on a sketch marks its local origin, which can differ from world zero.

## Limitations

- **Sketches** support one closed loop on a reference plane, construction plane, or supported planar face. Rectangles support equal sides and polylines support point and segment relations. Constraints on arcs, splines and separate sketches are unavailable.
- **Part Studio** builds one part. **Assembly** supports up to 32 linked instances of that part, XYZ translation, rotation about Z, and origin-based fastened mates. Motion mates and independent parts are unsupported.
- **Edge finishes** exclude patterned or drafted cuts and arbitrary intersections. A pocket cannot combine an upright edge finish with a flared opening.
- **Mass properties** use analytic volume, area and centroid when available. Sewn and extruded spline solids use numerical integration of the source geometry. Other measurements use tessellated geometry. BloodForm uses millimeters internally.
- **Free-form geometry** supports [NURBS queries](docs/geometry-queries.md), [skins and sweeps](docs/skin.md), [trimming](docs/trim.md), [thickening](docs/thicken.md) and [spline solids](docs/patch-solids.md) in the kernel API. The editor cannot yet trim or join arbitrary surface patches into solids.

Review the [feature coverage table](docs/coverage.md) for operation-specific limits. Verify geometry independently before manufacturing.

## Development

Run `pnpm blood:review` to read the latest commit in a [syntax-highlighted Blood viewer](tools/blood-syntax/). The guide also covers GitHub diffs in Chrome and the VS Code grammar.

The [engineering requirements](AGENTS.md) define the responsibilities of the Blood packages and the browser host. External CAD projects are for reference only.

| Component | Responsibilities |
| --- | --- |
| [CAD kernel](kernel/) | Profile construction, feature evaluation, solid operations, topology, assembly placement, measurements, sectioning, and file conversion |
| [Test gallery](kernel/gallery/) | Case definitions, geometry checks, expected rejections, file validation and project serialization. The [BloodUI gallery](ui/gallery.blood) handles filtering, selection, camera controls and download commands. |
| [Workbench UI](ui/) | [Home](ui/home.blood), [sample projects](ui/home_samples.blood), [Ribbon](ui/ribbon.blood), [Browser](ui/browser.blood), commands, interaction modes, menus, inspectors, the agent panel, the [DOM adapter](ui/dom.blood), and [theme tokens](ui/theme.blood) |
| [TypeScript host](src/) | Browser events, file access, local storage, viewport rendering, and picking |

### Build and test

After editing Blood source, rebuild the affected package with `pnpm kernel` or `pnpm ui:build`.

| Command | Result |
| --- | --- |
| `pnpm build` | Checks, tests, and compiles both Blood packages, verifies their WebAssembly interfaces, type-checks the host, and produces `dist/BloodForm.html` and `dist/KernelGallery.html` |
| `pnpm gallery` | Rebuilds both Blood packages and the offline gallery |
| `pnpm test` | Runs the model and export tests against the compiled kernel |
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
