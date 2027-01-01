# Raised and recessed text

Select one planar face in **Model**, press **/** and choose **Text**. Enter a short label. Choose **Raised** to add material or **Recessed** to engrave it. Adjust **Letter height**, **Depth**, **Offset X**, **Offset Y** and **Rotation** in the existing inspector. Offsets follow the selected face's local axes. Accept, then double-click the feature to edit it again.

The [Blood stencil](../kernel/cad/sketch/lettering.blood) uses a 5 × 7 grid with a six-cell pitch. Open counters leave a bridge of material in letters such as A and O. Letters a–z use the same capitals as A–Z. The other supported characters are digits, spaces, hyphen, period, slash and plus. Use 1–16 characters with at least one visible symbol. The minimum letter height is 0.7 mm. There is no system-font dependency.

Keep each character entirely on the selected planar face. A recess must leave material underneath. If a label overlaps an edge, a void or existing geometry, change its size, depth or position. The editor keeps the previous valid preview while you adjust it.

Try **Raised inspection label** and **Engraved asset tag** in the [gallery](../kernel/gallery/lettering.blood). At a 14 mm letter height, the rotated FIT label adds 144 mm³ at a 1 mm depth. The BF-26 engraving removes 146 mm³ at a 0.5 mm depth.

A saved feature uses `shell_kind: 13`, `reference` and `face` for its support, `lettering` for its text, `length` for letter height and `cut` for a recess.
