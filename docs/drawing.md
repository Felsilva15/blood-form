# Drawing sheets and exports

Finish the active edit in **Model** or **Assemble**. Press **/** and choose **Export drawing DXF**. Set **Scale**, choose **Show dashed** or **Hide** for hidden edges, and choose the dimension type. Model also offers **Diameter** and **Radius**. Add an optional section or circular detail, or combine both. Click **Export DXF**.

The file captures the evaluated part or assembly at export time. Export again after editing the model. The command leaves the model, selection and undo history unchanged.

## Named sheets

Search for **Drawing sheets** in Model or Assemble. Name the sheet, enter an optional revision, choose landscape A4, A3 or US Letter, then set the scale and view options. **Save sheet** checks that all the views, dimensions, section marks and title block fit. If the drawing is too large, reduce the scale or choose a larger page. A failed save leaves the previous sheet intact.

Select a saved name to edit it. Save with the same name to update it, or change the name to save a copy. Use the download icon beside a saved name to export its DXF. The export uses the saved settings and the current geometry. Save any edits to the form first. You can undo saves and deletions. The project file stores up to 32 sheets across the two workspaces. Part sheets appear in Model and assembly sheets in Assemble.

The DXF uses millimeters in model space. Its extents cover the paper, with a 10 mm inset border and a 16 mm title strip on layer `FRAME`. The strip shows the name, scale multiplier, paper size, unit and revision. Name and revision allow 40 and eight printable ASCII characters respectively, excluding percent and backslash to prevent DXF text escapes.

Download **Slide rail drawing set** from the gallery. **Shop** has overall dimensions at 1× on A3. **Outline** has just the visible edges at 0.5× on Letter. Edit the plate width, export each sheet again and compare the lengths. **Sectioned guide block** is a smaller example for adding a section through two windows.

## Templates and view arrangement

Choose **Drawing templates** in command search. Save a named part or assembly sheet as a template. Switch to a different project in the same workspace and apply the template to create a sheet. Enter a unique sheet name and its revision. The new geometry must fit the original scale. Undo removes the new sheet. Deleting a local template leaves existing sheets alone.

The library holds up to 32 templates in this browser. Names are case insensitive within a workspace. A template can measure extents. Dimensions tied to specific points or circular features need a project sheet. The source revision and model geometry stay in the original project.

Choose **Arrange drawing views** to preview a layout for a new or saved sheet. Set the paper and scale. Use **Back** to adjust the settings, save or update a sheet, or export DXF once. The layout accounts for labels, dimensions, notes, sections, details and tables. It tries aligned views first, then smaller gaps. A failed fit leaves the original sheet intact. The arranger preserves scale, orientation and individual view scales.

## Export and print

Press **/** after finishing the current edit. Choose **Export drawing PDF**, **Export drawing SVG**, **Export drawing PNG** or **Print drawing sheets**. Choose a saved sheet or set up a new view for this output. PDF and print also accept all saved sheets in the current workspace, in project order. A failed sheet cancels the whole job. SVG and PNG take one sheet at a time.

Reopen **Slide rail drawing set**. Export both sheets to PDF. Page one is A3 landscape at 1×. Page two is US Letter landscape at 0.5×. In print preview, select actual size or 100% and turn off fit to page. The browser and printer must support the selected media. A 40 mm edge at half scale spans 20 mm in the PDF and SVG. The PNG uses six pixels per millimeter, so that same edge spans 120 pixels.

### One-off views

- **Auxiliary view** looks along a nonzero normal. Set the roll in degrees to rotate the projected axes. A quarter turn swaps the width and height.
- In Model, **Flat pattern** shows developed stock, openings, bend directions and allowances. Compare **Slotted Z bracket** and **Refolded latch carrier** to the cutting DXF. A 90° bend with 3 mm inside radius, 2 mm stock and K = 0.4 has a neutral arc of 5.96903 mm.
- In Assemble, **Balloons and parts list** labels visible occurrences in the solved assembly. Try **Twin bushing section**. Suppress a member and export again to regenerate the table. If members hide each other or the leaders cannot fit, change the placement, scale or page size. An ambiguous leader prevents export.

## View layout

By default, the DXF contains three orthographic views in model space, in millimeters. It uses third-angle projection. The front view starts at the lower left. The top view aligns above it and the right view aligns to its right. Both gaps are 20 mm on the sheet at every scale.

| View | Looking from | Horizontal | Vertical | Visible layer | Hidden layer |
| --- | --- | --- | --- | --- | --- |
| Front | −Y | X | Z | FRONT_VISIBLE | FRONT_HIDDEN |
| Top | +Z | X | Y | TOP_VISIBLE | TOP_HIDDEN |
| Right | +X | Y | Z | RIGHT_VISIBLE | RIGHT_HIDDEN |

Scale is a multiplier from 0.001 to 100. Use 1 for full size or 0.5 for half size. A 40 mm edge at half size is 20 mm in the file. Scale affects the geometry only. The DXF defines hidden lines as 3 mm dashes with 1.5 mm gaps. Each reader can apply its own linetype scale.

Try the **Pocket drawing views** gallery project. A 5 mm deep pocket in a 12 mm plate has a floor 7 mm above the base. The top view shows its opening. Each elevation has two hidden walls and a hidden floor. Hiding those edges leaves only the visible outlines.

### Position individual views

Open **View layout** in either drawing dialog. Leave all its fields blank to keep the original aligned layout. To return to the original layout later, clear the fields for every view and save the sheet again.

- Enter **X** and **Y** together to place the lower-left corner of a projected view, in millimeters. X increases rightward and Y increases upward. Dimensions and captions can extend beyond that corner. A section uses the full projected body bounds. A detail uses its enclosing square.
- On a named sheet, measure from the lower-left corner of the paper. Keep the entire drawing at least 15 mm from the left, right and top edges and 31 mm above the bottom edge to clear the frame and title block. For quick export, the automatic front view starts at (0, 0). Negative coordinates are allowed. Both dialogs accept coordinates up to 1,000,000 mm in magnitude.
- Give **Front**, **Top**, **Right** or **Section** an individual scale from 0.001 to 100. This replaces the sheet scale for that view. Leave it blank to follow the sheet scale. **Detail** uses the parent view's scale times its magnification. Select a section or detail first to reveal its fields.
- Add an optional **note** of up to 48 printable ASCII characters per view, excluding percent and backslash. Notes follow the view and appear below its caption on the `VIEW_LABELS` layer.

For example, set Top X to 45, Top Y to 120 and Top scale to 2 on a 40 × 20 × 10 mm block. Its plan spans (45, 120) to (125, 160). The width dimension still reads 40 mm. Changing the block width to 45 keeps the same lower-left anchor and extends the view to X 135.

Customized sheets label each view with its scale. The frame says **SEE VIEWS**. Unplaced neighbors follow the front projection with a 20 mm gap between their occupied areas. The section and detail follow to the right. BloodForm checks conservative rectangles around each projection and its text, dimensions, detail marker and section arrows. Leave more than 2 mm between these rectangles. Two outlines can appear separate while their annotations still conflict. Adjust positions or scales and retry if views overlap or no longer fit after a model edit. Automatic placement does not search all possible packings.

Download **Bushing seat layout** in the gallery and export **Seat inspection**. The plan shows the counterbore at 2×, the front at 1.5× and Detail B at 6×. Change the seat diameter and re-export to compare the section and enlargement.

## Hole tables

In **Model**, expand **Hole table** in either drawing dialog and choose a **Hole view**. A leader at each visible mouth identifies the corresponding row. The drawing regenerates the table from the current part on every export. A named sheet saves the settings. Choose **None** to remove its table.

- **Table zero** uses the lower-left corner, upper-left corner or center of the projected bounding box, or the projected model origin. X increases rightward and Y upward in the selected view. For example, a hole 12 mm below the top edge has Y = −12 with **Upper left** and **mm**.
- **Hole order** sorts by increasing Y then X for **Rows**, X then Y for **Columns**, or pilot diameter then Y and X for **Diameter**. IDs H01 through H24 follow that order. They can change after editing or suppressing a hole.
- **Table units** selects mm or inches for model lengths, independent of drawing scale. The DXF and sheet placements remain in millimeters. X and Y locate the hole center. DIA gives the pilot diameter. DEPTH is the total blind depth including the seat, or THRU. SEAT shows counterbore diameter × depth (CB), countersink diameter × included angle in degrees (CS), or a dash. BACK indicates a seat on the far side of a through hole.
- Leave **Table X** and **Table Y** blank for automatic placement, or enter both coordinates of the table's lower-left corner in sheet millimeters. The view layout checks include the leaders, table and frame. If the table conflicts with a view, move it, reposition the views or choose a larger sheet. If labels conflict, enlarge the hole view. The layout tries a limited set of leader routes and table positions.

Use one rectangular or cylindrical blank with 1–24 complete openings on the selected face. The hole axes must be parallel to the viewing direction. Supported cuts include simple circular pockets, patterns, blind and through drills and single counterbores or countersinks. The kernel verifies each mouth against the evaluated face. A blind bore opening only on the back gets no row. For opposing blind bores separated by a web, the row reports the near-side bore. Partial openings, mixed axes, extra steps, posts, assemblies and unrecognized stock are unsupported. The printed mouth must span at least 0.5 mm. Put circular details, circular dimensions and point-based dimensions on a different projection from the leaders.

Try **Bridge drill schedule** in the gallery. Export **Drill setup** for millimeter coordinates from the lower left and **Center coordinates** for signed inch coordinates sorted by diameter. Change the mounting pitch and export both sheets again.

## Overall dimensions

**None** is the default. **Overall** adds three linear dimensions on the `DIMENSIONS` layer. Width (X) appears above the top view, depth (Y) below the right view and height (Z) to the left of the front view. Each value measures the full projected extent of the evaluated geometry along that world axis. Dimensions on curved surfaces follow the tessellated boundary.

Try **Dimensioned fixture stop** at scale 0.5. The width spans 27 mm in the drawing while the label reads 54. The other two labels read 22 and 13.5. All three values are in millimeters.

The [dimension writer](../kernel/cad/drawings/drawing_dimensions.blood) emits DXF `DIMENSION` entities with a `BF_MM` style. Its linear factor is the inverse of the sheet scale. A separate anonymous block for each dimension contains two extension lines, a dimension line, two filled arrowheads and centered 2.5 mm text. Below 7 mm of printed span, the arrows move outside the extension lines. Labels use up to eight decimal places and omit trailing zeros.

## Linear dimensions and tolerances

In **Drawing sheets** or **Export drawing DXF**, choose **Linear X**, **Linear Y** or **Linear Z** in **Dimensions**. This places one dimension on the same view as the corresponding overall dimension. The value is the absolute separation along that axis. For a diagonal pair, each axis gives a different component of the separation.

In Model, **Measure from** starts at the minimum extent and **Measure to** ends at the maximum extent. Choose a construction point for either or both references. Small crosses mark the projected points. To measure hole spacing, create a **Round center point** on each circular sketch and select those two centers. Assembly drawings measure between the two extents of the solved assembly.

To apply a tolerance, enter the **Upper tolerance** and **Lower tolerance** as nonnegative amounts in millimeters. For a nominal 40 mm dimension, upper 0.03 and lower 0.01 specify limits of 40.03 mm and 39.99 mm. Equal amounts use ±. Leave both values at zero for a plain dimension. Amounts can have up to eight decimal places and cannot exceed 10,000 mm. The lower amount cannot exceed the nominal dimension.

- The sheet stores feature links and tolerance amounts. Each export resolves expressions and point locations against the current model. Moving a feature in the tree keeps the sheet linked to the same point. Edit the sheet before deleting a point it uses.
- A point must be active and project inside the view's bounding rectangle. A missing or suppressed reference, a zero projected span or a span below geometric tolerance prevents export. A failed save leaves the earlier sheet intact.
- The DXF includes the projected witness coordinates and the nominal dimension in a native `DIMENSION` entity. The `BF_MM` dimension style carries the tolerance flags, upper and lower amounts and the inverse scale factor. The anonymous block provides the arrows, point markers and text for readers that display the geometry directly.

Try **Toleranced pin spacing** in the gallery. **Pin spacing** measures 40 mm along X at half scale. **Stagger** measures 12 ±0.05 mm along Y. Change the second pin sketch to X = 17 mm and Y = 3 mm. Export the two saved sheets again to see 37 mm and 9 mm.

## Circular dimensions

In **Model**, open **Drawing sheets** or **Export drawing DXF** and choose **Diameter** or **Radius** under **Dimensions**. Choose the **Circular feature** that made the edge. For a sketch-based cut or extrusion, choose the operation that used the sketch. Enter a **Rim number** and optional upper and lower tolerances in millimeters.

| Feature | Rim numbers in local profile coordinates |
| --- | --- |
| Cylinder or round cut | 1 for the complete circle |
| Face drill | 1 for the bore, 2 for a counterbore or countersink mouth |
| [Molded boss](molding.md) | 1 for the pilot at the tip, 2 for the outside at the tip. Both follow wall draft |
| Slot or capsule | 1 for the positive end of the long axis, 2 for the negative end |
| Rounded rectangle | 1 at upper right, then counterclockwise through 4 at lower right |
| Extruded sketch with verified circular arcs | Count the arcs from 1 in sketch contour order, skipping straight edges |

Diameter requires a complete circle. Radius also accepts the individual arcs in the table. The sheet chooses the top, front or right view that looks straight at the rim. The center mark, leader and text follow the projected position and sheet scale. The dimension and tolerances stay in model millimeters. The diameter symbol uses the DXF escape `%%c`.

Try **Pivot arm callouts** from the gallery. **Bearing fit** shows a 6 mm bore at twice actual size. **Return end** shows R9 ±0.05 on the opposite end. Change the bore diameter to 7 mm and the arm length to 20 mm. Export the two sheets again to see the 7 mm diameter and 10 mm radius.

The [Blood solver](../kernel/cad/drawings/drawing_circle.blood) uses the evaluated source radius. For a sketch arc it recovers the center and radius from the chord and signed arc height. The exported outline still follows the tessellation. The solver checks every projected chord for visibility on the linked feature, even if the sheet shows hidden lines. A coincident edge of a different feature cannot replace a missing edge.

The entire rim or selected arc must remain visible in one principal view, with its center inside that view. An oblique, suppressed, covered or clipped rim prevents export. This option supports one measurement per part sheet on a single straight extrusion, cut or face drill. A [direct circular cut pattern](drawing-annotations.md) can also target one grid cell or circular station. Tapered or beveled profiles, later body transforms and assembly callouts are outside its scope. After changing a profile's contour order, check the selected rim number again.

The [DXF writer](../kernel/cad/drawings/drawing_circle_dxf.blood) emits a radial or diametric `DIMENSION` on `DIMENSIONS` with a center cross, filled arrows, leader and external text in its display block. It uses the same inverse scale factor and tolerance style as a linear measurement. The project retains the feature link. Export again after model edits to refresh the file.

## Section A-A

In **Model** and **Assemble**, **Section view** defaults to **None**. Choose **Right (X)**, **Front (Y)** or **Top (Z)** for a fourth view. Set **Section position** to a percentage strictly between 0 and 100. It measures from the lowest to the highest coordinate of the rebuilt part or positioned assembly on that axis. Editing a part or moving a component can shift the plane on the next export.

| Section | Trace on | Retained side of the cut |
| --- | --- | --- |
| Right (X) | Front | Lower X |
| Front (Y) | Top | Higher Y |
| Top (Z) | Right | Lower Z |

Two A arrows mark the viewing direction on the parent view. The section appears to the right of the drawing at the same scale. Its caption includes the signed model coordinate in millimeters. The section shows the cut and visible edges behind it. **Hidden edges** applies only to the three original views.

Try **Sectioned guide block** with **Top (Z)** at 50%. The caption reads Z = 6 mm. Both windows stay clear of the hatch. Increase the block height to 18 mm and export again to see the cut move to Z = 9 mm.

In **Assemble**, try **Twin bushing section**. Open **Drawing sheets** and export **Bearing seats**. The Z = 6 mm section shows the housing and two brass sleeves. Three separate hatches leave the bores and annular clearances open.

The [assembly section](../kernel/cad/assembly/assembly_section.blood) uses one world plane for every unsuppressed occurrence, including the positioned parts of nested assemblies. Each member crossed by the plane gets its own hatch. Members wholly behind the plane remain visible where other solids do not obscure them. Changing the camera or hiding a component in the viewport does not change the section.

Members may share a cut edge, and one can fit inside another member’s opening. If the cut passes through overlapping material, export stops. Move the section or correct the placement before trying again. This check covers only the cut plane. Use **Check interference** to inspect the whole assembly.

The [section projection](../kernel/cad/drawings/drawing_section.blood) uses the same validated split as section curves. The cutting plane must cross material and produce two closed results with unambiguous loops. A plane passing entirely through the gap between two bodies fails. The section follows the tessellated boundary, including around curved holes.

The [DXF writer](../kernel/cad/drawings/drawing_hatch.blood) links each associative ANSI31 `HATCH` to closed `LWPOLYLINE` boundaries. Each path refers to its boundary and each boundary has a reactor for the hatch. Normal island detection keeps holes clear and fills nested material. Part hatching runs at 45°. Assembly hatching alternates between 45° and 135° in occurrence order. The pitch is 3.175 mm, clamped between 1/2048 and 1/4 of the larger projected span of the part or each individual cut member. DXF associativity links the hatch to its outline within the exported file. Re-export to incorporate project changes.

| Layer | Contents |
| --- | --- |
| SECTION_REFERENCE | Dashed cutting trace and arrows |
| SECTION_TEXT | A labels and section caption |
| SECTION_OUTLINE | Closed cut contours |
| SECTION_HATCH | Associative material pattern |
| SECTION_BEYOND | Visible edges of the remaining solid |

## Detail B

In either workspace, open **Drawing sheets** or **Export drawing DXF**. Choose **Top**, **Front** or **Right** in **Detail view**. Leave it at **None** to keep the original views.

1. Set **Center from left** and **Center from bottom** to percentages from 0 to 100. For example, 75 and 50 put the center three quarters of the way across the parent view at mid-height.
2. Enter **Detail diameter** in model millimeters, from 0.01 to 10,000. A dashed circle and a B label identify the crop on the parent view.
3. Set **Magnification** above 1 and up to 100. It multiplies the scale of the chosen parent view. A 12 mm crop at sheet scale 0.5 and magnification 3 appears in an 18 mm circle labeled `SCALE 1.5x`.

The enlargement appears on the right, after any section view. A sheet stores one parent view and crop. Each export locates its center from the current projected extents, including active assembly placements. If you move a hole independently of those extents, adjust the center to follow it.

The [detail calculation](../kernel/cad/drawings/drawing_detail.blood) clips the parent view's finished lines against the exact circle. Visible and dashed edges retain their visibility. With **Hidden edges** set to **Hide**, a region containing only hidden edges is empty. The detail shows model geometry without dimensions, section marks or hatching. Curved model edges keep their original tessellation. Increasing magnification enlarges the individual segments.

An empty crop or a tangent touching just one point cannot produce a detail. Move the center or increase the diameter to include an edge. The parent circle and B tag must also clear adjacent views. If they cross the space between views, move the center inward, reduce the diameter or lower the sheet scale. Paper fit includes the enlarged circle, leader and caption.

Try **Locator seat details** in the gallery. **Seat detail** enlarges the right-hand counterbore four times in the top view. **Shoulder detail** combines a section with a six-times enlargement from the front. Edit the counterbore depth and export again to move the dashed shoulder.

| Layer | Contents |
| --- | --- |
| DETAIL_REFERENCE | Dashed parent circle and B leader |
| DETAIL_TEXT | B tag and caption with parent view and effective scale |
| DETAIL_OUTLINE | Circular boundary of the enlarged view |
| DETAIL_VISIBLE | Visible edge segments clipped to the circle |
| DETAIL_HIDDEN | Clipped hidden segments when dashed edges are enabled |

## Geometry and limits

The [Blood kernel](../kernel/cad/drawings/drawing.blood) rebuilds the part or evaluates the assembly's mates and component histories. It checks the closed boundaries and projects the result along the model axes. Changing the camera leaves the sheet unchanged. An assembly drawing includes all unsuppressed placements, including any hidden only in the viewport. An empty assembly, an open sheet or a sketch alone cannot supply a drawing.

The [visibility calculation](../kernel/cad/drawings/drawing_visibility.blood) discards planar triangulation edges. It retains silhouettes, edges between distinct planar supports and creases of at least 8°. Other shallow joins can disappear. Curves appear as straight segments at the model's tessellation resolution. Linear dimensions measure one projected separation per sheet. Angular dimensions and paper-space viewports are unavailable.

For each edge, the kernel clips its projected interval against triangles facing the observer and determines where the triangle is closer. A foreground feature can hide just the middle of an edge. At a coincident projection, visible lines take priority. Contiguous collinear intervals of the same style merge.

The input limit is 1 MiB and the combined body limit is 50,000 triangles. Each view allows up to 100,000 interval endpoints and 16,000 output lines. All views share a limit of 20 million visibility, line matching and section overlap checks. The section also limits the retained body to 50,000 triangles, cut contours to 16,000 vertices in total and visible edges behind the cut to 16,000 lines. The DXF limit is 4 MiB. A failed query returns no partial drawing.

## Integration

`engine.drawingDxf(features, scale = 1, hidden = true, dimensions = false, instances?, components?, section?, frame?, annotation?, detail?, views?, hole_table?)` returns DXF bytes. Pass the project's instances and component library to draw the assembly. Omit instances to draw only the part. For a part or assembly section, pass `{ axis, percent }` as the seventh argument. X, Y and Z correspond to axis 0, 1 and 2. For a [landscape frame](../kernel/cad/drawings/drawing_paper.blood), pass `{ paper, name, revision }` as the eighth argument. Omit the frame to export unbordered views.

For a [linked linear dimension](../kernel/cad/drawings/drawing_annotation.blood), set `dimensions` to true and pass `{ axis, from, to, upper, lower }` as the ninth argument. X, Y and Z correspond to 0, 1 and 2. Each endpoint is a one-based construction point feature number or zero for the default extent. Assembly endpoints must both be zero. Omit `annotation` to retain the three overall dimensions.

For a linked diameter or radius, pass `{ axis, from, to: 0, rim, upper, lower }` instead. Axis 3 selects diameter and 4 selects radius. `from` is the one-based feature number of the solid operation. The optional `rim` defaults to 1. The [circular dimension tests](../tests/drawing-circles.test.ts) check visibility, tolerances, scale, reference changes and view placement. The [offline workflow](../tests/drawing-circles.spec.ts) covers both named sheets and quick export.

For a [circular detail](../kernel/cad/drawings/drawing_detail_dxf.blood), pass `{ view: 'Top', u: 75, v: 50, diameter: 16, magnification: 4 }` as the tenth argument. The other view names are `'Front'` and `'Right'`. The [detail tests](../tests/drawing-detail.test.ts) cover clipping, tangency, assembly occlusion and paper fit. The [offline workflow](../tests/drawing-detail.spec.ts) checks saved sheets and quick export after model edits.

For [custom placement](../kernel/cad/drawings/drawing_layout.blood), pass an optional eleventh argument such as `[{view: 'Top', x: 45, y: 120, scale: 2, note: 'Check bore'}]`. Each entry uses a unique view name from `Front`, `Top`, `Right`, `Section` and `Detail`, with at least one override. The optional v1 sheet field is also called `views`. Per-view dimension styles use the inverse of the printed scale for the corresponding projection. The [layout tests](../tests/drawing-layout.test.ts) cover clipping, references, placements and model dimensions. The [offline tests](../tests/drawing-layout.spec.ts) exercise saving, reopening and quick assembly export.

For a [hole table](../kernel/cad/drawings/drawing_holes.blood), pass an optional twelfth argument such as `{ view: 'Top', datum: 'Lower left', sort: 'Rows', units: 'mm' }`. Optional `x` and `y` specify manual placement. The v1 sheet field is `hole_table`. Printed cells and grid lines use `HOLE_TABLE`, label text uses `HOLE_LABELS` and arrows use `HOLE_LEADERS`. The [table tests](../tests/drawing-holes.test.ts) check coordinates, side selection, counterbores, countersinks and leader fit. The [offline tests](../tests/drawing-holes.spec.ts) cover quick export and linked sheets after reopening and editing a part.

The `cad_drawing_dxf` export accepts the corresponding JSON fields. It returns the required byte count when the buffer is too small and a negative status on failure.

The [projection tests](../tests/drawing.test.ts) check placement, layers, duplicate lines, visibility, invalid input and units. The [section tests](../tests/drawing-section.test.ts) check winding, hatch links, retained geometry, markers, scale and invalid inputs. The [assembly section tests](../tests/assembly-section.test.ts) cover nested members, rotations, contact, overlap, pitch and occlusion. The [offline assembly workflow](../tests/assembly-section.spec.ts) checks saved settings, re-export and failed saves. The [offline workflow](../tests/drawing-section.spec.ts) checks that model edits move the cut without export changing the project. The [annotation tests](../tests/drawing-annotations.test.ts) check projected coordinates, dimension styles, link updates and invalid spans. The [offline annotation tests](../tests/drawing-annotations.spec.ts) cover saved part and assembly sheets. The [dimension tests](../tests/drawing-dimensions.test.ts) verify definitions, geometry, model measurements and placement across scales. [Native projection](../kernel/cad/drawings/drawing_tests.blood) and [dimension](../kernel/cad/drawings/drawing_dimensions_tests.blood) tests cover depth crossings, translated views, short buffers and rejected input.
