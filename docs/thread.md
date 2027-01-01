# Shaft and bore threads

Use **Thread** in Model to cut a single-start, 60° helical groove with a flat root. The gallery includes **Lead screw journal** on a stepped shaft and **Left-hand adjuster sleeve** on the inside of a through bore.

1. Create a cylinder, tube or a stepped turned part. Finish the solid.
2. Press **/** and choose **Thread**. Choose **External shaft** or **Internal bore**. The thread follows the spindle of the current solid, including its placement.
3. Set the starting offset along that spindle from the bottom of the stock. It locates the first edge of the groove mouth. On a stepped shaft include the distance up to the journal.
4. Enter the pitch, turns, radial depth and root flat. Choose **Right hand** or **Left hand** and accept. Use Section to check the lands and remaining wall.

## Dimensions

The pitch is the axial travel per turn in millimeters. Partial turns are allowed from 0.01 through 32 turns. The radial depth is the distance from the existing cylinder to the root. The root flat is its axial width.

With radial depth *d* and root flat *w*, the groove mouth spans *w* + 2*d*/√3 along the axis. The total axial length is the mouth span plus pitch times turns. A 2 mm pitch, 3 turns, 0.9 mm depth and 0.25 mm flat use about 7.289 mm of the shaft. Leave a gap between turns and extra space at shoulders for the cutter to clear the crest.

The fields for **Parameters** and configurations are `pitch`, `turns`, `thickness` (radial depth), `second` (root flat) and `z` (starting offset). This example links the flat width to the lead.

```text
let lead = 2
pitch = lead
second = lead / 8
```

## Limits

The kernel must recognize a coaxial turned part with a straight cylindrical band long enough for the entire groove. A bore needs an existing inside wall. Tapered bands, blends, offset bores, a second thread on an already threaded solid and arbitrary mesh inputs are outside this tool's scope. For a different section, use [Screw sweep](rails.md#screw-sweep--form-6) with an explicit sketch.

The cutter uses 64 intervals per turn. Before cutting, the kernel checks the clearance to adjacent shoulders, the root chord against the opposite wall and the available space between turns. The resulting solid, measurements, STEP and STL use the same faceted boundary. This tool takes custom dimensions. It does not assign a nominal thread standard or tolerance class.

See the [Blood implementation](../kernel/cad/solid/thread.blood), [hand and wall checks](../tests/thread.test.ts) and [offline editing tests](../tests/thread.spec.ts).
