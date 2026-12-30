# Sheet bead

Create a [sheet metal channel](sheet-metal.md) as the first feature. Search for **Sheet bead** before unfolding or adding other solid edits. You can place up to eight active beads on the web, with sheet perforations before or after them. Double-click a bead to change its dimensions or direction. The command applies to the web of a native channel, including one with hems. Converted plates, flanges and curved walls are outside its scope.

## Shape and placement

- **Foot width** and **Foot length** size the outer footprint. **Across web** and **Along web** locate its center relative to the web center. At zero rotation the long direction runs along Y. Positive **Rotation** turns the footprint counterclockwise when viewed from above.
- Positive **Signed depth** raises the stamp toward positive Z. A negative value presses it toward negative Z. **Side ramp** and **End ramp** set the horizontal run between foot and crown on each side and each end. Both runs and the absolute depth must be at least 0.01 mm.
- **Clearance** sets the minimum gap around the footprint. Leave more than this gap to all openings, web boundaries and the vertical projections of bends, flanges and returns. Between two beads, the larger clearance applies. Touching fails even at zero clearance. The conservative projection check can exclude a stamp under a tall overhang.
- Use **Parameters** or **Part configurations** to drive the dimensions. In the saved feature, `width`, `length`, `depth`, `radius`, `second`, `thickness`, `offset_x`, `offset_y` and `angle` correspond to the nine fields in order. The bead's `thickness` field stores clearance. The channel supplies the actual sheet gauge.

For example, a 16 × 40 mm footprint with 4 mm side ramps and 6 mm end ramps has an 8 × 28 mm outer crown. The opposite skin follows four parallel ramp planes at the sheet gauge. For a ramp run `r`, absolute depth `d` and gauge `t`, its corresponding edge moves inward by `t × d / (sqrt(r² + d²) + r)`. The inside crown must retain at least 0.01 mm in both directions.

## Development and exports

Select a bead and run **Sheet metal properties** or **Export bend table CSV** for values through that row. The blank outline, bend allowance and bend stations stay fixed. The ideal folded area and volume include the two skins of the stamp. The model uses sharp corners and constant gauge. It does not simulate stretching, thinning, springback or tool radii, so the formed volume can differ from the nominal stock volume.

A through cut made normal to a folded flange or return must miss every bead, including the ramps. Even grazing a crown blocks developed DXF export because a single flat opening would omit the damage to the formed web. To punch only one wall, use **Sheet perforation** on that wall or cut the unfolded blank and refold it.

**Unfold sheet** removes the relief from the solid blank. Flat through cuts must clear the stamps when you run **Refold sheet**. **Export developed DXF** keeps the projected outer foot and crown on separate forming layers by direction, `FORM_UP` and `FORM_DOWN`. Only the blank boundary and through openings go on `CUT`. The folded STEP and STL contain the formed solid, with faceted bends and openings.

Try **Opposed web beads** to compare both directions, or **Refolded stamped rail** to inspect a new flat opening alongside a restored stamp.
