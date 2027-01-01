# Move face and Replace face

In **Design → Model**, select a single planar face. Press **/** and search for **Move face** or **Replace face**. Preview the result and accept to add a history entry. Double-click the entry to edit it again.

**Move face** offsets the selected plane along its local normal. A positive **Distance** extends the solid. A negative value shortens it. The magnitude must be between 0.01 and 10,000 mm.

**Replace face** uses an existing construction plane as the destination. Create that plane before selecting the face. The inspector starts with the most recent active plane. Choose a different **Target plane** to change the destination. A coordinate system supplies its local XY plane. A tilted destination can extend one side and shorten the opposite side. Flipping the target normal keeps the same result.

## What stays linked

The [Blood operation](../kernel/cad/features/direct_face.blood) moves each corner along the intersection of its stationary neighbors. It preserves neighboring plane positions and face references. Select the new **Edited face** to support another sketch or direct edit. Suppressing the target plane deactivates the replacement and dependent face edits. Restoring the target rebuilds them.

A project stores the source feature in `reference` and its face code in `face`. Move uses `shell_kind: 11` and signed `thickness`. Replace uses `shell_kind: 12` and a one-based target link in `reference_b`.

## Limits

Use one convex solid with identifiable planar faces or a [vertical prism](../kernel/cad/features/edit_prism.blood) with a single concave perimeter and up to 96 full-height straight walls. For example, **Sloped return rail** replaces an L-shaped cap with an inclined plane. Each end is triangulated independently to keep diagonals inside the new perimeter. Curved surfaces, holes, multiple bodies and ambiguous coplanar splits are unsupported. The edit must preserve every face, edge and corner. It cannot collapse a wall, introduce an intersection, or rotate the selected plane to a perpendicular destination.

The [gallery examples](../kernel/gallery/direct_face.blood) move a right wall outward 3 mm and replace a horizontal top with a three-point plane. The tilted result has 15 mm and 9 mm opposing walls and a volume of 11,520 mm³.

## Press Pull

Select a connected planar face in **Model** and press **Q** or search for **Press Pull**. Use a positive **Distance** to add material or a negative value to cut inward. Pick one or more edges instead to open the existing **Fillet** inspector for those edges.

The tool sweeps the actual perimeter and all its internal loops. Through openings stay open. Pressing a pocket floor changes the depth without moving the shelf around it. If several disconnected patches share a single face identifier, the command refuses that selection. It also rejects a zero distance, removal of the entire solid and an invalid resulting boundary. Curved rims use their tessellated outlines.

In **Twin-window latch keeper**, the first edit raises the rim by 4 mm and a later edit presses the seat 2 mm deeper. The new cap can support another sketch. A v1 face operation stores shell kind 39, the source reference and face code, and signed `thickness` in mm.

## Transform face

Choose one planar face of a convex polyhedron, press **/** and select **Transform face**. Set the **Axis** vector, **Pivot** point and **Rotation** in degrees, followed by **Move X**, **Move Y** and **Move Z**. For a shear, leave the angle at zero and move the cap sideways.

The original cap outline moves rigidly. The opposite vertices stay in place. A skewed four-sided wall splits into two triangles along its outward supporting diagonal. Those triangles have fresh face references. The edit must leave one convex solid. A collapsed face, an inverted wall, a nonplanar wall with more than four corners or a body without distinct planar supports is unsupported.

Open **Clocked hexagonal transition** for a 30° twist with an 8 mm X offset, a −3 mm Y offset and 4 mm of added height. The v1 row uses shell kind 40. Parameters can drive `x`, `y`, `z`, `angle`, `pivot_x`, `pivot_y` and `pivot_z`.

## Cell Grid

Pick a planar face and search for **Cell Grid**. Choose honeycomb, square or triangular cells. **Opening** is the diameter of a circle inscribed in one cell. **Web thickness** sets the wall left between adjacent openings. Rotate and offset the lattice from the selected face center. Use **Through** to cut to a flat, parallel exit face or enter a blind depth.

The default checks every cell. Choose **Skip incomplete** to omit cells that cross the outer edge, an existing opening or the required edge clearance on either skin. At least one cell must fit. Hidden interruptions in the removed material still invalidate the cut. Up to 64 positions are supported. The row and column identify each cell even when a previous position is omitted.

In **Honeycomb service cover**, 35 center cells run through the cover. The two side arrays have 12 triangular pockets between them. Change the center grid's edge clearance from 3 to 2 mm to admit two more rows.
## Offset Edge

Select an edge or a complete rim in **Model**. Hold **Ctrl** or **Cmd** while selecting to include more edges. Choose **Offset Edge** from **Modify → Finishes**, the edge menu or command search.

1. Drag the arrow or its number to adjust **Distance** for all selected edges. Hold **Shift** for 0.01 mm steps. You can also type a signed value. Starting with **O** or pressing **D** during the edit lets you move the mouse left or right without holding a button. Click to hold the preview, then click edges to add or remove them.
2. Change the sign to switch faces. On an extrusion rim, positive distances run across the cap and negative distances run along the wall. Press **S** for equal offsets on both faces.
3. Press **V** to cycle through **Gap fill** options where adjacent offsets diverge. **Round** follows an arc, **Linear** bridges the ends with a straight segment and **Natural** extends the two lines until they meet. Try the four edges of a rectangular opening to see the difference.
4. Right-click in the viewport or choose **OK** to accept. **Esc** cancels the preview. Double-click the feature in the tree to change its references or distance.

The [Blood operation](../kernel/cad/features/offset_edge.blood) adds selectable edges without changing the volume. Use **Press Pull** on a new planar region, start a sketch there or offset a new edge again. The gallery includes **Raised seal tray** and **Overhanging wear rail**. Save a `.bloodform` project to keep the editable regions. Neutral exports can merge coplanar faces.

Choose up to 64 distinct exposed edges on planar faces or supported extrusion rims. Open offsets extend to the face boundary. Round corners and curved rims use sampled segments. Arbitrary freeform walls are unsupported. Keep the distance at least 0.01 mm and small enough to avoid crossing, collapsing a region or clipping a closed loop.

## Split face

In **Model**, select one or more planar faces, press **/** and choose **Split face**. Select **Plane by normal** for a plane through the world origin. Enter its normal components and a signed **Plane offset**, or choose a construction plane or planar face to extend and offset. The positive side becomes Region 1. The other side becomes Region 2. Each additional target gets the next pair of region numbers.

Choose a closed sketch to isolate the area inside its projected outline, including any existing openings. Use a zero plane offset. An open sketch projects along its normal and extends along its end tangents. The left side in the sketch plane is the first region. Spatial guides use the **Sweep** vector. Curved outlines use sampled segments.

Pick a region to start a sketch or use **Press Pull**. The split itself leaves the material and original mass properties intact. Keep the editable project for the separate face references. Neutral file exports can merge coplanar patches.

The [operation](../kernel/cad/features/face_split.blood) accepts up to 64 distinct supports. Every selected face must divide into two connected regions with a common edge. A tangent touch, a divider along a gap, a self-crossing projection or a direction parallel to the target is refused. Split one sketch or guide at a time. Separate cuts can be chained. Suppressing a linked tool disables the split and its dependents until the tool returns.

The [gallery examples](../kernel/gallery/face_split.blood) divide both caps of a clamping jaw and project an adjustable diamond around the opening of a magnetic catch.
## Draft faces

Select one or more planar walls in **Model** and search for **Draft faces**. This applies a taper to existing geometry. The extrusion's own draft parameter remains available when creating new material.

1. Set **Neutral plane** to a construction plane, a planar face or **Plane by normal**. For the last option the plane starts at the world origin. Set **Plane offset** to move it along its normal.
2. Enter a signed **Draft angle** strictly between −90° and 90°. Positive angles narrow a perpendicular wall along the pull. The angle sets the final release relative to the pull. Enter zero to straighten a previously tapered wall.
3. Leave **Pull X**, **Pull Y** and **Pull Z** at zero to follow the neutral plane normal. Otherwise enter a direction pointing out of the neutral plane. Its magnitude has no effect. Reverse the direction to switch sides.

Each drafted plane keeps its original intersection with the neutral plane. The kernel [solves the new walls together](../kernel/cad/features/neutral_draft.blood) before trimming their shared edges. Pick a **Drafted wall** to attach a sketch or another operation. The parameter names are `angle` for the release and `thickness` for the offset.

Choose up to 64 walls on a convex solid with at most 129 planar supports or on a single concave vertical prism with up to 96 full-height straight walls. In **Tapered corner stop**, raise the L-shaped cap first and draft the end wall last. The draft preserves the 600 mm² footprint while reducing the top to 500 mm². Edit the original draft entry to change the angle on a concave part. The resulting tapered part is outside the straight-prism input limits.

Every selected plane must change and intersect the neutral plane when extended. Collapsed walls, parallel pull directions, divided coplanar supports, holes and curved tangent drafts are unsupported. Add holes and local recesses after the taper, as in the [mold core and die shoe examples](../kernel/gallery/neutral_draft.blood).
