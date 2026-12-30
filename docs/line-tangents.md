# Linked tangent lines

These tools create a straight [open sketch](open-sketch.md) in **Design → Model**. Select the source in the browser, press **/** and search for a command. Double-click the saved guide to edit it. A guide can drive a sweep, an offset or a surface extrusion. **Export curve DXF** writes its endpoints as one 3D LINE in millimeters.

## Common tangent

1. Select two circle sketches or open circular arcs on one plane. With only one selected, the inspector suggests the most recent eligible second curve. Check **First curve** and **Second curve**.
2. Search for **Common tangent**. **External** puts both centers on the same side of the line. **Internal** sends the line between the centers.
3. Choose **Other side** for the second solution. Accept when both contacts land on the actual spans.

The initial order follows the history. The default first contact lies to the left when looking along the line from the first center to the second, in the first sketch's plane coordinates. Changing a diameter, center or arc endpoint recomputes the contact points. The **Pulley belt runs** example uses both external solutions.

Each input must represent a single circle or a finite open arc. Tangent arcs and circular offsets work too. Arc extensions, patterned circles, spatial curves and tilted or separated planes are unsupported. If the center distance is no greater than the absolute radius difference, no external segment exists. Internal segments require the distance to exceed the radius sum. A tangent segment shorter than 0.01 mm is unavailable.

## Tangent at point

- Select an open guide or circle sketch, then search for **Tangent at point**. Enter **Fraction** between 0 and 1, measured along the curve by distance. Circles start on the positive local X radius and run counterclockwise. The fraction on a cubic is a fraction of its arc length.
- To reuse an existing location, select its **Point along path** instead. Move this point to move the tangent. The **Spline tangent rail** example uses this option.
- Set **Length** between 0.01 and 10,000 mm. **Reverse direction** changes which way the line runs from its contact.

The contact has to be smooth. A polyline corner with distinct incoming and outgoing directions has no unique tangent. Choose a fraction on either side. Offsets of cubic splines are represented as polylines, so the same corner rule applies. Both endpoints must stay in the model coordinate range.

## Project data

| Guide | Datum | Links and values |
| --- | --- | --- |
| Common tangent | 60 | `reference` and `reference_b` identify earlier curves. `symmetric` selects internal contact and `reverse` changes side. |
| Tangent at point | 61 | `reference` identifies a curve or a point along a planar guide. `length` sets the segment length. `reverse` flips direction. For a direct curve, `edge_fraction` places the contact. |

Both use one-based feature references. Suppressing an input disables its dependent guide. Restoring the input rebuilds the guide. If an edit makes the chosen branch impossible, the preview reports the problem and leaves the last accepted geometry intact.

Drive the point tangent with `length` and, for a direct curve, `edge_fraction` in **Parameters**. With a linked point, drive `edge_fraction` on that point.
