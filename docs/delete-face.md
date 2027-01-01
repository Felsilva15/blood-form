# Delete face

In **Design → Model**, select the sloped face of a chamfer or a clipped corner. Press **/** and choose **Delete face**. Check how far the neighboring walls extend in the preview before accepting. The original features remain in the tree. Suppress **Delete face** to bring the removed face back.

The command can also restore an edge after a [Move face](direct-face.md) operation. Each surviving plane keeps its original face key so a subsequent sketch can use the extended surface. The project entry uses `shell_kind: 14`, the source's one-based `reference` and the chosen local `face` code.

## What can be healed

Use a single convex solid with identifiable planar faces. The [Blood kernel](../kernel/cad/features/delete_face.blood) removes the selected plane from the boundary constraints and intersects every pair of remaining planes. It clips each line against the other constraints to find the edges of the healed solid. Every edge must end at a finite corner.

Removing a chamfer from a box restores a sharp edge. Removing one of the six main faces of a plain box would leave an opening, so the preview refuses it. Nearly parallel walls can meet far beyond the original part. Check the resulting dimensions before accepting.

The operation rejects unbounded or degenerate results, curved walls and blends, perforated or concave solids, ambiguous coplanar faces from different sources, and inputs with more than 129 distinct support planes. The output must be a closed solid with positive added volume.

The [gallery example](../kernel/gallery/delete_face.blood) removes a 2 mm chamfer along a 40 mm edge, increasing volume from 9,520 to 9,600 mm³.
