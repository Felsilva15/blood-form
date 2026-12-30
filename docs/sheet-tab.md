# Sheet tab

Create a [sheet metal channel](sheet-metal.md) as the first feature. Search for **Sheet tab** to extend a straight wall at either end of the channel. Each tab joins the channel at the same gauge and follows its wall when you change flange or return angles. Add tabs, beads and perforations in any order before unfolding. Converted plates, path flanges, bend arcs and arbitrary sketch outlines are outside the supported set.

## Placement

- **Wall** selects the web, a flange or a return. **Tab width** measures the root of each tab along that wall. **Across wall** moves the center of the whole row from the wall midpoint. Positive values move toward increasing X on the developed blank.
- **Signed length** extends the positive Y end for positive values and the negative Y end for negative values. **Tip clip** trims both outer corners at 45°. **Hole radius** punches the center of the original rectangle. Set either value to zero to omit that detail.
- **Tab count** repeats the shape with **Tab pitch** measured center to center. Keep at least 0.01 mm between neighboring tabs at the same end and from each root to the ends of its straight wall. A clipped tab needs 0.01 mm of straight tip and side remaining. Nonzero clips and hole diameters must be at least 0.01 mm. Leave at least 0.01 mm between an integral hole and each edge.
- Double-click an existing row to edit it. **Parameters** exposes the dimensions as `width`, `length`, `offset_x`, `bevel`, `radius`, `nx` and `dx`. **Part configurations** also records the wall selection. A channel accepts up to 16 active tabs, 64 total openings including perforations and refolded cuts, and 10,000 mm of developed length.

## Development

**Unfold sheet** keeps the web fixed. Add circular, rectangular or slotted through cuts in the blank and then use **Refold sheet**. Each new cut must fit a single straight wall or a single tab. Keep tab cuts 0.01 mm inside the profile, including the root and clipped edges, and clear of other holes. Crossing the shoulder, entering a bend or grazing another opening prevents refolding.

Select a row to inspect **Sheet metal properties** or **Export bend table CSV** through that feature. Stock length includes the longest extension at each end. Bend lengths and allowances stay unchanged. A tab of width `w`, absolute length `L`, clip `c` and hole radius `r` adds `w × L − c² − πr²` of stock area. Multiplying by channel thickness gives the volume gain.

**Export developed DXF** gives a single closed perimeter on `CUT`. There are no internal cuts across the roots. The lower left of the bounding box is the drawing origin. Negative-end extensions shift the other features upward, including openings, bead marks and bend lines. Bends stop at the original shoulders. Stock calculations and DXF retain exact circles. The modeled solid, STEP and STL use 128 segments around an integral tab hole.

Try **Four-ear mounting channel** for two rows on opposite ends or **Tabbed stiffener blank** to follow a pilot hole from a flat tab through refolding.
