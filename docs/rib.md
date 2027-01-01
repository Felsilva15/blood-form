# Straight reinforcing ribs

Select one planar face in **Design → Model**. Press **/**, search for **Rib** and choose the command. Adjust the dimensions in the inspector. Accept joins the web to the existing solid. Double-click the rib in the feature tree to edit it again.

The web has a rectangular footprint and a right-triangular side profile. Its tall edge stands perpendicular to the support. The top slopes down to the opposite end. The footprint starts centered on the selected face's surviving extents.

| Field | Project key | Meaning |
| --- | --- | --- |
| Length | `length` | Run from the tall end to the tip in mm |
| Height | `depth` | Height at the tall end in mm |
| Thickness | `thickness` | Full width across the web in mm |
| Direction | `angle` | Degrees from the face's sketch X axis toward sketch Y |
| Along | `offset_x` | Move the footprint center along the run in mm |
| Offset | `offset_y` | Move across the run in mm, positive 90° from Direction |

The [Blood kernel](../kernel/cad/features/rib.blood) stores the rib as `shell_kind: 9` with the source feature's one-based `reference` and local `face` code. The rib follows changes to that face. Suppressing its source or source profile deactivates the rib. Remove dependent ribs before deleting the source. The slope and three upright faces can support later sketches.

The entire footprint must lie on the same planar support. A hole, recess, gap, or second coplanar feature under the footprint prevents the operation. Other material must not intrude into the web. Length, height and thickness each range from 0.01 through 10,000 mm. The perimeter of a curved cap uses the evaluated facets. This command supports a single straight web with constant thickness. Curved paths, draft, edge blends and automatic extension to adjacent walls are unavailable.

The [gallery example](../kernel/gallery/rib.blood) joins a 40 × 10 mm triangular web, 3 mm thick, to a 60 × 32 × 6 mm plate. The web adds 600 mm³. The complete solid measures 12,120 mm³.
