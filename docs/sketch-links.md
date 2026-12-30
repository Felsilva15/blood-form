# Sketch links

Use **Link sketch geometry** in command search to make a closed polyline follow another sketch. A link creates an editable sketch in history. The original sketches stay independent. Changing a source dimension, support, orientation or constraint rebuilds the link and its downstream features.

1. Finish two sketches. Select the closed polyline that should move.
2. Search for **Link sketch geometry**. Choose the source sketch and relation in the inspector. Select the target vertex or edge and, for a polygonal source, the source vertex or edge.
3. Accept the preview. Use the result for extrusion or export. Select the result and run **Link sketch geometry** again to add another relation.
4. Double-click any link to edit it. During the edit, search for **Degrees of freedom** to see which motions remain and which relations are redundant.

## Available relations

The source projects orthogonally onto the target plane. Origin offsets and rotations apply before projection. A source vertex above or below the target can constrain the sketch without lying on that plane. Each edge starts at the numbered vertex and ends at the next vertex, including the closing edge.

| Relation | Result on the target |
|---|---|
| Vertex on vertex | The vertex coincides with the projected source vertex. |
| Vertex at midpoint | The vertex coincides with the midpoint of the projected edge. |
| Vertex on line | The vertex can move along the infinite line through the projected edge. |
| Vertex at center | The vertex coincides with the projected circle center. |
| Vertex on circle | The vertex lies one radius from the center. The sketch planes must be parallel. |
| Parallel edges | The target edge runs parallel to the projected edge in either direction. |
| Perpendicular edges | The target edge meets the projected direction at a right angle. |
| Equal projected length | The target edge has the projected length of the source edge. |
| Vertex offset from line | A positive signed offset places the vertex to the left of the projected source line in its numbered direction. A negative value places it to the right. |
| Angle between edges | A signed turn from the projected source direction to the target direction, positive counterclockwise. |
| Tangent left | The target segment touches the projected circle with the center on its left. |
| Tangent right | The target segment touches the projected circle with the center on its right. |

Use [Parameters](parameters.md#units-in-expressions) to drive `sketch_offset` in mm or `angle` in degrees. Angle values may range from −360° to 360°. Offsets range from −40,000 to 40,000 mm and the solved coordinates must remain in the sketch limits. For tangency, use parallel sketch planes. The nearest point to the center must lie on the target segment, including its endpoints.

## Example

Open **Adjustable V locator** in the test gallery. The locator outline pins four outer corners and leaves the tip of a notch free. Its first link places that tip on the projection of an edge from the Right plane, fixing X at 4 mm. The second places it on a circle of diameter 10 mm on Top. The initial sketch favors the intersection at Y = 3 mm. The locator extrudes 6 mm and measures 1,260 mm³.

Change **Gauge** to 12 mm in diameter. The tip moves to Y = √20 mm and the volume increases to about 1,348.33 mm³. Below 8 mm the circle misses the line and the solver rejects the edit.

**Projected ramp gauge** sets a 1 mm vertex offset and a 30° slope from a guide 8 mm above the sketch. At 20 mm wide and 6.35 mm deep, the wedge measures 2,257.235 mm³. Set the angle to 0° for a volume of 1,524 mm³.

**Gauge ring stop** places the center of an 8 mm gauge circle to the left of the top edge directed from right to left. Switching to **Tangent right** moves the edge to the far side of the circle. The stop height falls from 10 mm to 2 mm.

## Scope and storage

- The target must be a single authored, closed, straight-sided polyline or a preceding sketch link. The source can be another such polyline, a circle or a linked three-point circle. Patterns, filleted corners, mixed curves and open guides are excluded.
- The solver starts with the solved target outline in millimeters and retains its ordinary constraints. Pins stay at the target's original local positions. Source coordinates are fixed in each solve and add no degrees of freedom. Each link in history must also solve on its own.
- A link chain supports up to 24 relations on a target of 3 to 96 vertices. The target constraints and the links together can contain up to 192 rules. As with other sketch constraints, the starting geometry influences which solution is reached.
- A projected edge that collapses to a point has no usable direction or length. Start a circle contact away from the circle center. Conflicting constraints, invalid projections, self-intersections and collapsed profiles prevent acceptance.
- Suppressing either input suppresses its link and dependent extrusion. Restoring the input restores the link. Feature reordering updates history references. Vertex and edge numbers follow the order in each sketch. Check them after adding or removing vertices.
- A v1 link stores `sketch_op=15`, the earlier target in `reference`, source in `reference_b`, target index in `guide_edge`, and source index in `link_edge` for a polyline. All indices are one-based. The `sketch_link` selector uses 1 through 12 in table order. The recipe contains no copied points. DXF and SVG contain the resolved outline without the source geometry.
