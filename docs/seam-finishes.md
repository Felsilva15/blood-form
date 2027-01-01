# Fillets and chamfers on round solids

## Edit a seam in a project

Open the two solids in separate tabs. In the target tab, press **/**, choose [Combine parts](combine-parts.md) and position the tool so the two surfaces cross. Select **Join**, **Cut** or **Intersect**, then choose **Fillet** or **Chamfer** under **Seam**. Double-click the Combine row to change it later. **Sharp** removes the finish.

- Try **Blended twin cam** in the History gallery. The two 20 mm drums are 10 mm apart. Changing `spacing` in Parameters changes the distance and both fillet radii together. For different radii choose **Independent fillets**. A zero on one side leaves that seam sharp.
- In **Chamfered optical blank**, a 2 mm setback on a spherical lens produces a cylindrical belt. A sphere pair has one seam, so the independent options are invalid.

The project stores `seam_kind` (1 for a fillet or 2 for a chamfer), `seam_size` and an optional `seam_opposite` on the Combine row. Both sizes are in mm and can use parameter expressions. Remove an expression before removing its field. Sharp seams omit all three fields. Existing projects open with their original sharp edges.

[Saved finishes](../kernel/cad/features/finishes/saved_seam.blood) retain the contact geometry for STEP export, point measurements, volume, surface area and centroid. Whole-body moves, mirrors and uniform scale retain those supports. Later material edits and retained copies use the resulting faceted boundary. The [point query](../kernel/cad/analysis/wire_query.blood) measures to the limited arcs and straight edges of the cross section, then includes the ends of an extrusion or revolves the meridian for a sphere pair.

## Standalone operation

Use `engine.combine(first, second, operation, finish)` to join, cut or intersect two compatible round solids and finish the newly created seam. Each operand is an independent feature history. The result is a standalone part with exact STEP supports and source-based measurements. This API is also used by the **Fillets** group in the gallery.

```ts
const stock = feature({ shape: 1, width: 20, depth: 12 })
const tool = feature({ shape: 1, width: 16, depth: 12, x: 10 })
const crescent = engine.combine([stock], [tool], 'cut', {
  kind: 'fillet', distance: 0.5, opposite: 1.5,
})
const file = engine.step(crescent)
```

The **Unequal crescent tips** example rounds the two vertical edges of a crescent independently. Try **One rounded junction** for a single rounded edge or **Chamfered lens** to measure setbacks along a circular wall.

## Selecting the seam

- Choose `'union'`, `'cut'` or `'intersection'`. Omit the fourth argument to keep the original Boolean operation.
- Choose `kind: 'fillet'` for a tangent circular arc of the specified radius. Choose `kind: 'chamfer'` for a straight bridge. Each setback is measured as a chord on the corresponding circular section, starting at the original intersection.
- Supply distances in millimeters. Each nonzero size must be between 0.001 and 10,000 and must fit both walls.
- Two solid cylinders must have parallel axes and matching end planes. The positive seam lies along the first cylinder's axis direction crossed with the direction from the first axis toward the second. `distance` selects this seam. The second seam uses the same size unless `opposite` is supplied. A zero on one side leaves it sharp.
- Two intersecting spheres have one circular seam. Omit `opposite`. The two radii can differ, and the center line can point in any direction.

## Geometry

The [cylinder construction](../kernel/cad/features/finishes/seam_finish.blood) intersects the offset circles to find the rolling center. It offsets both walls outward on a union and inward on an intersection. A cut offsets the stock inward and the tool outward. Projecting the center back onto each circle gives the contact points. Circular segments and the chord polygon give signed area and first moments. The [wire exporter](../kernel/cad/features/finishes/fillet_prism_wire.blood) shares edges between both caps and the cylindrical or planar walls.

For [spheres](../kernel/cad/solid/ball_join.blood), the corresponding section revolves around the center line. Blood integrates the signed volume, first moment and surface area along the meridian. A fillet introduces a toroidal band. Depending on the two setback circles, a chamfer can produce a cylindrical wall, a cone or a planar annulus. The [STEP writer](../kernel/cad/exchange/step/ball_join_step.blood) preserves both spherical supports and the intervening surface.

Read volume, area and centroid from `part.analytic`. The preview, STL and inertia use the triangulated boundary. Try **Blended spheres**, **Rounded spherical scoop** and **Tapered sphere bridge** to compare the three surface types.

## Limits

Only two supported cylindrical or spherical stock histories with a transverse intersection qualify. Touching, disjoint or nested operands have no eligible seam. The operation rejects vanished arcs, a fillet that would form a spindle torus, a bridge crossing the retained wall, and samples that fail the boundary checks. It does not blend arbitrary surface networks or vary the radius along one generator.

Run `pnpm kernel` and `node --experimental-strip-types --test tests/saved-seams.test.ts tests/seam-finish.test.ts tests/ball-join*.test.ts`.
