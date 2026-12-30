# Linked sketch corners

In **Design → Model**, select an accepted closed polyline sketch. Open
command search and choose **Trim corner** or **Extend corner**. Each command
creates a linked sketch and leaves the source intact. Use the numbered
vertices to choose an edge in the existing sketch editor. Accept the preview
to use the new profile for an extrusion or another linked operation.

## Trim corner

Select **Incoming edge**. An edge labeled **2 → 3** trims vertex 3.
Set **Incoming distance** and **Outgoing distance** in mm. The first goes
back from vertex 3 toward vertex 2. The second goes forward from vertex 3
toward vertex 4. A straight segment connects those two points.

For a 20 × 10 mm rectangular polyline, trimming a right angle by 4 mm and
3 mm removes 6 mm². A 5 mm extrusion then has a volume of 970 mm³.
Trimming a concave corner fills the corresponding triangular area.
Both distances and both remaining edge lengths must be at least 0.01 mm.

## Extend corner

Choose **Remove edge** to remove a flat and extend the two neighboring
segments until they meet. If the source is a trim, the new flat is selected
automatically. Both neighbors must extend forward to the intersection.
Parallel lines, intersections behind an endpoint and self-crossing results
are rejected. Each extension is limited to 10,000 mm.

The **Mitered clamp shoe** gallery example removes a flat on the front of
the blank, cuts a different corner at 8 and 14 mm, then extrudes the profile
and cuts two sockets.

## Linked data

The profile follows the source’s location, support, rotation and dimensions.
Setbacks are absolute lengths through source edits. A trim adds one vertex.
An extension removes one vertex. The first vertex follows the previous
sketch’s order, including when the closing edge is selected.

The source and output must each contain 3–96 vertices. Choose a single
straight-edged polyline. Open chains, pattern copies and linked arcs or
splines cannot serve as sources.

Both operations store an empty path, a one-based source in `reference` and
a one-based edge in `guide_edge`. Trim uses `sketch_op` 7 with `trim_in`
and `trim_out` in mm. Extend uses `sketch_op` 8. Blood computes the linked
path before preview, replay, extrusion and DXF export.
