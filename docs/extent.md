# Extrude and pocket to a reference

Use this when the end of a feature should move with another part of the design. A **plane** sets the end of the whole extrusion and must be parallel to the sketch. A **point** sets the height along the sketch normal. Its position in the other two directions does not affect the extrusion.

1. Create a [construction point or plane](construction.md) at the desired end. A coordinate system supplies its XY plane.
2. Select a finished sketch in the browser. Press **/** and choose **Extrude to reference** or, for an existing solid, **Pocket to reference**.
3. Choose **End reference**. The most recently created eligible reference is selected initially. Change **Starting offset** to move the start along the sketch normal. Accept the preview.

Double-click the feature to switch targets. Moving the target to the other side of the start reverses the extrusion. Flipping the plane normal leaves its position unchanged. Suppressing the target deactivates the feature and its dependent end frame until the target is restored.

## Examples

In **Adjustable seat**, the expression `let stock = 16` sets the top plane to 16 mm and the pocket floor to one quarter of that height. The 50 × 30 mm plate loses a 36 × 20 × 12 mm pocket. Change the stock definition to 20 mm in [Parameters](parameters.md) to raise the floor to 5 mm.

In **Oblique locating pin**, the sketch normal is (0.6, 0, 0.8). The projection of the point (10, 80, 10) is 14 mm. The starting offset is 2 mm, so the resulting 8 mm diameter cylinder is 12 mm long.

## Limits and project data

Both links must point to earlier features. The signed distance is measured in the [Blood kernel](../kernel/cad/features/extent.blood) from the offset sketch to the target. Its magnitude must be between 0.01 and 10,000 mm. A tilted end plane, an axis, through-all mode, a draft angle, a manual reversal, symmetric mode and a second depth are unsupported. Use regular **Extrude** for a manual depth or a drafted wall.

In an ordinary profile extrusion, `profile` is the one-based sketch number. A nonzero `reference_b` links the end to a construction feature. `z` is the starting offset. The current target determines the depth and direction on every rebuild, including STEP and STL exports. The saved blind `depth` has no effect while linked. Assign an expression to the target or starting offset to drive the height.
