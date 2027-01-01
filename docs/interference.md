# Assembly interference

Open **Design → Assemble**, press **/** and choose **Check interference**. The report lists each pair of instances that shares material, with the common volume in mm³. The instance numbers match the assembly tree. Close the report with **Done** or **Esc**. Run the command again after moving a part.

Hidden instances count. Suppressed instances only supply their coordinate frames to mates. A pair that touches at a face, edge or point has zero common volume and stays out of the report. Three overlapping instances can produce three rows, so summing rows would count some material multiple times.

The check leaves the document, selection, undo history, mass properties and exports unchanged.

## Kernel queries

- `engine.interference(features, instances, components?)` returns `{ first, second, volume }[]` ordered by the original zero-based row indices. The assembly contains up to 32 placements of the root or [embedded parts](assembly-components.md). All 496 pairs can appear.
- `engine.interferenceVolume(first, second)` takes two independent feature histories in the same coordinate system and returns a volume in mm³, including zero for disjoint inputs. Neither history needs to belong to an open project.

The [Blood kernel](../kernel/cad/assembly/interference.blood) resolves the same mate chain as the assembly preview. It uses spherical caps for balls and spherical shells. Parallel cylinders, tubes, steps and cylindrical cavities use circular segment areas integrated across the shared axial spans. Coincident assembly copies use the source part’s measured volume, including any available analytic measurement.

For other pairs the kernel clips each boundary against the other part's Boolean history and validates the resulting closed volume. Curved faces in this path use facets. Interference and gaps smaller than the facet error may differ from the ideal surfaces. The geometry tolerance is 10⁻⁸ mm. An invalid boundary or unsupported result stops the report. No partial report is returned.

Run `pnpm build`, then `node --experimental-strip-types --test tests/interference.test.ts` and `pnpm exec playwright test tests/interference.spec.ts`.

## Minimum distance

Choose **Design → Assemble**, select two instances with **Shift** and open **Minimum distance (clearance)** with **/**. If the assembly contains exactly two unsuppressed instances, the command chooses them automatically. The report shows the shortest distance and both closest points in world coordinates. A zero distance means the two solids share at least one point. Use **Check interference** to distinguish a shared volume from simple contact.

`engine.clearance(features, instances, first, second, components?)` accepts two distinct zero-based instance indices. The return value includes `distance` in millimeters, world-space `first` and `second` points with X, Y and Z coordinates, and an `analytic` flag. The points correspond to the input order. When multiple pairs have the same distance the kernel returns one pair. For overlap, it returns the same point in both solids.

The [distance query](../kernel/cad/assembly/clearance.blood) measures recognized spherical and hollow spherical bodies, parallel cylindrical bands, tubes, parallel ring tori and rounded blocks analytically. Other cases use the closed faceted boundary. The solver tests face projections, crossings, and nearest interior points on two edges. It also checks for complete containment of disconnected components. Bounds exclude distant triangles from the search. Distances below 10⁻⁸ mm count as contact. The faceted search supports up to 300,000 triangles per part, with a budget of 20 million candidate triangle pairs and a separate limit of 20 million triangle and shell combinations.

The **Tilted shaft clearance** gallery example checks a 3 mm gap on two inclined shafts. Automated checks are in [clearance.test.ts](../tests/clearance.test.ts) and [clearance.spec.ts](../tests/clearance.spec.ts).
