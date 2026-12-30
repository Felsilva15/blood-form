# Reinforcing webs

Use **Web** in command search to join straight or mitered walls to a solid in Part Studio. The guide controls the footprint. The wall grows perpendicular to the guide's sketch plane.

## Make a web

1. Create a block 60 × 40 × 5 mm. Make an offset plane 5 mm above Top.
2. Search for **Open polyline**. On the offset plane, draw from (−20, 0) to (20, 0). Select that guide and search for **Web**.
3. Set **Thickness** to 2 mm, **Side** to Centered and **Signed depth** to 10 mm. The result has a volume of 12.8 cm³.
4. To reinforce in two directions, create both guides before Web. Draw the other line from (0, −15) to (0, 15) on the same plane. Use **Add guide** to include it. The crossing contributes volume once, giving 13.36 cm³.

Use **Serpentine stiffener** to try a mitered wall with draft. In **Crossed web casting**, move the upper plane to see the four walls grow down to a fixed plane.

## Edit a wall

- Select up to 16 open polylines, **Tangent line**, **Common tangent**, **Tangent at point** or offsets of those guides. All must lie on the same plane with the same normal. Without a guide selection Web offers the latest active eligible sketch. The inspector lets you replace, add or remove guides.
- **Side** is centered, left or right relative to the drawing direction when viewed from the positive side of the sketch plane. Reversing the guide swaps left and right. Reversing growth leaves them unchanged.
- **Signed depth** grows along the sketch normal for a positive value and against it for a negative value. Alternatively choose a parallel plane or construction point under **End**. Web grows to the plane through that target, without changing the stored blind depth. This does not find the first surface along a ray.
- **Start setback** and **End setback** act along the first and last straight legs of each guide. Positive values shorten the legs, negative values extend them. Ends stay square. Move the guide stations to change the interior corners.
- **Draft** is measured in degrees per moving face. Positive draft narrows the tip. Centered walls taper on both sides. A one-sided wall keeps the face along the guide fixed.
- Double-click the Web feature to edit it. Editing a guide or end reference recomputes the wall. Suppressing any guide or the end reference temporarily suppresses the entire Web. Remove the dependent Web or replace the link before deleting a guide.

## Limits and saved fields

Web uses the existing v1 fields with `shell_kind` 47. `profiles` lists the one-based guide indices, `reference_b` is the end reference or zero, and `open_face` is 0 for centered, 1 for left and 2 for right. Expressions can drive `thickness`, `draft`, `offset_x` (start), `offset_y` (end) and blind `depth`. Remove a depth expression to use an end reference. Configurations can also override the side.

Thickness at the foot and tip and absolute growth must each be 0.01–10,000 mm. Setbacks are limited to ±10,000 mm and draft to ±30°. Each leg must retain at least 0.01 mm on both miter rails. Reversals, self-crossings and collapsed corners are invalid.

Each guide must add material in list order. Walls may cross and may connect through one another. Every resulting outer shell must retain some boundary of the original solid. Detached walls, complete enclosure of the host by a wall, duplicate guides, closed loops, arcs, splines and nonplanar paths are unsupported. Separate Web features can use different thicknesses, tapers, planes and depths.
