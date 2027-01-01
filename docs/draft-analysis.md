# Draft analysis

In **Model**, finish the current edit, press **/**, then choose **Draft analysis**. The report opens for the current part. It leaves geometry, selection, history and saved settings unchanged.

1. Choose **World X**, **World Y**, **World Z** or an active construction axis. A coordinate system supplies its local Z axis. Selecting an axis in the feature tree before opening the dialog makes it the initial choice. Otherwise the pull starts along positive world Z.
2. Choose **Forward** or **Reverse**. The unit vector shows the pull in world coordinates.
3. Set **Wall tolerance** in degrees, from zero up to but excluding 90°. The default is 1°. Click **Analyze** after changing any option.

## Reading the report

A wall parallel to the pull has zero draft. A cap perpendicular to the pull measures +90° when its outward normal points along the pull and −90° when the normal points away.

| Band | Signed angle |
| --- | --- |
| Positive | Greater than the tolerance |
| Near vertical | Between the negative and positive tolerance, including both limits |
| Negative | Less than the negative tolerance |

Each band gives surface area in mm². Occupied bands also show their percentage of the total and the signed angle range. Reversing the pull swaps positive and negative area and preserves the area near vertical. The negative band can include an ordinary back face. Determining whether a tool can withdraw would also require checking for obstructions along its path.

In the gallery, open **Tapered die insert**, select **Die pull**, then run **Draft analysis**. At 1° the straight window contributes 352 mm² near vertical. The four sloped walls measure about 26.565°. Increase the tolerance to 27° and analyze again. Near vertical now covers about 1,282.2043 mm².

## Geometry and limits

The [Blood kernel](../kernel/cad/analysis/draft_analysis.blood) rebuilds the part and checks the closed boundary. It includes all material surfaces, including caps, bores and enclosed cavities. Suppressed features follow normal history evaluation. For each outward unit normal `n` and unit pull `d`, the signed angle is `atan2(n · d, |n × d|)`. Each triangle contributes its actual area once. Comparisons allow 0.000000001° of angular roundoff, and perpendicular caps stay at ±90°.

The report always uses the faceted boundary. Curved surfaces, including tapered circular profiles, can produce different areas or angles than their smooth equivalents. The check is local to each triangle and does not test visibility, clearance, interference or undercuts. It covers the current part only.

## Integration

`engine.draftAnalysis(features, options)` returns the unit direction, tolerance, total faceted area and three bands named `positive`, `neutral` and `negative`. Each band contains `area`, `percent`, `facets`, `minimum` and `maximum`. Empty bands have zero facets and no meaningful angle range. Pass either `axis` (0 for X, 1 for Y, 2 for Z) or `reference` (one-based feature index). Both may be omitted for positive Z. The other options are `reverse` and `tolerance`.

The `cad_draft_analysis` export accepts those fields alongside `features` in a JSON request of up to 1 MiB. It returns JSON byte length on success, the required size for a short buffer or a negative status on error. The [native](../kernel/cad/analysis/draft_analysis_tests.blood), [compiled](../tests/draft-analysis.test.ts) and [offline](../tests/draft-analysis.spec.ts) tests cover signed areas, invalid input, linked axes, suppression, rotations, openings and the read-only workflow.
