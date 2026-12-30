# Boundary fill

Boundary fill selects enclosed volumes in the space divided by two or three solid parts. It can separate islands with the same inside/outside classification and can recover the empty space in a closed mold.

## Select cells

1. Open a part with a solid in another tab. Return to the active solid in Model and search for **Boundary fill**.
2. The active body is **Tool 1**. Select an open part for **Tool 2**. Its rotation about the part origin runs first, then its XYZ translation. Optionally choose **Tool 3** in its authored position.
3. Set **Cell 1 X**, **Y** and **Z** to one point strictly inside the desired region. Coordinates are absolute model millimeters. Use **Add cell** for up to eight distinct connected regions. If the preview is invalid, move the point off the surface, remove duplicate selections or close the opening in the tool geometry.
4. Choose the result and accept. Double-click the saved feature to change the operation, tools, offsets or points.

| Result    | Effect on the active body                                                                           |
| --------- | --------------------------------------------------------------------------------------------------- |
| New       | Replace it with the union of the selected cells. The original body remains in the editable history. |
| Join      | Add the selected volumes.                                                                           |
| Cut       | Subtract the selected volumes.                                                                      |
| Intersect | Keep only its material within the selected volumes.                                                 |

The original tabs remain unchanged. Each tool is a saved copy of a part history. To edit a tool after reopening, select the fill and search for **Open tool 2 in Part Studio** for Tool 2 or **Open tool 3 in Part Studio**. Edit the new tab, then pick that tab in the fill inspector to replace its snapshot. Each tool has its own dimension names. Use **Parameters** on the fill to drive Tool 2 with `x`, `y`, `z` and `angle` in degrees.

## Examples

- **Opposed fixture jaws** selects two diagonal pieces split by a keyed plate and a cross strip. Shift Tool 2 by 2 mm along X. One jaw widens as the other narrows. The mounting holes replay afterward.
- **Cast locator insert** selects a sealed pocket outside both mold halves. Moving Tool 2 up by 0.5 mm opens the pocket to ambient space. The selection becomes invalid until the pocket closes again.

## Replay and limits

The kernel replays the preceding features and both saved tool histories, classifies each point, and isolates the enclosing connected shell with its voids. Points stay fixed in model coordinates. After a tool moves across a point, the point may select a different region. The kernel rejects points within 0.00000001 mm of a tool face, repeated picks of the same cell, the unbounded exterior, empty results and nonmanifold outputs. It also checks tool nesting to four levels and applies the usual model complexity limits.

Only closed solid part histories can serve as tools. Open sheets, construction planes and assemblies cannot act as boundaries. The operation uses the kernel's faceted boundary for point classification, Boolean operations and STEP output. Choose points clear of sampled curved walls. A very narrow region or tangential contact can fail the closed-shell checks.

The v1 feature uses `shell_kind: 42`. It stores Tool 2 in `operand`, optional Tool 3 in `operand_b`, and the XYZ samples in `rail`. At most one of `keep`, `cut` or `intersect` may be active. All three are false for New. Suppression leaves the previous solid in place.
