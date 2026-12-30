# Circles tangent to straight sketch segments

Select a sketch or an open line in Model. In command search choose **Two-tangent circle** to position a circle of known radius, or **Three-tangent circle** to solve both the center and radius. The inspector lists earlier sketches and open guides. For a closed outline, the last edge runs back to vertex 1. Selecting multiple sources supplies the first edge of each in selection order. You can choose different edges from the same sketch.

Each contact must fall on its finite segment. An endpoint is allowed. All segments must be coplanar and the contacts must be distinct. **Automatic** requires exactly one solution. If more than one circle fits, choose **Center sides**. Each Left or Right entry tells which side of that directed edge contains the center as seen from the positive normal of sketch A.

For example, two long lines crossing at the origin and pointing along positive X and positive Y admit four solutions for a given radius. Left / Right puts a 2 mm circle at (2, 2) mm. A closed triangle with perpendicular legs of 12 and 9 mm admits a single circle of radius 3 mm. Extending its sides into separate longer lines can also admit excircles. Two parallel lines cannot locate a unique center, though a third segment can constrain it.

## History and interchange

The result is a linked circular sketch. Extrude it, pattern it or export the resolved profile as DXF or SVG. Edits to its sources move the contacts on regeneration. If a source is suppressed, the circle and its dependents are inactive. An impossible side choice or a lost segment prevents regeneration. Switch the side choice or repair the reference to continue.

In v1 documents the sketch uses shape 1 and sketch operation 16 or 17. The segment owners are stored as one-based `reference`, `reference_b` and, for three segments, `reference_c`. Their one-based edge numbers use `guide_edge`, `link_edge` and `target_edge`. A missing or zero `sketch_link` selects Automatic. Otherwise subtract 1 and read the low bits in A, B, C order, with 0 for Left and 1 for Right. Operation 16 accepts an editable `radius` in millimeters, including formulas. Operation 17 keeps that input at zero and derives the radius. The saved row never freezes the computed center.

## Limits

Supported sources include individual straight open lines, open polylines and unpatterned straight outlines such as sharp rectangles, regular polygons and polygonal profiles. Curved outlines, sampled chords, patterned sources and out-of-plane guides are excluded. The solver rejects singular or numerically unresolved systems and radii outside 0.005 to 5000 mm. Tangency applies to the selected segments only. Other edges do not clip the circle or constrain its position.
