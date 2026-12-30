# Filleted polygon prisms

## Editable extrusions

Select the extrusion in the model tree, open command search and choose **Corner radii**. Each numbered field matches a point in the sketch's original order. Enter a radius in millimeters, or zero for a sharp corner. **Accept** updates the extrusion in place. Double-click the extrusion to edit the radii again alongside its depth, or choose **Clear radii** to restore the sharp prism. **Cancel** restores the previous geometry.

Try **Relieved angle stop** in the gallery. The 6 mm radius on corner 4 fills an inside corner. The three outside radii remove material. Edit the shoulder sketch to change its dimensions while keeping the radii fixed in millimeters.

In **Opposed guide jaws**, the same C-shaped extrusion is aligned upright, mirrored and scaled to 125% before two instances are placed. The assembly STEP contains sixteen cylindrical walls. **Keep original** combines two solids and uses a faceted boundary.

This command supports one straight-sided closed polyline in a single untapered extrusion, either authored directly or linked to a base sketch. A constrained sketch or a sketch on a face or angled plane can supply the outline. Generated sketch contours, curved sketches, bevels, additional edge treatments on the same extrusion and repeated placements are excluded. Adjust neighboring radii if a dimension edit would consume the straight side between them.

The v1 extrusion stores an optional `corner_radii` array with one value per vertex. Editing a radius preserves the source sketch, feature order, cap references and retained straight wall numbers. Curved facets cannot become planar supports. A single rounded prism has exact mass properties and cylindrical STEP walls, including when placed in an assembly. Whole-body moves, alignment, mirrors and uniform scaling preserve its exact cylindrical walls. Later cuts, joins and retained copies rebuild from its tessellated boundary. Their STEP output and measurements describe that evaluated boundary. Profile DXF and SVG export the original sketch. Save the BloodForm project to keep the editable radii.

## Standalone kernel API

Call `filletPrism(points, radii, height)` on the engine to extrude a single planar outline with a different radius at each corner. The coordinates and dimensions are in millimeters. Extrusion starts at Z = 0 and ends at the specified positive height.

```ts
const outline = [
  { x: 0, y: 0 }, { x: 20, y: 0 }, { x: 20, y: 8 },
  { x: 8, y: 8 }, { x: 8, y: 18 }, { x: 0, y: 18 },
]
const part = engine.filletPrism(outline, [0, 0, 0, 3, 0, 0], 6)
const measures = part.analytic
const bytes = engine.step(part)
```

The fourth vertex is an inside corner. A 3 mm fillet adds a cross-sectional area of 9 × (1 − π/4) mm² there. The finished volume is 6 × (240 + 9 × (1 − π/4)) mm³. A convex right angle with the same radius would lose the same area.

## Input

- Supply 3 to 96 vertices of a simple polygon in either winding direction. Closure is implicit. Each coordinate must be finite and within ±20,000 mm.
- Supply one radius per vertex in the original order. Zero leaves the vertex sharp. Positive radii and the extrusion height must be between 0.001 and 20,000 mm.
- Use distinct vertices and noncollinear corners. Each pair of neighboring setbacks must leave more than 0.000001 mm of straight edge. Fully consumed sides, holes, multiple outlines and variable radii along Z are unsupported.
- The kernel rejects self-crossings, contacts with distant segments, collisions between arcs and degenerate tessellations. The display contour is limited to 2,048 samples. Very small features and nearly straight corners may fail the numerical checks.

## Geometry and export

For the signed change in tangent angle θ, the tangent setback on each side is r × tan(|θ|/2). A left turn on the counterclockwise boundary removes material. A right turn adds material. Blood checks the trimmed arcs against other arcs and the remaining straight edges before triangulating the profile.

The `analytic` field stores exact volume, total surface area and the centroid for uniform density. The kernel integrates the chord polygon and the signed circular segments, then includes both end faces and the swept perimeter. The primary mesh measurements describe the tessellated preview and may differ slightly. STL follows that preview.

STEP uses planes and cylindrical surfaces. Each wall shares its two generators with neighboring walls. The end faces reuse the straight and circular edges of the walls with opposite traversal. Call `engine.step` with the evaluated part to retain those analytic boundaries.

The gallery includes **Four corner radii**, **Inside elbow fillet**, **Rounded L bracket**, **Rounded hexagonal stock** and two deliberately rejected inputs.
