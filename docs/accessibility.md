# Accessibility analysis

Use **Search commands → Accessibility analysis** in Model to check which portions of the finished part a straight approach can reach. The dialog inspects the rebuilt part, including through cuts, internal walls and separate solid bodies. It leaves the project and history unchanged.

**Tool comes from** defaults to World Z, meaning a tool approaching from above. Choose another world axis or an active construction axis. Selecting a construction axis before opening the dialog makes it the initial direction. For an arbitrary direction, choose **Custom vector** and enter X, Y and Z. The vector is normalized. Set **Sense** to **Reverse** to check the opposite approach. Choose **Analyze** after changing the inputs and **Done** to clear the report.

## Read the result

The five rows partition the full faceted surface area. Each percentage uses that full area as its denominator.

| Row                | Interpretation                                                           |
| ------------------ | ------------------------------------------------------------------------ |
| Clear              | Faces toward the tool with an unobstructed path.                         |
| Blocked            | Faces toward the tool with other material in the way.                    |
| Clear side walls   | Parallel to the approach with a clear path immediately outside the wall. |
| Blocked side walls | Parallel to the approach with an overhang on the free side.              |
| Facing away        | The tool would enter the part before reaching this side of the surface.  |

**Projected area** measures the silhouette perpendicular to the tool direction. Slopes contribute less to this area than to the surface area. Through holes can reduce the silhouette.

When a face or wall is blocked, the report gives a sample point in world coordinates and the distance from that point to the first obstruction toward the tool. The arrow connects the source feature to the blocking feature. Each sample comes from a blocked fragment. Other parts of the face can have different clearances.

## Examples

- **Slotted inspection bridge** has a slot that exposes 80 mm² of the deck from above. Suppress the slot and repeat the analysis. The blocked deck area increases from 968 to 1,048 mm².
- **Recess with a narrow mouth** exposes 96 mm² of a 480 mm² chamber floor from above. Reverse the approach and check the walls. Another 200 mm² inside the throat becomes blocked.

## Method and limits

Blood clips each candidate triangle against shadows cast by the other boundary triangles. Each covered fragment is removed before testing the next obstruction, so overlapping shadows count once. A surface can be partly blocked. The search uses a spatial index in the tool's coordinate frame. Parallel walls use the limit from the free side of the surface, which lets a path graze an aligned edge.

This is a straight-line test for a point. It omits cutter diameter, shank, holder, fixturing and machine travel. Curved surfaces follow the kernel's faceted boundary. Very dense or extensively overlapping geometry can exceed the inspection budget. The command then returns an error and discards the partial result.
