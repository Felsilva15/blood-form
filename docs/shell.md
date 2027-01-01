# Offsets, open shells, thickening and sealed hollows

These history features act on the solid built by all preceding steps. Editing the stock, the thickness or the selected face rebuilds the result and any later cuts. Suppressing the operation restores the previous solid.

| Operation | `shell_kind` | Effect | `open_face` |
| --- | --- | --- | --- |
| Offset | 1 | Shift every supporting surface by the signed thickness. Positive grows the solid and negative shrinks it. | 0 |
| Shell | 2 | Keep the outside and subtract an inset cavity that reaches the selected face. | 1–6 |
| Thicken | 3 | Extend one planar face outward while keeping the other supporting surfaces fixed. | 1–6 |
| Hollow | 4 | Keep the outside and subtract an enclosed cavity. | 0 |

Thickness is in millimeters, with a magnitude from 0.01 to 10,000. Only offsets accept negative values. The face codes select the outward normal in world coordinates. Codes 1 and 2 mean +Z and −Z, 3 and 4 mean +X and −X, 5 and 6 mean +Y and −Y. After a rotation, choose a direction that still matches a plane on the solid.

## Example

These two feature rows make the **Open tray** gallery case.

```json
[
  { "name": "Stock", "width": 40, "length": 30, "depth": 20 },
  { "name": "Shell", "shell_kind": 2, "thickness": 2, "open_face": 1 }
]
```

The 36 × 26 × 18 mm recess leaves a 2 mm floor and 7,152 mm³ of material. Set `shell_kind` to 4 and `open_face` to 0 to close the top. The void is now 16 mm high and the material volume is 9,024 mm³. STEP represents the interior with a second, reversed shell in a `BREP_WITH_VOIDS` entity.

## Chamfered openings

On a convex solid, a single-face Shell extends the inset walls to the opening. An exterior chamfer on the opening trims the rim without narrowing the cavity. For example, a 30 × 20 × 8 mm block with 2 mm corner fillets and a 1 mm shell has a 28 × 18 mm opening with 1 mm inside radii. A 0.5 mm chamfer leaves a 0.5 mm flat rim. A 1 mm chamfer meets the inner wall directly. If the chamfer would cut through the wall, Shell reports code 22. Reduce the chamfer or increase the wall thickness.

The kernel still offsets bevels at the closed end, upright corner bevels and drafted walls. Hollow and multi-face shells retain their normal offsets.

## Supported geometry

- **Convex solids.** The kernel verifies that every vertex lies inside each supporting plane. It shifts the planes and intersects their half-spaces to rebuild the solid. Corners meet at miters. This path handles up to 512 distinct planes and 2,500 input polygons. Slots and rounded rectangles use the planes of their faceted boundary.
- **Concave vertical prisms.** One simple perimeter of up to 96 full-height vertical walls can offset at mitered corners. Openings and thickening use the top or bottom. Reversed, collapsed and crossing edges fail.
- **Pierced vertical prisms.** [Shell and Hollow](../kernel/cad/solid/pierced_prism.blood) can retain 1–16 straight-sided through windows. Each perimeter supports up to 96 distinct corners. The prism must have a single flat top and bottom. Open a shell at either end. The new inset walls support independent sketches, even when several windows have parallel walls.
- **Round solids.** Spheres and single cylindrical, tubular or conical sections use their radii and axis. On a frustum the wall distance is measured perpendicular to the sloped surface. An outward tube offset narrows the bore. A sphere has no planar face and an apex cannot serve as an opening.
- **Exports.** Supported round offsets, planar end extensions, cylindrical cups, annular channels, tapered cups and sealed spherical, cylindrical, tubular or frustum cavities retain analytic volume, area, centroid, point queries and STEP surfaces. The inertia tensor still comes from the tessellation. A tapered cavity that ends in a point uses the faceted boundary. STL always uses triangles.

A frustum with two nonzero end radii can open at either end or remain sealed. For the **Tapered cup**, the outside radius falls from 18 to 6 mm over a height of 16 mm. A 2 mm normal offset moves the inner wall 2.5 mm inward at each height. The opening has a 3.5 mm radius. At the floor, 2 mm above the base, the inner radius is 14 mm. The kernel rejects a wall thickness that consumes the opening.

A hollow sphere keeps its center. With a 15 mm outer radius and 3 mm wall, the center lies 12 mm from the inner wall. The material volume is 2,196π mm³ and both spherical surfaces contribute to a total area of 1,476π mm². Uniform scaling changes both radii. STEP records the inner surface as a reversed void shell.

A shell on a tube keeps the original through-bore. For example, an annular channel in a tube with 20 mm outer radius and 7 mm inner radius has walls at radii 18 mm and 9 mm when the thickness is 2 mm. The open end has two annular lips. Choosing Hollow instead retains material across both ends of the channel. A subsequent Boolean may require the faceted boundary.

The feature requires a solid. For an open NURBS patch, use [sheet thickening](thicken.md). For multiple openings on a convex planar solid, use the separate [multi-face shell API](multi-shell.md). The single-face feature cannot split or merge concave contours. In **Twin duct tray**, each 8 × 6 mm through window leaves a 9 × 7 mm sleeve at a wall thickness of 0.5 mm. The 40 × 30 × 8 mm tray retains 1,294.5 mm³. If two sleeves touch each other or the outer rim, reduce the thickness or move the windows apart. Use this workflow for straight through windows. Curved cuts and blind pockets require a different construction.

Code 41 reports an invalid thickness, a collapsed wall or an unrepresentable miter. Code 42 means the chosen face is unavailable. Code 43 means the body or combination of feature settings is unsupported.
