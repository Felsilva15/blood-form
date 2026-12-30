# Find identical copies

In **Assemble**, press **/** and choose **Find identical copies**. The report scans every active part in the current assembly. Use **Select group** to highlight its placements or **Done** to close the report. Neither action changes the document, merges source histories or creates links.

- **Shared source** means multiple placements use one source definition. Their features already update together.
- **Matching shapes** means at least two separate source definitions produced congruent solids. Each line lists one source, its material, quantity and assembly instance numbers. Matching geometry can have different materials, so review the materials before reusing a part.
- Suppressed parts do not count. When a subassembly contains multiple matching parts, its outer instance number shows the quantity inside it. Selecting a group highlights each outer placement once. A subassembly can appear in several groups.

Source numbers identify separate part definitions in this report. They follow the component tree in depth-first order. The current design's part appears as **Root**. Two independently embedded parts remain separate sources even if they share a name or a source tab.

## Examples

**Keyed tooling nests** has four fixtures. The first two share one definition. The third uses two pieces of stock and a different material but has the same finished shape. The fourth has an opposite-hand recess and stays out of the group.

**Bushing rails and spare** has two repeated rails with two bushings each. The loose spare is a drilled cylinder. It matches the four bushings made with tube primitives. Selecting that group highlights both rails and the spare.

## How the comparison works

The kernel rebuilds active sources in their local frames. It traces planar faces on each closed faceted boundary, including inner loops and enclosed cavities. It removes coplanar seams and verifies each straight subdivision against the whole replacement segment.

The longest directed boundary edge and its outward face normal define a right-handed frame. The matcher tries compatible edges in the other part and requires a one-to-one match of all vertices and all directed edges with their outward normals. Translation and rotation are allowed. Scaling and reflection are excluded. A mirrored part matches only when it also fits by a proper rigid motion. Separate lumps in one part must match under the same motion.

Vertex distances must be within 0.0000001 mm and transformed unit normals within 0.0000001. These tolerances apply to the modeled facets. Differently tessellated curved surfaces can give different results even if their ideal surfaces agree. A match does not certify manufacturing interchangeability.

Geometry comparison is limited to 100,000 triangles per source, 300,000 triangles across the scan and a budget of six million vertex and edge checks across candidate alignments. If a boundary cannot be resolved or a limit is reached, the dialog labels the results as partial. Repeated placements of a shared source still count.
