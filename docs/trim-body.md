# Trim and split a solid

Create a construction plane that crosses the solid. Select it in the Model browser, then open **Search commands** with **/**. A coordinate system also works, using its local XY plane.

- **Trim body** opens the feature editor. Choose **Negative** to keep material opposite the plane normal, or **Positive** to keep material along the normal. Choose **Accept** to add a linked trim. Double-click it to change the trimming plane or side.
- **Split body into parts** opens two Part Studios. Each starts with a copy of the current model history, material, units and configurations followed by a trim. The original project stays open. Changes to one copy affect only that copy. Save each tab separately. Assembly placements stay with the source document.

In **Diagonal fixture half** from the gallery, a plane through opposite corners divides a 32 × 32 × 12 mm fixture. One rectangular port remains on each side. Change **Keep side** to see the other port. Each side has a volume of 5,856 mm³.

## Behavior and limits

The plane acts on the full solid at the trim's position in history. It must cut through material. Tangent contact and a plane in an empty gap cannot make a new cap. A plane that crosses several disconnected solids can cut more than one at once. Use **Section** to inspect a temporary cut without adding history.

The new cap is planar and accepts sketches. Later edits such as through cuts, additions and transforms rebuild on the retained material. Moving the construction plane regenerates the trim. Suppressing the plane deactivates its dependent trim. Suppressing the trim alone restores the uncut model.

The [Blood implementation](../kernel/cad/solid/trim_body.blood) operates on the faceted boundary. Trimming a round part can change its volume slightly compared with analytic evaluation. Splitting curved faces with an arbitrary curved sheet and linking the two output documents to future source changes remain unavailable.

A version 1 feature uses `shell_kind: 23`, a one-based plane `reference` and `open_face` of 1 for negative or 2 for positive. A history can have up to 128 rows including the trim.
