# Linked sketches

Finish a closed polyline and select its sketch in the model browser. Open **Search commands** and choose **Offset sketch**, **Mirror sketch** or **Project sketch**. Each command previews a new sketch. Offset and mirror keep it on the source support. Accept to add it to history or cancel to leave the original untouched. Double-click the new sketch to revise its settings.

- **Offset sketch** moves each straight edge by a signed distance in millimeters. Positive expands the outline and negative moves inward, regardless of vertex order. Adjacent offset lines intersect at a sharp miter. The offset must preserve every edge and a single, simple boundary. Reduce the distance if a notch closes, an edge reverses or a corner crosses another edge.
- **Mirror sketch** reflects the entire outline across the infinite line of the chosen source edge. **Mirror edge** lists the source vertices in drawing order, including the closing edge. The two guide vertices stay on the mirror line. The reflected sketch keeps the same vertex IDs with the opposite winding.
- **Project sketch** drops each vertex onto the chosen **Projection plane** along the plane normal. Choose Top, Front, Right or a plane datum earlier in history. Parallel planes preserve lengths. A tilted plane shortens the outline in the direction of tilt. An edge-on target collapses the outline to a line and cannot create a closed profile.

Select the new sketch to extrude it or derive another sketch. A chain follows changes to the original width, length, constraints, rotation and support. Suppressing the original suppresses dependent geometry. To change constraints or placement, edit the original sketch. The linked sketch keeps the operation settings and the source reference. A projection also tracks its target plane.

Use [circles, slots and rectangles from construction points](point-sketch.md) to define a sketch directly from two or three point datums.

## Three-point arc

Finish a closed polyline and select it. Choose **Three-point arc** from **Search commands**, pick **Arc edge** in drawing order and enter **Arc height** in mm. The two endpoints stay fixed. The third point sits the signed height away from the chord midpoint in the sketch plane. Positive height bends left as you travel from start to end. Negative height bends right. The source remains straight and editable. Select the new sketch for extrusion or a pocket. Double-click it to change the edge or height.

The edge must be at least 0.01 mm long. The absolute height must be at least 0.000001 mm and no greater than half the edge length. A semicircle is the largest supported arc. Tangency or crossing with any other edge away from the two endpoints is rejected. Extremely shallow arcs can also fall below the sketch tolerance.

To bend another edge, select the latest arc sketch and choose **Three-point arc** or **Bézier spline**. Edge numbers always refer to the original straight outline, including its closing edge. Each edge can have one curve. Double-click an earlier arc to edit its height or move it to an unused edge. Select the last sketch to extrude the complete outline. Other linked sketch tools need a straight-sided source.

For an outline of lines and arcs, **Export DXF** preserves the original endpoints and writes one signed bulge per curved edge. You can [open the DXF](dxf-import.md) to edit those arcs again. The preview, extrusion, STEP and STL approximate curves with straight chords and include each arc midpoint exactly. One semicircle uses 64 chords. Multiple arcs share a 96-point limit across the outline, with at least four chords per arc. Each intermediate sketch must fit and remain free of crossings and tangencies away from shared endpoints.

## Sketch fillet

Select a closed polyline and choose **Sketch fillet** in **Search commands**. Choose the numbered **Corner** and set **Corner radius** in mm. The new sketch keeps the two sides straight up to their tangent points. An outer fillet removes material. An inside fillet adds material. The selected corner and radius remain editable when the source changes.

Use a straight-sided sketch with 3–92 vertices. You can start with a [trimmed or extended corner](sketch-corners.md), offset, mirror or projection. The radius must be between 0.01 and 10,000 mm. Each tangent point must be at least 0.01 mm from either end of its edge. The arc must clear the other edges. Very shallow turns and small radii can fall below the precision of the sketch.

**Export DXF** preserves the exact tangent arc as one signed bulge between two tangent points. The preview, solid, STL and STEP use chords. A right angle normally uses 32 chords. Tiny fillets and crowded profiles use fewer chords to keep each segment distinct and the outline within 96 points. You can extrude, cut, emboss or deboss the profile. Additional linked sketch operations need a straight-sided source.

## Dogbone relief

For a pocket that accepts a square-cornered insert, start with a sharp rectangle or closed straight polyline. Select the sketch in Model, open **Search commands** and choose **Dogbone relief**. Set **Cutter radius** in mm and select one **Corner** or **All eligible corners**. Accept the linked sketch, then use the result for a pocket or through cut. Double-click the relief row to change the radius or corner later.

The cutter center lies one radius from the selected vertex along the inward angle bisector. The exposed arc passes through the original vertex. At a right angle this makes a semicircle. An obtuse angle produces a shorter arc. Automatic selection skips acute and reentrant corners. Selecting one of those corners explicitly produces an error. Rectangle vertices start at the upper right and run counterclockwise in the sketch's local frame. Polyline vertices follow drawing order.

Keep at least 0.01 mm of straight edge between the cuts. The cutter disks must clear all other walls and each other, including at tangencies. Reduce the radius if they collide. Every arc needs at least four chords in the 96-point preview budget. Reliefs with extremely small heights can fall below the sketch precision.

Open **Dogbone mortise** in the gallery to try a 40 × 22 mm opening in a 6 mm plate. Its four R3 cuts use 22 chords each for preview and 3D geometry. DXF and SVG preserve the circular arcs. Opening the DXF brings back the arc geometry. Save the BloodForm project to keep the linked cutter setting. This tool defines sketch geometry only. Toolpaths, stock clearance and fit allowance remain separate decisions.

## Bézier spline

Select a closed polyline with 3–49 vertices. Type `spline` in **Search commands** and choose **Bézier spline**. Pick a **Spline edge** in drawing order, including the closing edge. **Start handle** and **End handle** are signed offsets in mm from the chord at one third and two thirds of its length. Positive goes left from start to end, negative goes right. Opposite signs make an S bend. Keep at least one offset nonzero.

Both endpoints follow the source sketch. Resize the original to move the endpoints, or double-click the linked sketch to adjust the handles. The kernel checks the cubic for crossings and tangencies against the remaining edges before it samples the curve. A failed edit keeps the last valid preview.

For a single Bézier edge, the preview and solid use 48 chords, omitting any redundant sample at an inflection. **Export DXF** writes one closed, planar cubic `SPLINE` with the original control points. STEP and STL follow the sampled solid.

## Mixing arcs and Bézier curves

To try the **Contoured lever blank** in the gallery, double-click **Nose** and change **Arc height** to −5 mm. Both Bézier flanks stay linked to the nose. Double-click **Upper flank** to adjust its handles or select that row to export the complete sketch.

To create your own outline, select the latest curve in the feature tree and use **Three-point arc** or **Bézier spline** again. You can switch tools at every step. Each command offers unused edges of the original polygon. Each row remains editable. Select the last row to extrude, cut or export the full profile. Earlier rows export just the curves up to that point. Other linked sketch tools require a straight-sided source.

While editing the later of two adjacent curves, use [curve tangency](constraints.md#curve-tangency) in **Search commands** to align their directions at the shared endpoint. Choose [Match curvature](constraints.md#curvature-continuity) to match signed curvature through the join. Each intermediate outline is checked for crossings and tangencies away from shared endpoints, including contacts between sampled points. The 96-point preview budget reserves four chords per arc and eight per cubic before distributing additional points. A twelve-sided polygon can therefore have twelve Bézier sides. A redundant sample at a cubic inflection may be omitted. The preview and 3D solid use these chords.

[SVG](svg.md) keeps exact circular arcs and Bézier segments in a closed path. DXF uses one closed cubic `SPLINE` per placement. When arcs are present, rational weights preserve their circular shape, including semicircles. [DXF import](dxf-import.md) does not accept splines. Save the BloodForm project to edit these curves again.

## Sketch patterns

Select an accepted rectangle, circle, slot, polygon, polyline or ellipse in the model browser. You can also select an offset, mirrored or projected sketch. Choose **Pattern sketch** in **Search commands**. The new sketch contains 2–64 copies in the same plane.

- **Grid** centers the array on the source sketch. Columns and rows run along the local X and Y axes. X spacing and Y spacing are center-to-center distances in millimeters.
- **Circular** uses the source center as the axis. Radius sets the distance to the first copy on local positive X. The other copies rotate through one complete turn in equal steps.

Accept the pattern and choose **Extrude** or **Pocket**. One depth controls all copies. Edit the pattern to change the layout or edit the original sketch to change every copy. **Copy sketch** makes an independently adjustable pattern linked to the same source. **Hide** only affects display. **Suppress** also removes dependent solids from the result.

The repeated sketch can drive several plain extrusions. Nested patterns, path guides and features that require a single profile, such as a revolve, cannot use the repeated sketch. For a path pattern, select an ordinary feature and a single sketch as its guide.

## Examples

A 20 × 10 mm rectangle with an offset of +2 mm produces a 24 × 14 mm outline. Extruding it by 5 mm gives 1,680 mm³. Change the original width to 26 mm and the same extrusion becomes 2,100 mm³. With an offset of −5 mm the two long edges would coincide, so the editor keeps the last valid preview.

Project a 20 × 15 mm rectangle from Top onto a datum with normal (3, 0, 4). Its area becomes 240 mm² because the unit normal has Z component 0.8. Extruding that sketch by 4 mm gives 960 mm³. In the gallery, open **Projected pad** to try it.

In **Arched end stop**, the first edge spans 20 mm. An arc height of −10 mm bends outward into a semicircle. The DXF bulge is +1. The solid uses the area of the inscribed 64-chord approximation.

In **Double-ended drive lug**, the two 12 mm end edges each have an arc height of −6 mm. The two semicircles use 46 chords each in the extrusion. Export the last sketch to get two exact semicircles in the DXF, including the closing edge.

In **Inside corner gusset**, vertex 4 is the inside corner of a 384 mm² L profile. The 4 mm fillet adds about 3.44 mm² before the sketch is extruded by 5 mm.

In **Cubic cam shoe**, the first edge is 24 mm long. With handle offsets of −8 mm and −4 mm, the curve adds 72 mm² to the 240 mm² blank. The 48-chord approximation gives 311.96875 mm², or 1,247.875 mm³ after a 4 mm extrusion.

In **Pin socket**, a 5 × 3 mm opening repeats in three columns and two rows. Cutting the grid through an 8 mm thick block removes 720 mm³. **Radial cooling fins** uses six rotated rectangles on the top face of a backing plate.

## Project data and kernel queries

Use a sketch row with the source shape, an empty `path`, no constraints of its own and a one-based `reference` to an earlier sketch. Offset, mirror, projection, three-point arc, Bézier spline and sketch fillet require a closed polyline. These recipes refer to the first sketch in a document that also has a plane datum as its second feature.

```json
[
  { "name": "Rim", "sketch": true, "shape": 4, "reference": 1, "path": [], "sketch_op": 1, "sketch_offset": 2 },
  { "name": "Reflection", "sketch": true, "shape": 4, "reference": 1, "path": [], "sketch_op": 2, "guide_edge": 2 },
  { "name": "Projection", "sketch": true, "shape": 4, "reference": 1, "path": [], "sketch_op": 3, "reference_b": 2 },
  { "name": "Grid", "sketch": true, "shape": 4, "reference": 1, "path": [], "sketch_op": 4, "nx": 3, "ny": 2, "dx": 14, "dy": 12 },
  { "name": "Ring", "sketch": true, "shape": 4, "reference": 1, "path": [], "sketch_op": 4, "nx": 6, "ny": 1, "polar": true, "dx": 16 },
  { "name": "Nose", "sketch": true, "shape": 4, "reference": 1, "path": [], "sketch_op": 5, "guide_edge": 1, "arc_height": -2 },
  { "name": "Cam", "sketch": true, "shape": 4, "reference": 1, "path": [], "sketch_op": 6, "guide_edge": 1, "spline_start": -8, "spline_end": -4 },
  { "name": "Inside radius", "sketch": true, "shape": 4, "reference": 1, "path": [], "sketch_op": 9, "guide_edge": 4, "radius": 4 }
]
```

`guide_edge` is the one-based starting vertex. Its endpoint is the next vertex, wrapping to the first. The signed offset magnitude must be between 0.000001 and 10,000 mm. For a projection, `reference_b` points to the one-based target plane feature. For a principal target set `reference_b` to 0 and choose `support_b` 0 for Top, 1 for Front or 2 for Right.

A grid uses `nx` columns and `ny` rows with spacing `dx` and `dy`. For a circular pattern use `polar: true`, `nx` copies, `ny: 1` and radius `dx`. Set `profile` on a downstream extrusion to the feature number of the pattern. Only the pattern row needs the repeat settings.

For an arc, `guide_edge` selects the chord. The signed `arc_height` gives the sagitta. Its DXF bulge equals −2 × height / chord length. To add an arc, set `reference` to the previous arc row and `guide_edge` to a distinct edge of the original chord polygon. A resolved single arc has `arc_edge`, `arc_spans` and `arc_rise` for the exporter. A resolved chain of arcs contains an `arc_segments` array of these fields ordered by starting vertex in the sampled outline. Keep these export fields out of saved recipes.

For a fillet, `guide_edge` selects the one-based vertex at the start of the outgoing edge. The kernel uses `radius` to compute both tangent points, then writes the same export fields as a three-point arc.

For a dogbone, use `shape: 4`, `sketch_op: 14`, the cutter `radius` and a one-based corner in `guide_edge`. Set `guide_edge` to zero for all eligible corners. The source can also be a sharp rectangle. The radius supports expressions and part configurations. The resolved profile carries the same circular export fields as a single arc or an arc chain.

For a cubic, `guide_edge` selects the chord. The offsets `spline_start` and `spline_end` each allow ±10,000 mm. The resolved exporter checks the original offsets and sampled contour before writing the spline.

Multiple cubics or a mixture of arcs and cubics use successive `sketch_op` 5 and 6 rows. Link each new row to the previous one with `reference`. Use the one-based edge of the original polygon in `guide_edge`. Only the resolved copy carries `curve_segments`, sorted by original `edge`, with the actual `spans` and either arc `rise` or cubic offsets `a` and `b`.

Ordinary sketch span limits still apply. Each source must have a single boundary. Offset joins stay sharp and cannot change topology.

`engine.build(features)` resolves each link during replay. For standalone queries use `engine.resolveSketches(features)` and pass the returned row to `engine.outlines` or `engine.dxf` to retrieve every contour. The singular `engine.outline` returns just the first loop. Keep the original array for editing and saving. The `cad_resolve_sketches` export accepts the feature array and returns the UTF-8 byte count of a JSON array of indexed replacements, or a negative replay status. The `cad_outlines` export writes a loop count followed by equal-length XYZ arrays. Both exports leave an undersized buffer unchanged.

Error 73 indicates an invalid source, incompatible settings or missing mirror edge. Error 74 indicates a collapsed, crossing or out-of-range offset. Error 78 indicates an invalid target plane or a projection too narrow to enclose a usable region. Error 81 indicates an unsupported pattern count, source or combination of operations. Error 84 indicates an invalid arc or an unsupported operation on an arc sketch. Error 89 indicates an invalid Bézier spline or an unsupported operation on a spline sketch. Error 97 indicates an invalid sketch fillet or dogbone relief, or a linked sketch operation on a source that already has either treatment.
