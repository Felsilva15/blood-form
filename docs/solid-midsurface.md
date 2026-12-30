# Extract a midsurface from a solid

**Extract midsurface** creates a linked sheet halfway through a flat, constant-thickness part. The original solid keeps its volume and remains available for later features. For a surface between two existing sheets, see [Linked surfaces](linked-surfaces.md).

## Pick the faces

1. Select a broad planar face of the part. For a block, this choice determines which dimension counts as thickness.
2. Open **Search commands** and choose **Extract midsurface**. With one face selected, BloodForm finds the opposite face each time it rebuilds the solid.
3. To keep a specific pair, choose **Add face** under **Targets**, then choose the opposite **Target face**. You can also Shift-select both faces before starting.
4. The sheet normal follows the first face. **Reverse normal** flips its direction without moving the sheet. Choose **Accept**.

Double-click the resulting **Plate midsurface** feature to edit its targets. Remove the second target to resume automatic pairing. Changing the source thickness moves the sheet halfway between the new face positions. Through cuts made before extraction update the sheet outline when edited or suppressed. Suppressing a referenced owner also suspends the sheet and its dependents.

## Use the sheet

Select the midsurface in the feature tree and run **Export surface STEP** for a separate, open sheet. The usual solid export retains the solid. You can inspect curvature, offset the sheet or reverse its normals. A rectangular plate without cutouts produces an untrimmed plane. For other outlines, **Untrim surface** exposes the full rectangular support and removes the boundary cuts.

Try **Shear panel midsurface** in the gallery. Four 10 × 24 mm windows reduce the 100 × 44 mm panel to a 3,440 mm² sheet. Change the gauge from 4 to 6 mm to move the sheet from Z = 2 to Z = 3 mm. **Inclined diaphragm midsurface** demonstrates automatic pairing and reversed normals on a tilted hexagonal prism.

## Supported geometry

- Use one connected solid with two parallel planar faces separated by 0.01 to 10,000 mm. The side walls must run perpendicular to those faces. The part can be translated, rotated or mirrored.
- The sheet follows one outer contour and up to 15 inner contours. The combined limit is 192 corners after collinear points are removed. Curved cutouts follow the solid's polygonal boundary, so a bore with 128 segments consumes 128 corners. STEP preserves those straight segments.
- Blind pockets, internal cavities, tapers, bevels, disconnected bodies and incompatible face pairs prevent extraction. Move the extraction earlier in the feature history if the finished part has local changes in thickness.

A v1 project stores the midsurface as `datum: 63` with one or two `opening_faces` entries. Each entry uses a one-based feature reference and that feature's local face code. The `reverse` flag controls the normal. The kernel resolves those links at the midsurface's position in the history and rebuilds the support and trim loops from the current solid.
