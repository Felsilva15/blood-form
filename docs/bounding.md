# Bounding solids

In **Design → Model**, press **/** and search for **Bounding box**, **Bounding cylinder X**, **Bounding cylinder Y** or **Bounding cylinder Z**. The box follows the world axes. Each cylinder follows its named world axis. Change **Clearance** to leave extra material for machining.

Accepting replaces the active body with the blank. Earlier features stay editable. Changing an earlier feature recomputes the blank. Suppressing the bounding feature restores the input body if no later operations depend on it. A later cut operates on the blank. Use **Cancel** or **Esc** to return from a preview.

## Parameters

| Command | `shell_kind` | Effect of clearance |
| --- | --- | --- |
| Bounding box | 5 | Move each of six sides outward |
| Bounding cylinder X | 6 | Increase radius and extend each end along X |
| Bounding cylinder Y | 7 | Increase radius and extend each end along Y |
| Bounding cylinder Z | 8 | Increase radius and extend each end along Z |

The clearance field uses `thickness` in millimeters and defaults to zero. Its range is 0 through 10,000. For example, a 6 × 8 × 10 mm block with 1 mm clearance produces an 8 × 10 × 12 mm box or a Z cylinder with 6 mm radius and 12 mm length.

## Measurement

The [Blood kernel](../kernel/cad/analysis/bounding.blood) projects the current body onto the plane perpendicular to the chosen cylinder axis. On a polygonal boundary it finds the smallest enclosing disk from two or three supporting vertices. Its center can differ from the center of the bounding box.

For recognized balls, tori, cylindrical and tapered bands, the kernel uses the full circular supports, including extrema between display facets. A tilted circular rim projects to an ellipse. The solver finds the minimum enclosing radius along the projected spindle. A rounded block uses its rectangular core plus the blend radius. Other shapes, including combined solids and dressed rims, use the evaluated faceted boundary. Allow for this approximation when sizing stock.

The cylinder stores an analytic circular wall for measurements and STEP. The preview and STL use inscribed facets. The solver does not rotate the stock to optimize its orientation.
