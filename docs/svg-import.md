# Opening an SVG sketch

Choose **File → Open project** or **Home → Open** and select one SVG file. The importer opens a new project with an editable outline or guide on Top. It reads vector geometry directly in Blood. It never renders the input as a web page.

## Try the cam shoe

The **Imported cam shoe** gallery example opens the following SVG through the importer, then adds a 4 mm extrusion.

```xml
<svg xmlns="http://www.w3.org/2000/svg" viewBox="-2 0 26 15" width="26mm" height="15mm">
  <path d="M0 0 H24 V12 c-8 4 -16 4 -24 0 A10 10 0 0 1 0 0 Z"/>
</svg>
```

The **Profile chords** sketch defines the four corner positions. **Spline 1** bows the lower edge outward by 3 mm, and **Imported sketch** adds a circular arc of radius 10 mm and height 2 mm on the closing edge. Double-click either linked row to change its dimensions. Select the last sketch for **Extrude**, **Export profile SVG** or **Export profile DXF**. Exporting the first row gives only the straight chords.

The original circle and spline controls survive a supported SVG round trip. An extrusion uses the same bounded curve sampling as other linked sketches. For this example the 4 mm extrusion measures about 1,409.23 mm³. When extruding an imported profile, check the inspector's **Units** before entering the depth. Save a BloodForm project to preserve history, parameters and dependent solids.

## Shapes

Use a single drawable element. Presentation attributes do not turn a stroke into a solid outline. An open path remains a guide even when an SVG viewer fills the region between its ends.

| SVG geometry | Result |
| --- | --- |
| `circle`, `ellipse` | An editable center and diameter or two principal diameters. Orthogonal axis scales and rotation are supported. |
| `rect` | An editable rectangle, including a corner radius if the transformed corners are circular. A full-radius horizontal end becomes a slot. A sheared straight rectangle becomes a polygon. |
| `polygon` | A closed polygon in either winding. Concave profiles are allowed. |
| `line`, `polyline` | An open straight guide. Repeating the first point closes the profile. |
| One closed `path` | A polygon with linked circular arcs and cubic Bézier segments where present. |
| One open `path` | A straight chain or a single circular arc, quadratic or cubic. Use **Surface extrude**, **Plane along path** or **Export curve DXF** with the guide selected. |

The path reader supports absolute and relative `M L H V A C Q Z`, including implicit lines after the first move. `Z` or a return to the first point closes the contour. Circular arcs require equal positive radii and uniform transformation. The reader honors both arc flags and scales up undersized radii to span the endpoints. For closed profiles it splits arcs over half a turn and arcs on two-endpoint contours at their true midpoints. Two complementary arcs can recover a single circle.

The importer raises a quadratic to a cubic without changing its shape. In closed profiles the two cubic controls must project to one-third and two-thirds of the chord. The editable values are their signed offsets from the chord. An open cubic can use general control positions subject to the [open sketch checks](open-sketch.md). Unsupported handles are rejected instead of being moved to fit.

## Coordinates and transforms

- Positive SVG Y points down. The importer reflects Y once to convert to sketch axes. The outer reflection in BloodForm exports therefore cancels on import.
- Unitless coordinates are user units. With no physical viewport scale, one user unit is one CSS pixel, or 25.4 / 96 mm. Length attributes accept `px`, `mm`, `cm`, `in`, `pt` and `pc`. Percentages are unavailable.
- A `viewBox` with both viewport dimensions sets the drawing scale. Default `xMidYMid meet` uses the smaller scale, while `none` permits independent X and Y scales. Omit both dimensions to retain the pixel scale. The viewBox minimum and centering margins define the viewing window. Import keeps the drawing origin and includes geometry outside the window, preserving negative and off-center positions in exported sketches.
- Groups and shapes accept ordered `translate`, `rotate` with optional pivot, `scale` and six-number `matrix` transforms. Singular transformations are rejected. Skewed circular or elliptical primitives and elliptical arc commands are unsupported.

## Limits and failure handling

Use plain ASCII XML, optionally beginning with a UTF-8 byte order mark and XML 1.0 declaration. The input limit is 1,000,000 bytes, with up to 256 markup tokens including comments, nesting depth 16, 24 attributes per element, 65,536 bytes per attribute and 16 transformations per list. The file must contain one root `svg` and one shape, optionally inside groups. Additional shapes, holes, compound paths, stylesheets, hidden geometry attributes, external resources, active content, entity references and unsupported elements or attributes reject the whole import.

A closed sketch has 3 to 96 chord vertices and at most 24 linked curve edits. The base polygon and each intermediate sketch must remain simple and fit within 96 sampled vertices. A trial 1 mm extrusion checks the result and is discarded. Open guides are checked through normal history replay and accept up to 64 vertices. Invalid or unsupported SVGs leave the active project unchanged.

The kernel entry point `cad_import_svg` receives the input byte span and an output buffer. It returns the required byte count of a UTF-8 v1 project, or zero on rejection. A short buffer can be retried and receives no partial output.
