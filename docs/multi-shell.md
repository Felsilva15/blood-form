# Opening several faces of a solid

`engine.openShell(features, thickness, openings)` replays the stock history and removes a single inset core. The result is one closed solid with openings on the selected planes. Pass the returned part to `engine.boundary`, `engine.step` or `engine.stl`. Keep the input history and the selection together to regenerate the part after an edit. The operation returns a separate part and leaves the history unchanged. The [single-face shell feature](shell.md) is available for edits inside the history.

## Rectangular sleeve

```ts
const stock = [feature({ name: 'Stock', width: 40, length: 30, depth: 20 })]
const sleeve = engine.openShell(stock, 2, [1, 2])
```

Opening both ends removes a 36 × 26 × 20 mm core. The four walls occupy **5,280 mm³**. Both rims have inner loops, and the resulting boundary has one handle. Add code 3 to the list to open the positive X side as well. This creates a channel with **4,240 mm³** of material.

## Selecting planes

Direction codes refer to outward normals in world coordinates.

| Code | 1 | 2 | 3 | 4 | 5 | 6 |
| --- | --- | --- | --- | --- | --- | --- |
| Normal | +Z | −Z | +X | −X | +Y | −Y |

For an inclined or rotated face, build the stock, then pass the selected triangle's planar key from `stockPart.mesh.faceKeys[triangleIndex]`. The corresponding `stockPart.frames.get(key)` identifies its generating feature and normal. These keys start at 129. The triangle index itself is temporary, and the local face code alone does not identify the generating feature.

Any pick opens the entire supporting plane, including coplanar fragments created by Boolean operations. Two picks for the same plane are invalid, even when one uses a direction and the other uses a key. Selection order has no effect.

## Construction and limits

Blood checks that the stock is one convex solid and that each boundary polygon has a planar support. It intersects the stock with half-spaces offset inward from the retained planes. Thickness is measured normal to each plane, including drafted sides. Selected planes stay fixed so the core reaches each opening. The core must retain positive volume and a finite face at every opening.

After subtraction, the kernel checks triangle intersections, manifold incidence, shell count and volume balance. Removing all six faces of a box leaves no material. Opening four faces in opposing pairs leaves disconnected plates. Both cases fail before export. STEP uses the planar boundary, including the inner loops on each rim. STL uses the triangulated boundary.

- Supply 1–64 distinct openings and a thickness from 0.01 to 10,000 mm. The JSON request to `cad_open_shell` contains `features`, `thickness` and `openings` and is limited to 2 MiB.
- Stock may have up to 1,024 boundary polygons on 128 distinct planes. Curved faces, missing planar supports, inward corners and separate bodies are unsupported.
- Result limits are 2,048 boundary polygons and 6,144 triangles.

Code 62 reports an invalid request or history. Code 63 reports unsupported stock or an unavailable or ambiguous support. Code 64 reports a collapsed core or opening, disconnected walls, an invalid boundary or an oversized result.
