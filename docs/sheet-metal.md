# Sheet metal channels and brackets

In a new Part Studio, open **Search commands** and choose **Sheet metal channel**. Set the stock dimensions and bend angles, then choose **Accept**. Double-click the feature in the model tree to edit it. The channel must be the first active solid. You can place sketches on the web, straight flanges and end faces, then add or cut material.

## Recover existing bends

Open a channel such as the STEP export of **Inclined gauge rail**. Search for **Recognize sheet metal** to measure the web, thickness, inside radius, flange lengths and signed bends without adding a feature. The report estimates the blank at K = 0.5 because finished geometry alone cannot determine a forming allowance.

1. For imported stock, choose **Convert to sheet metal** and set **Bend edges** to **Existing bends**. Enter the K-factor for your process, from 0 to 0.5. The channel supplies the radius. To change the K-factor later, edit the conversion or set `edge_fraction` in **Parameters**.
2. Select the conversion for **Sheet metal properties**, **Export bend table CSV** and **Export developed DXF**. Use **Unfold sheet** to make [through cuts on the straight walls](#cutting-the-flat-blank-before-refolding) and refold them. Edit the source to change a bend. Existing bends cannot take additional flange features.
3. On a native channel, use **Sheet metal properties** for the authored K-factor and **Unfold sheet** directly.

The gauge rail has a 74 mm web, a 1.5 mm gauge, an 86 mm stock length and a 3.5 mm inside radius. Its 16 mm and 21 mm flanges turn −105° and 60°. At K = 0.32 the blank is 122.462 mm wide.

Recovery requires one uncut, constant-section channel with one or two parallel bends sharing an inside radius. Each bend must match the native angular sampling on both skins and turn 1° to 170° in either direction. Stock length must exceed gauge. Additional bodies, holes, hems, varying radii and incompatible faceting are unsupported. For a single bend, the longer straight is the web. Equal lengths favor the direction closest to world X, then Y. For two bends, the middle straight is the web. The upper normal points toward positive Z, then X or Y on vertical webs.

## Convert a flat solid

**Recognize sheet metal** checks the current solid and reports dimensions and openings without adding a feature. It examines the evaluated boundary, so the source can be an extrusion, a rotated body or a supported STEP import. Use a single rectangular plate with two parallel skins. Thickness must be at least 0.01 mm and strictly smaller than both spans. Through holes, straight slots and sharp rectangular windows are supported, up to 64 openings. Each opening must clear the outside boundary and every other opening.

Flat plate recognition checks all the wall normals, the outer loop and the full stations of each opening. It rejects blind pockets, tapered walls, rounded outer corners and additional bodies. Imported curves must resolve to the supported native profiles. The flat report does not infer a material, K-factor or bend radius.

1. Search for **Convert to sheet metal**. Enter the inside radius and K-factor. The conversion links to the existing geometry. Edit the source plate to change thickness, dimensions or apertures.
2. Choose **Bend edges**. Left and right follow the flat plate edge direction closest to world X, using world Y on a plate normal to X. **Quarter turn** changes to the other edge pair. Dimensions and side names in the development are local to the plate.
3. Use **Edge flange** to extend the stock beyond an edge. The web keeps its original width. Each extension adds a straight flange and the neutral bend allowance to the blank.
4. Use **Sheet bend** to form an edge from existing material. The blank keeps its original width. The web loses the straight flange length plus the bend allowance. Openings that fit on a flange move with it. Any opening touching a bend tangent or entering the bend region blocks the edit.

Either operation can act on the left, right or both sides. Use each side once. The two sides can have different bend directions, angles and lengths. Angles have a magnitude of 1° through 170°. Positive angles bend toward the upper skin, negative angles toward the lower one. The upper normal points toward positive Z, then positive X or Y for vertical plates. The finished web must span at least 0.01 mm and the developed width must stay within 10,000 mm. Set dimensions through **Parameters** using radius and edge_fraction on the conversion and depth and angle on the edge features.

Select a converted sheet feature for **Sheet metal properties**, **Export developed DXF** or **Export bend table CSV** after bending. The DXF includes the openings and all active bends. CSV bend midpoints are in world coordinates. Use **Unfold sheet** to see the extended blank. You can [cut and refold](#cutting-the-flat-blank-before-refolding) with the same limits. On a tilted plate, sketch directly on a flat skin to cut normally to it. Keep other operations outside this sequence. Converted edge features use faceted STEP and STL, while developed DXF keeps true circles and semicircular slot ends.

Try **Converted instrument bracket** in the gallery. Its left flange adds 13 mm plus the allowance. Its right bend uses 16 mm plus the allowance from the existing blank. The two fastener holes end up on the right wall.

## Path flange

Use **Convert to sheet metal** on a flat plate. Before adding any edge bends, search for **Path flange**. Choose the right side, left side or both. **Both** mirrors the profile onto the other edge. Each bend spans the full length of the edge.

- Enter the virtual corners in order. These are the sharp corners you would have before rounding. **Out** measures away from the edge and **Up** measures away from the top of the web. Each coordinate is relative to the same starting edge. Negative values let the path return over the web or bend down.
- To drive the path with a sketch, select a planar open polyline before running the command. Its first point is the local origin, its X direction runs outward and its Y direction runs up. Edit the original guide to update the folded part.
- Try **Folded drawer pull**. Its three points in millimeters are (0, 25), (−35, 25) and (−35, 9). Change the height of the last point to adjust the lip. In **Double return cable tray**, the guide drives both sides. Select the final Refold feature and search for **Unfold sheet** to inspect the four clip windows on the outer strips.

The stock supplies the thickness, inside radius and K-factor. Each turn removes a distance of (inside radius + thickness) × tan(half the absolute turn angle) from both straight legs meeting at that corner. For the first bend the web supplies the first setback. The developed blank replaces each bend with its neutral arc. Changing only the K-factor changes the blank length and bend stations, leaving the folded shape unchanged.

Use 1–16 straight legs and turn 1°–170° in either direction at each corner. Leave at least 0.01 mm of each straight run after the setbacks. The profile must clear the web and itself. Existing holes must stay on the web. To add a window to a folded leg, cut a through opening in the unfolded blank and refold. The whole opening must fit between two tangent lines.

Select the path feature and search for **Sheet metal properties**, **Export developed DXF** or **Export bend table CSV**. In saved projects this feature uses shell kind 41. The stock reference points to the conversion. A linked path uses `reference_b` and a directly entered path uses `rail`.

## Dimensions

The web runs along Y. Its width spans X between the bend tangencies. The origin fields locate the center of the web's bottom surface. Stock length is the length along Y. A flange starts at the first bend tangency and ends at the free edge or the start of a return bend. All dimensions are in millimeters.

- Set the **Right flange** and **Right bend** for the positive X side.
- Set both left fields to zero for a single bend. Otherwise give the **Left flange** a positive length and choose its bend angle separately.
- Measure angles from the flat blank. Positive bends rise toward +Z. Negative bends point down. Each active bend accepts a magnitude from 1° through 170°. Two positive 90° bends produce a U channel. Opposite signs produce a Z bracket.
- Specify the inside radius. The outside radius equals the inside radius plus the stock thickness. Active lengths, thickness and inside radius must each be between 0.01 and 10,000 mm.

The kernel checks whether either return flange reaches the opposite circular bend and rejects touching or crossing edges. Removing a flange leaves sketches on that flange inactive until their support returns.

Use [Parameters](parameters.md#sheet-metal) to drive bends and stock with expressions. [Part configurations](configurations.md) can store changes to dimensions, bend direction and K-factor.

## Hems and returns

In the channel inspector, expand **Hems and returns**. Set **Right hem** or **Left hem** to the straight length past the new bend. An active return needs its parent flange. Set a length to zero to suppress just that return and keep its angle. The return fields accept the same length range as other straight runs.

- **Right return angle** and **Left return angle** measure a further turn from the flange tangent. Choose a magnitude from 1° through 180°. Positive angles turn toward the original top skin and negative angles toward the bottom skin.
- For a U channel with upright flanges, a 90° return makes an inward lip. A −90° return makes an outward lip. At 180° the strip doubles back parallel to the flange. The gap between the skins equals twice the inside radius.
- Both returns share the stock thickness, inside radius and K-factor. The kernel rejects touching or intersecting walls and checks the circular bends for contact between mesh vertices.
- The original straight flange keeps its sketch references. Its free edge disappears when you add a return. Sketches tied to the old tip become inactive. Suppress the return to restore that tip. The return's two flat faces and tip have their own references.

Try **Hemmed rail with mounting lip** in the gallery. An 8 mm open hem on the left faces inward. A 16 mm return on the right folds outward and carries a mounting slot. Select **Rail** and export the developed DXF. It has four bend lines and one slot. The gap inside the hem is 6 mm.

## Perforations

Place the channel first in the history. Before adding other edits, search for **Sheet perforation**. Pick an unused wall and set the grid dimensions. Each pattern pierces just that strip before bending. A pattern on one flange leaves the opposite flange intact, even if their faces line up after folding. The web, each straight flange and each straight return can carry one active pattern. A channel can have up to 64 active holes across these patterns.

- **Across wall** and **Along stock** locate the pattern center relative to the center of that straight strip. Across follows increasing X on the developed blank. Positive offsets move toward the web on a left flange and toward the tip on a right flange. Along follows +Y.
- **Row stagger** is the horizontal shift from the first row to the second. For two or more rows, the first row starts half a shift to the left and the next row sits half a shift to the right. Repeat this pair in order of increasing Y. Set zero for a rectangular grid or a negative value to reverse the shift.
- **Edge clearance** measures from a hole rim to the nearest bend tangent or free edge. Even at zero clearance, holes must stay strictly inside the wall. Each active pitch must exceed the hole diameter, including for staggered rows. Overlapping row bands are unsupported.

Edit dimensions in the inspector or through **Parameters**. Hole diameter uses `width`, clearance uses `thickness` and stagger uses `radius`. Columns and rows use `nx` and `ny`, pitches use `dx` and `dy`, and offsets use `offset_x` and `offset_y`. These keys refer to the perforation feature. The channel keeps its own thickness and bend radius. Part configurations record the wall choice, dimensions and suppression.

Try **Staggered ventilation rail**. Its three columns and four rows create twelve openings. Select **Vents** to see the net stock report or download the developed DXF. Select **Channel** for the original uncut figures.

## Unfold and refold

Search for **Unfold sheet** on a channel with optional perforations. The linked solid keeps the web in place and develops both sides using the channel's bend allowances. Edits to the channel or punches rebuild the flat solid. The developed width must be at most 10,000 mm. Other active operations before Unfold, including ordinary pockets, are unsupported. For supported through cuts use **Export developed DXF** directly.

With the last **Unfold sheet** feature selected, choose **Refold sheet** to suppress it and recover the bent part. Select the suppressed feature and choose **Unfold sheet** to restore it. This shortcut switches representations when the blank has no further cuts.

In **Unfolded mounting rail**, the two flange patterns line up when folded. The flat STEP uses cylindrical holes. The folded STEP uses 128-sided openings. Both versions export the same developed DXF with true circles.

## Cutting the flat blank before refolding

For an opening spanning a bend, use [Refold with bend reliefs](bend-reliefs.md). The following steps cover cuts on straight walls.

1. Start with **Unfold sheet**. You can include earlier **Sheet perforation** features.
2. Use **Hole** or make a sketch on either flat skin, then choose **Pocket** and **Through all**. Circles, sharp rectangles and straight slots can repeat on grids or circular patterns.
3. Search for **Refold sheet** and accept the preview. This adds a linked Refold feature. Every opening maps to its straight section of the sheet. For example, a hole made on the right of a flat U channel pierces only the right flange, even when both flanges would line up with a drill.
4. Select **Refold** for **Sheet metal properties**, **Export bend table CSV** or **Export developed DXF**. The reports include earlier perforations and the new openings. The DXF uses true circles and semicircular slot ends. STEP and STL use the evaluated faceted body.
5. Edit a source cut or its pattern to rebuild the folded result. To switch back temporarily, select the final Refold and search for **Unfold sheet**. Select the suppressed Refold and run **Refold sheet** to restore it.

A cut keeps its position in the flat blank. Changing bend angles, thickness or K-factor can move a bend under an opening. Each opening must fit completely on a straight run and clear every tangent, free edge and other opening. Check all copies. Up to 64 openings are supported across earlier perforations and flat cuts. Leave out blind cuts, rounded rectangles, guide patterns, side-directed tools, solids added after unfolding and intervening body transforms. Keep Refold last for the developed DXF.

The **Refolded latch carrier** gallery project has two round holes on its right flange, one slot on its left and a pair of rectangular windows in the web.

## Flat pattern

Select the channel feature and search for **Export flat pattern DXF**. The DXF describes the nominal blank for this feature. It excludes holes, cuts, bosses and other operations added later in the history. The folded STEP and STL exports include downstream geometry.

Each bend contributes an allowance of `abs(angle in radians) × (inside radius + K × thickness)`. The K-factor locates the neutral axis through the thickness and ranges from 0 to 0.5. It affects the blank only. Choose a value appropriate to the stock and bending process.

The blank width is the web width plus all straight flange and return lengths and the allowance of every active bend. Stock length is unchanged. A closed polyline on **CUT** starts at the blank's lower-left corner, at (0, 0). Lines on **BEND_UP** and **BEND_DOWN** run the full stock length through the midpoint of each bend allowance.

The gallery's **Offset Z bracket** has a 60 mm web, 25 and 18 mm flanges, 2 mm stock, a 3 mm inside radius and K = 0.4. Its bends are 90° and −75°. The blank measures approximately 113.943 × 100 mm.

## Stock properties and bend table

Select the channel in the model tree. Open **Search commands** and choose **Sheet metal properties** to inspect the uncut stock, or **Export bend table CSV** to save one row per bend. Both commands evaluate named dimensions through the selected channel and exclude later operations such as holes and pockets.

Select a **Sheet perforation** or **Unfold sheet** feature instead to include all active perforations through that row. Both reports subtract the exact circular area from the blank and its thickness times that area from both volumes. Surface totals remove both punched disks and include the cylindrical rim. The CSV retains the same column names and bend stations.

Rows follow the flat blank from left to right. The order is **Left hem**, **Left**, **Right**, **Right hem**, skipping disabled bends. The sign of a return angle refers to its flange tangent. The flange dimension measures only the straight section. The neutral radius equals the inside radius plus K times the thickness. The inside arc, outside arc and neutral bend allowance each use the corresponding radius times the absolute angle in radians.

- **Flat start X**, **Flat center X** and **Flat end X** measure from the blank's left edge. The center matches the corresponding bend line in the DXF.
- **Mid X**, **Mid Y** and **Mid Z** locate the midpoint of the neutral arc in the folded model, halfway along the stock length. Moving the channel changes these coordinates while the flat coordinates stay the same.
- **Blank area** measures one face of the developed blank. **Blank surface area** also counts its opposite face and all edges. **Blank volume** equals blank area times thickness.
- **Folded length** follows the middle of the material thickness from tip to tip across the section. **Folded surface area** and **Folded volume** use exact circular bends and constant thickness. The displayed mesh and folded STEP approximate the arcs with chords, so small differences are expected.

The stock totals repeat on each CSV row. Count them once per channel. Lengths are in mm, areas in mm² and volumes in mm³. When K is below 0.5 the nominal blank volume is smaller than the ideal folded volume. The first uses the neutral bend allowance and the second uses constant-thickness geometry. Neither predicts thinning during forming.

## Developed DXF with openings

Start with a channel as the first feature. Add a through hole on the web or sketch a circle, rectangle or slot on either side of the web or a straight flange. Use **Pocket** with **Through all** to cut the sketch through the sheet. Select the channel in the model tree and search for **Export developed DXF**.

The file uses the same blank origin and bend lines as the nominal flat pattern. Openings are on **CUT**. Circular holes stay circular. Slots retain their semicircular ends. The gallery's **Slotted Z bracket** demonstrates one hole on the web and a different opening on each flange.

For repeated openings, apply a grid or circular pattern to the through cut. Alternatively, select the source sketch, choose **Pattern sketch**, then cut through the patterned sketch. A grid is centered on the source. A circular pattern starts on the local positive X axis and turns each copy with its position around the source center. Both use the original sketch plane, including on the underside of a flange. Edit the seed dimensions or pattern spacing and export again to update the DXF.

Every opening needs clearance from the free edges, bends and other openings. For a through cut made after bending, check the full drilling direction. A bore through a U channel that reaches both upright flanges is rejected, even if it fits inside the selected face. A web hole under an inward return can also reach another wall.

Use a history containing one channel and at least one perforation or through cut, or finish with Unfold. This export evaluates the full history, even when you select an earlier perforation. It skips suppressed perforations and suppressed Unfold features. Global XY cuts are evaluated on the web. For a flange or return, sketch on its flat face. A hole through both layers of a 180° hem reaches two walls and cannot be developed. A cut in an outward lip can clear all other walls. The command rejects other hidden features, nested and path patterns, sketch constraints, chamfers, rounded rectangles, partial-depth pockets, added material, transforms and other unsupported operations. If even one copy touches an edge or another opening, the entire export stops. The nominal blank remains available through **Export flat pattern DXF**.

## Geometry and scope

The flat pattern uses circular arc lengths. The folded model, its mass properties and STEP boundary use planar facets with at most 1.40625° per bend segment. The kernel does not infer bend parameters from an imported solid. The channel tool supports one return per flange. Path flange supports longer runs on converted plates. Both use one web, parallel bend axes and a uniform thickness and inside radius. Crushed hems, teardrop hems and rolls beyond a half turn are outside this model. It does not simulate tooling, springback or corner relief.
