# Compare parts

In **Model**, finish the current edit and choose **Compare parts** in command search. Pick a reference from another open Part Studio or an earlier solid feature in the current history. Choose **Compare**. The reference and current part share the same world origin. The command leaves the camera, document, selection and undo history unchanged.

Try **Revised saddle rail** in the Inspection gallery. Use **After Rail · step 1** as the reference. The cable window removes 720 mm³. The two guide shoes add 960 mm³. The net increase is 240 mm³.

| Result | Meaning |
| --- | --- |
| Reference | Material in the original part |
| Current | Material in the active part |
| Shared | Volume occupied in both |
| Removed | Volume present only in the reference |
| Added | Volume present only in the active part |
| Net change | Current volume minus reference volume |

A moved part can show large additions and removals even when the net change is zero. Align the parts first if you want to compare them in the same position. Face contact alone has zero shared volume.

## Scope

The [Blood comparison](../kernel/cad/analysis/compare_parts.blood) replays two solid histories and measures their overlap. It uses analytic volumes for supported spherical pairs and parallel straight turned sections. All other comparisons use the faceted boundary for both the original volumes and their intersection. Small curvature changes can fall below the tessellation resolution. Equal volumes alone cannot establish geometric identity or a manufacturing tolerance. Assemblies have separate [clearance and interference](interference.md) commands.

The compiled method `compareParts(reference, current)` returns six volumes in the order above and a representation flag. A value of 1 indicates analytic evaluation and 0 indicates faceted evaluation. Both inputs must produce valid closed bodies. See the [compiled tests](../tests/compare-parts.test.ts) and the [offline workflow](../tests/compare-parts.spec.ts).
