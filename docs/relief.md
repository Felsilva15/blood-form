# Planar Emboss and Deboss

In **Design → Model**, select a planar face and draw a closed sketch on it. Finish the sketch, select its feature in the browser and press **/**. Search for **Emboss** to raise the shape or **Deboss** to recess it. Set the height or depth in the inspector, then accept. To make several marks together, Ctrl-click their sketches in the feature tree before opening the command.

The selected sketches stay editable. Double-click a sketch to change the outline, position or angle. Double-click the relief to change its shared height or depth. Each resulting cap or floor can support another sketch.

## Rules

- Use 1 to 64 individual profiles on the same planar face. Each must sit directly on the face. The full footprint must be supported, including the interior of concave outlines.
- A linked offset, mirror, arc or Bézier profile inherits the original face. Edit the source or the linked profile to update the relief. Projecting onto a datum or principal plane breaks that face association.
- Keep marks separate. Overlapping regions, nested outlines, sketch patterns and profiles that extend across holes are unsupported.
- Emboss grows outward along the face normal. Deboss cuts inward and needs a continuous floor. Both accept 0.01 to 10,000 mm of travel. Material in the way of an emboss or a breakthrough on a deboss invalidates the preview.
- Suppressing a linked sketch deactivates the entire relief. Restoring it rebuilds the marks together. Remove the relief before deleting a linked sketch.
- Curved outlines follow the evaluated prism facets. The command does not wrap sketches around curved faces.

## Project records

The [Blood kernel](../kernel/cad/features/relief.blood) uses `shell_kind: 10`, one-based sketch links in `profiles`, travel in `depth`, and `cut: true` for Deboss. The [face checks](../kernel/cad/topology/face_merge.blood) test the surviving support fragments, actual material change and end faces. A face reference uses the profile's position in the link list. Reordering sketch rows preserves these links.

The [gallery cases](../kernel/gallery/relief.blood) add two rectangular marks to a plate and recess an L-shaped profile in a side wall. Their expected volume changes are +192 mm³ and −48 mm³.
