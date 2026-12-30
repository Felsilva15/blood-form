# Opening a DXF sketch

Use **File → Open project** to open a text DXF containing one closed profile or one open planar guide in model space. The new part contains an editable **Imported sketch**. Double-click that row to change the geometry.

## Closed profiles

Select the imported sketch to extrude it. It keeps its original position on Top (XY), including negative coordinates. Use **Imported indexing key** in the gallery to try a 6 mm extrusion of the two-tooth outline. Its volume is 2,544 mm³.

- One `CIRCLE` becomes an editable center and diameter.
- One closed `LWPOLYLINE` becomes an editable polygon. List each corner once and set the closed flag. Either winding works. Concave outlines are allowed.
- Any edge can carry one nonzero bulge, including the closing edge. Arcs may bend in either direction and sweep up to 180°. The file opens with a base polygon called **Arc chords** and a [linked three-point arc](sketch-tools.md#three-point-arc) for each curved edge. Double-click a linked row to change its signed arc height. Select the final **Imported sketch** to extrude or export the whole outline. DXF export preserves the original corners and writes each circular arc as one signed bulge.

The profile must lie at Z = 0 with a +Z normal. The original polygon and each successive arc sketch must enclose a single region without crossing or touching itself. The reader applies the arcs in vertex order. Every intermediate sketch must fit within 96 sampled vertices. A single semicircle uses 64 spans. Multiple arcs share the available points with a minimum of four spans per arc, allowing at most 24 curved edges. The importer checks that a 1 mm extrusion can be rebuilt and discards that trial solid.

## Open guides

Select the guide to use **Sweep on curve**, **Plane along path** or **Surface extrude**. To try this, open **Inclined service bend** in the gallery, select **Imported sketch**, choose **Export curve DXF**, then open the downloaded file. The new part keeps the inclined 18 mm radius arc and its 270° sweep. You can edit its start, through and end points or reverse its direction.

| DXF entity | Editable result |
| --- | --- |
| `LINE` | A line with two endpoints |
| Straight open `LWPOLYLINE` | An open chain of 2–64 XY points at Z = 0 with a +Z normal |
| Open 3D `POLYLINE` | A planar chain of 2–64 world points. Use flag 8, `VERTEX` records with flag 32 and one `SEQEND` |
| `ARC` | A three-point arc, including major arcs and arcs crossing 0°. Supply the complete extrusion direction for an inclined arc |
| `SPLINE` | A planar cubic Bézier with four controls. Use flag 0, degree 3, two increasing knot values repeated four times each, and no weights or fit points |

The importer converts DXF arc centers and angles from object coordinates to world coordinates. It reconstructs a principal plane or adds **Imported plane** for an offset or inclined support. A line alone cannot identify its original sketch plane, so the importer prefers a constant-coordinate plane, then a plane containing the line and parallel to Z. The world path and its direction stay fixed. DXF stores the geometry only. Save a BloodForm project to retain original construction links and dependent features.

The [open sketch limits](open-sketch.md#limits-and-project-fields) apply after unit conversion. Every control or vertex must lie in a single plane. The recovered plane origin and local coordinates must fit within ±10,000 mm per axis. Self-crossing chains, zero-length edges, degenerate arcs and looped or stationary cubics fail validation.

## Units

Coordinates are converted to millimeters using `$INSUNITS` from the header.

| Value | Drawing unit | Millimeters per unit |
| --- | --- | ---: |
| Missing or 0 | Assumed millimeters | 1 |
| 1 | Inches | 25.4 |
| 4 | Millimeters | 1 |
| 5 | Centimeters | 10 |
| 6 | Meters | 1,000 |

Other unit codes fail. Set the drawing units before saving if the source values are unitless and represent inches.

## File limits

Save the profile separately from the drawing sheet. Additional entities, holes, chains of separate lines, open polylines with bulges, ellipses, multi-span or rational splines, block inserts, nonplanar paths, nonzero widths, thickness and paper-space layouts containing geometry are unsupported. Hidden entities, profiles on frozen or switched-off layers, unknown entity attributes and unsupported records cause the entire import to fail. A drawing DXF with multiple views cannot be opened as a sketch.

Input must be UTF-8 text with paired group codes and values. The reader accepts LF, CRLF or CR line endings and an optional UTF-8 byte order mark. The file picker accepts up to 1,000,000 bytes. The kernel allows up to 1 MiB, 32,768 group pairs, 1,024 bytes per line, 512 layers and 640 groups in the profile. Binary DXF files are unsupported.

## Kernel interface

`cad_import_dxf` takes the input byte span and an output byte span. The return value is the size in bytes of a version 1 project encoded as UTF-8 JSON. If the buffer is too small, retry with that capacity. A return value of zero indicates rejection. Neither an undersized buffer nor a rejected file receives partial output.
