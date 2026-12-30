# Openings across bends

Use **Refold with bend reliefs** for an axis-aligned rectangular opening that spans a complete bend. The same command handles an end notch, where the rectangle extends beyond the stock. Use [Refold sheet](sheet-metal.md#cutting-the-flat-blank-before-refolding) for holes and slots on straight walls.

1. Create a **Sheet metal channel** with one or two flanges. Choose **Unfold sheet** immediately after the channel.
2. Sketch a rectangle on the blank and cut a **Pocket** through all of the stock. Put one side on the web and the opposite side on the flange. Leave at least 0.01 mm past each bend tangent and 0.01 mm before the free flange edge.
3. Choose **Refold with bend reliefs** in command search. Inspect the preview and accept.
4. Select the new feature. **Sheet metal properties** and **Export bend table CSV** include the combined length of the remaining bend segments. **Export developed DXF** places each open notch in the outer cut perimeter and each enclosed window in its own contour. The flat drawing shows the remaining bend segments at the selected scale.
5. Choose **Unfold sheet** to return to the cut blank. Edit a source rectangle, select the suppressed refold and choose **Refold sheet** to restore the bends. Exporting a developed DXF in either state checks the same bend mapping.

## Check the example

Open **Relieved hinge rail** in the gallery. Its 80 mm bend has two 6 mm end notches and a 14 mm window. The two 27 mm segments leave 54 mm of material along the bend. Increase **Hinge window** length to 22 mm and the two segments shrink to 23 mm each. The allowance stays at 5.969 mm for the 90° bend with a 3 mm inside radius, 2 mm stock and K = 0.4.

The report uses the neutral radius for blank area and the mid-thickness radius for ideal folded volume. The solid and STEP use the channel's faceted bend geometry. The [compiled checks](../tests/bend-relief.test.ts) compare stock, topology, thickness, contours and bend records. The [offline workflow](../tests/bend-relief.spec.ts) covers edits, cancellation, undo, redo and reopen.

## Limits

Each of up to eight disjoint, sharp rectangular cuts must span exactly one bend. Keep the cut edges parallel to the developed X and Y axes. Avoid slivers under 0.0001 mm between adjacent Y stations. An opening can exit through one stock end. An opening spanning the entire stock length would separate the flange.

This mode excludes converted stock, returns, hems, tabs, beads, perforations, straight-wall-only cuts, partial bend penetrations and rounded windows. It models constant thickness without predicting material stretch or tooling clearance.
