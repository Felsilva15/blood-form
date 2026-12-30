# Combine parts

Open two parts in separate tabs. In the target Part Studio press **/**, choose **Combine parts**, and select the tool part. Choose **Join**, **Cut** or **Intersect**. Use **Move X**, **Move Y**, **Move Z** and **Rotation Z** to position it. Accept to keep the new history row. Cancel returns to the original part.

- **Join** includes material from either part. **Keyed socket on a foot** joins a hollow boss to a mounting foot. The foot fills the bottom of the socket where the bodies overlap.
- **Cut** removes material wherever the tool is solid. In **Three-island die** the punch has three windows. These spare three islands and a later feature drills through the middle island.
- **Intersect** keeps only shared material. Try **Slotted keeper** for a rectangular blank or **Lens die from two parts** for a pair of round tools.

## Working with a saved tool

The tool is a snapshot in the target project. Its features, sketch references, named dimensions and material belong to that snapshot. You can close the original tab and reopen the saved design offline. The finished solid uses the target's material.

Select the Combine row and search for **Open tool in Part Studio** to work on the original tool geometry. Edit the tool in its own tab. Return to the target, double-click the Combine row and pick the updated tab in **Tool part**. Accept to replace the saved snapshot. Undo restores the previous one. A change in a separate tab never changes the saved target automatically.

On the target, [Parameters](parameters.md) can drive `x`, `y`, `z` and `angle` on the Combine row. Rotation about the world Z axis precedes translation. For a different rotation axis, apply a body transform in the tool part first. Suppressing the Combine row skips the entire operation.

## Supported geometry

Each side needs a closed part. Assemblies cannot serve as tools. Contact at only an edge or vertex can produce a non-manifold boundary, which the kernel rejects. A cut that misses the target has no effect and gets a history warning. An empty intersection or complete removal fails. A supported result can have disconnected solids or enclosed voids.

Supported pairs of spheres and parallel cylinders with matching end planes retain exact mass properties and STEP surfaces. Other combinations use the faceted boundary. A later operation can end exact recognition. Set **Seam** to **Fillet** or **Chamfer** for a smooth join or a chord setback. With cylinders you can choose independent sizes and leave one side sharp by entering zero. See [round seam finishes](seam-finishes.md) for examples and limits.

A v1 Combine feature has `shell_kind: 24`, an `operand` containing a part snapshot, and optional `cut` or `intersect` flags. Leave both flags false for a union. The kernel replays the source from its own origin and remaps its planar supports to the Combine row. Limits include four nested tools, 128 rows per history, 512 evaluated solid placements and a 1,000,000-byte project file.
