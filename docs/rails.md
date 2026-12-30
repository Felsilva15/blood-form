# Path sweeps, multi-section lofts and screw sweeps

For two or more independently drawn sections, use [Loft through sketches](section-loft.md). The three operations below use one closed, linked sketch. Its center anchors the first section. Input coordinates are in millimeters relative to this center in the local sketch frame. Set `z` on the operation to offset the starting plane. A station gives an absolute displacement from the first section. Omit the starting station at `(0,0,0)`.

Use `cut: true` to subtract the tool, `intersect: true` to retain the common volume, or leave both off to join. These flags do not change the direction of travel. The endpoint defines a new reference frame for a following sketch. The length comes from the rail or pitch and turns. These features do not use extrusion depth.

## Path sweep · form 4

The following feature pair sweeps a 4 × 2 mm section along three segments totaling 36 mm. Its volume is 288 mm³.

```json
[
  {"sketch":true,"width":4,"length":2},
  {"profile":1,"form":4,"rail":[
    {"x":0,"y":0,"z":12},
    {"x":15,"y":0,"z":12},
    {"x":15,"y":9,"z":12}
  ]}
]
```

The kernel aligns the sketch normal with the first leg and transports the section along a 3D polyline without adding roll. A leg directly toward local −Z uses a half-turn around X. At each bend, the two legs meet on their bisecting plane. Set `reverse` to reflect the path across the starting sketch plane.

Supply 1–64 stations. Each leg must be at least 0.01 mm long. The cross section is constant. Reversals, folded miters, closed loops and intersecting legs are unsupported. The clearance check for nonadjacent legs is conservative and may also reject a tight arrangement whose separation cannot be established by its projection tests.

### Reducer sweep

Select one sketch and search for **Reducer sweep**. As with Path sweep, enter each station relative to the sketch. Set its scale relative to the original section. The first and last quarters of a changing leg remain straight at the two endpoint sizes. The middle half tapers between them. This leaves equal sections on both sides of the miter. A scale of 1 retains the original size. A bend that cuts into its transition is refused.

Try **Reducing miter elbow**. A 40 mm leg takes an 8 × 6 mm inlet down to half size. After a right-angle turn, a 50 mm leg widens it to 1.5×. The two legs contain 1,160 and 2,800 mm³ before mitering. The complementary cuts preserve their total of 3,960 mm³. Keep sufficient room for the straight portions. The same 64-station and 16,384-wall budgets apply, including the two added transitions per changing leg.

## Multi-section loft · form 5

Each station may also set a positive uniform `scale` and an absolute in-plane `angle` in degrees. Defaults are 1 and 0 respectively. This example expands the section at 10 mm and narrows it at 18 mm.

```json
[
  {"sketch":true,"width":4,"length":2},
  {"profile":1,"form":5,"rail":[
    {"x":3,"y":0,"z":10,"scale":2,"angle":30},
    {"x":7,"y":2,"z":18,"scale":0.5,"angle":60}
  ]}
]
```

Supply 1–64 stations, each at least 0.01 mm higher in local Z than the preceding one. Set `reverse` to loft below the starting plane. The loft interpolates position, scale and rotation of a single profile. It cannot mix unrelated contours. The kernel subdivides twists into increments up to 5° and rejects twisted strips that fold through the center.

## Screw sweep · form 6

The profile must lie strictly to the right of the local line `x = axis_x`, parallel to sketch Y. A positive turn carries +X toward +Z. Set `reverse` to change the hand of rotation. The signed `pitch` gives the displacement along sketch Y per turn, independent of the hand. The following partial feature objects make an external thread on a shaft. Set `cut` on the last feature to mill a matching groove.

```json
[
  {"shape":1,"width":20,"depth":20},
  {"sketch":true,"support":1,"shape":3,"sides":3,"width":4,"length":2,"x":10,"y":4},
  {"profile":2,"form":6,"pitch":6,"turns":2}
]
```

Use 0.001–32 turns, including fractional turns. A full turn or more requires pitch magnitude greater than the profile's axial height, with clearance at the kernel tolerance. Absolute pitch must be 0.01–10,000 mm and total axial travel at most 10,000 mm. The screw uses 64 angular intervals per revolution for straight-edged profiles and 32 for curved profiles. Individual profile points describe helices in the radial sketch plane. The section stays in that plane as it turns.

## Boundary and verification

The three operations produce faceted solids. Nonplanar strips use four triangles meeting at a bilinear midpoint to preserve mirror symmetry. Each interval contributes a separate partition to Boolean classification. Only the start and finish caps enter the external boundary. STEP, STL, volume, mesh and point queries all use this same faceted result. Thread dimensions describe the supplied profile and pitch. There is no automatic thread standard, fit allowance, lead-in or runout.

A tool can span up to 16,384 profile edges times intervals. Loft interpolation also has a 2,048-interval limit. For example, a 128-edge circle permits up to four screw turns. Twisted and helical spans require an interior center for the constructed strip faces. Standard feature and topology limits also apply.

Run `pnpm kernel` followed by `node --experimental-strip-types --test tests/rails.test.ts`. The [Blood gallery cases](../kernel/gallery/catalog.blood) include a bent through passage, twisted sections, threaded shaft, helical cut and a rejected overlapping thread.
