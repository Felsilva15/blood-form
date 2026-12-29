# BloodForm kernel coverage

This guide lists supported operations, the gallery cases that exercise them and known limits. For commands available in the editor, see [workbench feature coverage](coverage.md).

## What to try

Run `pnpm build` and open `dist/KernelGallery.html`. Filter by test group or use **Find a case**. Open the input for dimensions and operation order. In the workbench, load a downloaded project through **File → Open project**.

| Area | BloodForm cases | Limits of the current implementation |
| --- | --- | --- |
| Booleans | Intersecting drums, Crescent cut, Asymmetric spherical caps, Cut with a hollow tool | Exact circular intersections are limited to specific primitives and histories. General intersections operate on planar partitions. On one spline surface, trim wires support union, cut and intersection. A general 3D Boolean between arbitrary trimmed curved bodies remains open. |
| Fillets and chamfers | Four corner radii, Rolling fillet between drums, Rounded spherical scoop, Tapered sphere bridge | [Polygon prisms](fillet-prism.md) support independent inside and outside corner radii. [Rolling fillets and chamfers](seam-finishes.md) support two intersecting spheres or matching parallel cylinders. Linear radius variation uses facets. General curved spines, patch networks and mixed corner setbacks remain open. |
| Shells and offsets | Rectangular sleeve, Drafted chute, Triangular duct, Hollow sphere | Wall offsets support selected convex solids, simple vertical prisms and round sections. One open spline sheet with UV holes supports faceted normal thickening. The [multi-face shell API](multi-shell.md) opens selected supports of a convex planar solid. Topology-changing offsets and multi-sheet thickening remain open. |
| Surfaces and intersections | Two rings through a torus, Three crossings of a wave, Plane-cut aperture, Clipped diamond | [Automatic discovery and seeded tracing](geometry-queries.md#finding-patch-intersections-without-seeds) return sampled paths. Closely spaced branches can be missed. Polygonal UV trims retain their spline images in STEP. Tangency resolution and general curved parameter-space trims remain open. |
| Sweeps and lofts | Five-rib canopy, Semicircular return bend, Spatial channel sweep, Raised thread | Open spline sheets support independent profiles, exact straight and selected circular sweeps and interpolated smooth rails. Solid path and screw sweeps use facets. Guide networks and general smooth closed lofts remain open. |
| Repair and topology | Split seam, Repaired gap, Domed block, Hollow quadrant | Sewing accepts planar perimeters or a closed network of four-sided spline patches with whole matching sides. Partial spline seams, arbitrary damaged B-reps and trimmed patch networks remain open. |
| Measurement and exchange | Drilled plate pair, Arched window frame, Triangular port in a curved sheet | Sewn spline solids and vector extrusions with openings retain their supports in STEP. Measurements use surface integration on these paths. Inertia and STL use triangles. STEP includes supported solids and open sheets. STEP import is unavailable. |

## Verification snapshot

The offline BloodForm gallery evaluated 217 inputs. It produced 140 solids and 43 surface results. The other 34 inputs returned their expected diagnostics. All 83 downloadable projects reopened in offline Chrome and retained their feature and placement data after saving.

A separate trim test exercised the three Boolean operations on all ordered pairs of rectangles from a 3 × 3 grid on a curved support. All 3,824 regular results agreed with the expected parameter areas. The other 64 unions correctly refused a connection through a single point.

An independent STEP reader checked all 140 solid files for valid boundaries, solid count, volume and area within 10⁻⁸ relative error, and centroid within 10⁻⁷ mm. For the six integrated spline solids the area check used high-order numerical quadrature of the reopened STEP surfaces and their bounds. The reader's aggregate area routine alone was inaccurate on some curved faces. Each of 33 exported sheets imported as one open shell with one face, the expected wires and edges, and no solid. A separate binary STL check found matching opposite edge uses and finite coordinates across 631,708 triangles. These checks apply to the tested files. They do not establish a global tessellation tolerance or cover all possible self-intersections.

## How to check the results

- `pnpm verify` builds both Blood packages, checks the WebAssembly imports, runs native and compiled tests and exercises the offline workbench and gallery.
- [Blood gallery cases](../kernel/gallery/catalog.blood) exercise the same compiled kernel as the editor. Each completed solid must produce STEP and STL with the expected shell and facet counts. Reference dimensions, point distances and topology checks depend on the case. Expected rejections require the correct diagnostic.
- **Analytic solids** identifies results whose measurements and STEP come from supported analytic surfaces. **NURBS solids** selects measured spline bodies that preserve their original supports in STEP. The viewport always displays triangles. **Faceted solids** identifies results whose triangles define the boundary used for measurement. **Surfaces** includes open and periodic patches. Only eligible open faces offer STEP.

See [editor coverage](coverage.md), [kernel evaluation](kernel.md), [queries](geometry-queries.md), [shells](shell.md), [sewing](sew.md), [sweeps](rails.md), [skin and rail surfaces](skin.md), [trims](trim.md), [sheet thickening](thicken.md) and [spline solids](patch-solids.md).
