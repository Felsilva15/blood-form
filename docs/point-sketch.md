# Circles, slots and rectangles from construction points

Create points with **Construction point** or use existing point datums, such as **Point along edge** and **Round center point**. Open **Search commands** in Model. The slot and midpoint rectangle need two available points. The circle and three-point rectangle need three. Select the points in order first, or choose them in the inspector. The inspector fills missing selections with earlier points in history order.

## Three-point circle

Choose **Three-point circle** and set **Point A**, **Point B** and **Point C**. The three points define a plane in space. They cannot coincide or lie on a line. The circle passes through all three. The sketch starts at A with X toward B and positive Y on the side containing C. Swap B and C to reverse the extrusion direction while keeping the same circle.

For example, choose points at (1, 2, 3), (7, 2, 3) and (1, 2, 11) mm. The circle has a radius of 5 mm and a world center at (4, 2, 7) mm. Extruding 4 mm toward negative Y creates a cylinder with a volume of 100π mm³. **Export DXF** writes a circle with center (3, 4) in the local sketch plane.

## Two-point slot

Choose **Two-point slot**. Set **Point A** and **Point B** to the centers of the rounded ends, then enter **Slot width** in mm. The width equals the diameter of each round end. Both points must lie in A's support plane at least 0.01 mm apart. The angle and overall length follow the two centers. A 4 mm wide slot between (2, −4, 0) and (14, 12, 0) mm spans 24 mm. **Export DXF** writes a closed polyline with exact circular bulges at both ends.

## Midpoint rectangle

Choose **Midpoint rectangle** and select **Point A** and **Point B** as opposite corners. Both must lie in A’s support plane. The edges follow that plane’s X and Y directions and the center lies halfway between the points. Each coordinate difference must be at least 0.01 mm. You can draw the diagonal in either direction.

Try **Twin inspection windows** in the gallery. The corners (4, −8, 0) and (−4, 8, 0) mm define an 8 × 16 mm opening centered at the origin. Change a corner to resize and shift both windows.

## Three-point rectangle

Choose **Three-point rectangle**. Set **Point A** and **Point B** to the ends of the base. **Point C** defines the parallel line containing the opposite edge. Move C along that line to keep the same dimensions, or move it away from the base to increase the height. The height is the perpendicular distance to line AB. The points can lie anywhere in space as long as they form a triangle.

Try **Oblique instrument frame**. With A at (0, 0, 0), B at (12, 16, 0) and C at (3, 4, 12) mm, the base is 20 mm and the height is 12 mm. The aperture follows the frame when you move a point.

**Export DXF** writes either rectangle as a closed four-vertex polyline in the local sketch plane with A at the origin. For a three-point rectangle, positive X runs from A to B and positive Y points toward C’s side of the base.

## Editing and storage

Accept the sketch and select **Extrude**, **Pocket** or **Pattern sketch**. Double-click the sketch to edit its references or the slot width. Edit a point to change the geometry. Suppressing any referenced point suppresses the sketch and dependent geometry. All dimensions, including the resulting diameter or overall length, must be between 0.01 and 10,000 mm.

The project stores one-based point references. The kernel resolves their world positions on replay. For the following recipes the first three features must be points. The midpoint rectangle and the slot use the first two. The slot’s stored `length` is the transverse width in mm. Leave placement, rotation and sketch constraints unset.

```json
[
  { "name": "Circle", "sketch": true, "shape": 1, "sketch_op": 10, "reference": 1, "reference_b": 2, "reference_c": 3 },
  { "name": "Slot", "sketch": true, "shape": 2, "sketch_op": 11, "reference": 1, "reference_b": 2, "length": 4 },
  { "name": "Midpoint rectangle", "sketch": true, "shape": 0, "sketch_op": 12, "reference": 1, "reference_b": 2 },
  { "name": "Three-point rectangle", "sketch": true, "shape": 0, "sketch_op": 13, "reference": 1, "reference_b": 2, "reference_c": 3 }
]
```
