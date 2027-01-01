# Guided cuts for walls, edges and backbores

In **Manufacturing → Simulation → Guided cuts**, select a [flank](../examples/cam/strategy.json), [edge break](../examples/cam/strategy-edge.json) or [backbore](../examples/cam/strategy-backbore.json) example. The Blood kernel generates straight machine moves through `engine.strategyCam(raw)`. Each path holds the chosen head orientation throughout. The kernel recovers tool positions from programmed pivots and angles for independent section measurements. The report is for simulation and always has `qualified: false`.

## Common dimensions and limits

Supply millimetres for dimensions, degrees for angles and mm/min for `feed`. `radius` is the cutter radius. `reach` measures from the flat or conical mill’s tip centre or the spherical head’s centre to the holder. `holder` is its radius and `length` its axial length. The pivot lies at the far end of the holder. `height` is the wall height or material thickness. `clearance` sets the approach gap. Choose `tolerance` between 0.001 and 0.1 mm.

Tool and holder radii are at most 20 mm, holder radius must cover the cutter radius, and reach plus holder length is at most 80 mm. The nominal feed ceiling is 12,000 mm/min. Pivots remain within ±200 mm in X and Y and 0–250 mm in Z. Up to 32 optional `fixtures` are axis-aligned boxes with lower coordinates `x`, `y`, `z` and positive `width`, `length`, `height`. Conservative swept boxes enclose every move, including approach, lowering, lateral engagement and withdrawal. They can reject a narrow passage.

## Flank

Use `kind: "flank"` for one planar wall open at both X ends. The wall spans `-span/2` to `span/2`, from Z zero to `height`. Its plane satisfies Y = Z tan(tilt). Stock is on the lower-Y side. The approach is outside the left end. A straight, side-cutting cylinder follows the wall with a fixed tilt of 1–75° toward positive Y and exits at the right end.

An optional nonnegative `allowance` leaves this much stock normal to the face. The cutter must cover the complete face, clear the protected `floor` Z and keep the holder above the top edge. The example leaves 0.2 mm on a 40 mm wall tilted 20°. Measurements at nine evenly spaced vertical heights compare actual normal stock with the target. The contact generator is parallel to the ruled face throughout the span.

## Straight edge break

Choose **Edge break example** and simulate a 1 mm horizontal setback on a 40 mm outer edge. Read the setback at each depth in the table. With a 45° half angle and a 15° tilt, the face meets the side about 1.732 mm below the top. Change the tilt to zero and simulate again. The vertical tool leaves a 1 × 1 mm bevel. Restoring the 15° tilt and increasing the minimum web to 10.5 mm rejects the cut.

Use `kind: "edge"` for stock below Z zero on the negative Y side of an open edge running along X. The edge starts at −span/2 and ends at +span/2. Leave both ends open for entry and exit. The kernel assumes a support plane at Z = −height extending beyond the workpiece.

| Input           | Meaning                                                                                                                           |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------- |
| `span`, `width` | Edge length up to 200 mm and horizontal setback from the side along the top face                                                  |
| `web`           | Required uncut side height above the support plane                                                                                |
| `tip`, `radius` | Flat tip radius and maximum cone radius in mm. A zero tip models a sharp point. The shank continues at full radius to the holder. |
| `half_angle`    | Cone half angle of 15° to 75° from the tool axis                                                                                  |
| `tilt`          | Fixed B angle of 0° to 60° toward positive Y. Keep at least 5° between the half angle and tilt.                                   |

The bevel depth equals width divided by tan(half_angle − tilt). The kernel centres the entire bevel on the straight cutting portion of the cone. It rejects contact reaching the tip flat or shank, insufficient reach, holder contact with the top face, support-plane interference and inadequate remaining web. Fixture checks enclose the cone in a full-radius cylinder. The section check reconstructs the cone from the emitted head pivots and angles, then measures horizontal setback at nine depths. This coupon does not resolve curved or closed edges, corner blends or adjacent faces.

## Backbore

Use `kind: "backbore"` for a reduced-neck spherical cutter entering an existing through hole on the Z axis. The top is Z zero, the underside Z = −height, and `bore` is the opening radius. The ball must clear this bore on entry. The reduced `neck` radius plus the centre's `orbit` radius must stay strictly inside it. The full-size holder remains above the top face.

The centre descends on axis to Z = −height − radius + depth, then moves sideways, traverses a full polygonal orbit, returns to the axis and withdraws. `depth` measures upward ball penetration relative to the underside. It must be positive and smaller than the radius. `web` protects the minimum material thickness above the deepest contact on the original bore lip.

The ball's intersection with the underside is a disk of radius √(depth × (2 × radius − depth)). Its ideal radial width past the bore wall is orbit + disk radius − bore. Straight chords shorten this width by at most orbit × (1 − cos(π / chord count)). The kernel refines until this loss fits the requested tolerance and leaves continuous positive coverage. It reconstructs actual width at each chord midpoint, where the loss is greatest. The example cuts about 0.736 mm beyond the original opening at the underside, with 0.5 mm neck clearance.

## Reading a report

- `moves` contains the tool centre, pivot, B and C angles, segment time and interpolation error. `seconds` totals the straight segments at the stated feed. Acceleration, spindle dynamics and setup time are excluded.
- `sections` lists `at`, `actual`, `target` and absolute `error`. Stations use height in millimetres for a wall, depth in millimetres for an edge and angle in degrees for a bore. `maximum` is the largest measured deviation.
- `width` is the wall span, top setback or nominal radial cut width. `minimum` reports the smallest protected geometric margin for the specific strategy. For a wall it covers the floor and holder. For an edge it covers the remaining web margin, support clearance, holder clearance and unused radial flute on either side of the cut. For a bore it covers entry, neck, holder and web. Fixture interference is checked separately.

These checks assume the specified planar wall, straight outer edge or already open cylindrical bore with free space around the approach and exit. They do not derive arbitrary workpiece surfaces, qualify physical equipment, compute cutting loads, or track residual volume outside the measured sections.
