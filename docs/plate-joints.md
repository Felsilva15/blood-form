# Plate joinery

Use **Design → Assemble** and press **/** to find **Finger joint** or **Tab and slot**. Select **Tab plate** and **Slot plate** in the dialog. Under **More slot plates**, add other receiving plates to machine several seams together. The tab plate should meet each receiver at a right angle along a straight edge.

**Apply** adds ordinary editable features to the affected parts. **Undo** restores all of them together. Use **Model** for the document's own part or **Open component in Part Studio** for a stored part. Tab and slot positions come from the solved pose at the time of the edit. Moving a component later does not recut its neighbor. Edit both sides when changing a fit.

## Finger joint

Try **Interlocking drain sled**. The 90 mm seams have seven bands each. The two outer bands are 15 mm wide, the five inner bands are 12 mm wide. The 0.2 mm clearance expands each opposing recess by 0.1 mm on each side.

- Start with a butt joint or a full lap. For a butt joint, the kernel extends the blank to reach the far side. For a lap it trims the existing overlap.
- **Pairs** sets the number of interior repetitions from 1 to 64. There are twice that many bands plus one. **Start with** exchanges the two sets of recesses.
- **End offset** adds length to each outer band. The remaining length determines the common pitch. Each finger must retain material after clearance.
- For assemblies intended for STL, start with the 0.1 mm default. A zero-clearance fit can coincide along real edges. If binary STL cannot preserve the two boundaries, use separate part files or STEP.

## Tab and slot

Try **Tabbed trestle rail**. Four chamfered tabs project 2 mm through a cap. Each slot has 0.25 mm extra space at each end and 0.15 mm on each side.

1. Butt the tab plate against the receiving face. Enter **Tabs** for a count or **Pitch** for center spacing. Leave both empty to fit a centered row automatically. Up to 100 tabs can fit per seam subject to history limits.
2. Set **Tab width** and **End distance**. The default width is three times the tab plate thickness and the end distance defaults to one tab width. One tab is centered.
3. **End clearance** enlarges slots along the seam. Blank **Side clearance** follows it. **Tab details** controls protrusion, tip chamfer and repeatable width variation. A given seed yields matching widths on the two parts.
4. In **Router relief**, select **Dogbone** to clear each corner diagonally or **T-bone** to move the cutter along a longer or shorter wall. Set the bit diameter and choose whether to relieve the tab roots too. See **Router-cut instrument shelf**.

Reliefs require enclosed slots, seam directions aligned with local plate axes and enough room for all cutter disks. A cutter that breaks through an outside edge or runs into another relief can invalidate the joint. Check a fit against your tool and materials before machining.

## Stock and limits

Each plate needs a separate, unlinked part source and one active occurrence. Open a nested assembly to machine its internal parts. Unlink a live tab before editing its copy. If the same component appears twice, replace the selected occurrence with an independent part first.

The smallest local axis extent defines thickness. Build flat stock on Top, Front or Right and position it with assembly rotations or mates. The entire straight tab edge must be intact over the shared interval. The receiver must cover the tab thickness. The kernel validates the joint against each rebuilt solid, including material removed by earlier features. If any pair fails, no part changes. The project limits of 128 features per part, 512 solid placements per history and 1 MB per file still apply.
