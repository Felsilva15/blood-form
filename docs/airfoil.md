# Insert an airfoil

In Model, press **/** and choose **Insert airfoil**. Select a .dat file or paste normalized X and Y coordinates. Pick the sketch plane and enter the chord in millimeters. **Insert** creates one editable closed polyline. Click **Extrude** to give it a thickness.

## Coordinate order

Each nonempty data line contains two numbers separated by spaces or tabs. An optional title starts with a letter. Empty lines and lines starting with `#` or `!` are ignored. A repeated final point is optional.

- **Selig** follows the outline from the trailing edge around the nose and back to the trailing edge.
- **Lednicer** starts with two point counts. The upper and lower lists each start at the same nose point and run back to the tail. Both counts include their endpoints.

For example, these two short lists define the same section.

```text
Selig example
1 0
0.5 0.12
0 0
0.5 -0.08
1 0
```

```text
Lednicer example
3 3
0 0
0.5 0.12
1 0

0 0
0.5 -0.08
1 0
```

Set **Pivot fraction** to 0 at the nose, 0.25 at quarter chord or 1 at the tail. **Pivot X** and **Pivot Y** place that point in the sketch plane. **Flip about chord** negates Y before the counterclockwise angle is applied. At an 80 mm chord, a 90° angle and quarter chord placed at (10, 20) mm, the example spans Y = 0 to 80 mm. Its area is 640 mm².

## Accuracy and limits

The file can contain up to 2,048 coordinate pairs and 256 KiB of text. Use normalized coordinates relative to a unit chord. Both tail points must lie in the rear half. The join tolerance applies in millimeters to neighboring points, the Lednicer nose and the trailing edge. If the trailing gap exceeds it, a straight segment closes the profile.

The sketch stores at most 96 corners. For a dense profile, the importer keeps the nose and both tail endpoints and splits each span at its most distant sample. It refuses a result if an omitted sample would exceed **Maximum deviation** from the corresponding straight segment after joining. This bound covers the supplied points. It makes no claim about a smooth curve between samples. Crossed, collapsed or unbuildable outlines are rejected. The file remains independent after import.

Try **Survey wing rib** for a section pierced by two bores or **Clocked stator vane** for a reflected section with a finite trailing edge.
