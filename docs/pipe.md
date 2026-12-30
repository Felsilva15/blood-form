# Pipe

In Model, select one open sketch or spatial guide and search for **Pipe**. Set **Outer diameter** and **Wall thickness** in the existing inspector. A 10 mm outside diameter and 1.5 mm wall make a 7 mm bore. Set the wall to zero to make a solid rod. If the part already contains material, **Join**, **Cut** and **Intersect** apply to the material of the swept section. A hollow cutter leaves the central core.

The path can be an open line or polyline, an arc, a cubic guide, a helix, a bridge, an open intersection of two sheets or a supported linked open sketch. Reopen the feature to switch to another earlier guide. Editing a source moves the pipe. Suppressing the guide makes it inactive until the guide is restored. Remove dependent pipes before deleting a guide.

## Dimensions and geometry

A saved pipe has `shell_kind` 45. Its one-based `reference` identifies the path. Use `width` for the outside diameter and `thickness` for the wall in formulas and configurations. The outer diameter may be 0.01 to 10,000 mm. A hollow section needs at least 0.01 mm of wall and at least 0.01 mm of bore diameter.

Each leg has a circular cross section normal to its centerline. At a corner, both adjacent legs meet at one miter plane. Section axes follow the guide without additional roll. The inside and outside share the same cut plane, so an open passage runs between the ends. Only the two free ends have caps.

An isolated straight pipe with a two-point path supports analytic mass properties, point classification and cylindrical STEP surfaces. Its display and STL use 128 sides. A multi-leg run uses 64 sides per ring. Arcs, helices and splines follow the guide's sampled chords with miters between them. Their volume, measurements and STEP are faceted. Edits that combine bodies can also produce faceted geometry.

A path needs 2 to 129 stations and positive separation between nonadjacent legs. A circumscribed section guards against clashes between sampled vertices. Very close or sharp bends may be refused conservatively. Reduce the diameter or increase spacing when a miter consumes a leg. Closed or wrapped paths, branch junctions, variable walls and automatic bend radii are unsupported.
