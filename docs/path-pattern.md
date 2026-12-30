# Pattern on path

1. Draw and finish a closed guide sketch or create an [open guide](open-sketch.md). For a bolt circle, draw a circle at the pitch diameter.
2. Create a feature after the guide, for example a small hole in a plate. Keep its center at zero if you want its copies centered on the guide.
3. Select the feature in the tree, press **/** and choose **Pattern on path**. Choose **Guide sketch**, set **Count**, then accept the preview. The pattern belongs to the selected feature.
4. Edit the guide to move the copies. To replace the path with a grid or a circular array, edit the feature's **Pattern** section.

**Path start** is a percentage from 0 to 100. **Path span** accepts a nonzero percentage from −100 to 100. Negative values reverse travel. For example, three copies with a start of 0 and span of −50 on a circle land at 0°, −90° and −180°. Partial patterns include both endpoints. A full lap omits the duplicate endpoint. Counts range from 2 to 64.

An open line, polyline, arc or spline includes both endpoints even at 100%. Keep the start and the sum of start and span within 0–100%. Reverse the full path with **Path start** 100 and **Path span** −100. A line or polyline uses accumulated segment lengths, an open arc uses its true sweep angle and a cubic uses numerical arc-length inversion. **Cam indexing template** uses these distances to space eleven through windows along an open spline.

**Fixed** preserves the original angle. **Follow path** adds the local tangent angle to the rotation. At a corner the outgoing segment supplies the tangent. Center X and Y shift every station in the feature's sketch axes. A sketch-linked extrusion inherits those offsets from its profile.

The guide and profile must be separate, single sketches on parallel planes. A circle uses exact angular spacing, a polyline uses segment lengths, and other closed curved outlines use the displayed sketch chords. Suppressing the guide deactivates the pattern. A patterned sketch, sweep, loft or revolve cannot accept another path pattern.

Try **Indexed scale** and **Perimeter sockets** in the gallery. See [kernel tests](../tests/path-pattern.test.ts) and [editor tests](../tests/path-pattern.spec.ts).
