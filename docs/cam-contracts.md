# Manufacturing regression contracts

Each fixture runs in the compiled Blood kernel. The [CLI contract test](../tests/cam-contract.test.ts)
compares typed requests, raw files, repeated evaluations and the command line. All dimensions
are millimetres, feeds are mm/min, and Z zero is the starting face. The output is for simulation only.

| Fixture | Coordinate and material model | Independent expectation | Explicit limits |
| --- | --- | --- | --- |
| [Plate](../examples/cam/plate.json) | Lower-left top origin, flat 4 mm cutter, vertical grid | Four 4 mm holes and 30 × 20 × 5 pocket with 2 mm corner radii. Total stock 24,000 mm³. Move fixture to X = 30 for rejection. | Axis-aligned box clamps. No retention check. |
| [Shaft](../examples/cam/shaft.json) | X radius in the job, diameter in the listing. Annular sections along negative Z | Removed volume π × ((256 − 144) × 30 + (144 − 100) × 6 + 16 × 16 + 4 × 8) mm³. Flipping retains the pilot. | Connected material, ideal blade and point tools. No chuck. |
| [Sheet](../examples/cam/sheet.json) | Tool diameter is kerf. Z describes a through-cut. | Interior before release. Refuse intersecting kerfs and attempts inside a released contour. | Stationary material, no heat or torch physics. |
| [Relief](../examples/cam/relief.json) | Absolute, row-major protected tile heights | Raised island remains. A narrow channel may retain material. | Top-down flat cutter, sampled excess. |
| [Model](../examples/cam/model.json) plus [part](../examples/cam/raised-land.bloodform) | CAD history evaluated in Blood before tile clipping | Protect the highest point of each tile. Reject competing heights or oversized geometry. | Supported prismatic history, up to 64 × 64 target tiles. |

[Analytic and pointwise tests](../tests/manufacturing.test.ts) check material independently of the
CLI comparison. [Sequence tests](../kernel/cam/contract_tests.blood) exercise incomplete and
misattributed motion before material replay. Every active operation must have a cutting move
and finish at clearance. Invalid inputs return diagnostics without a usable partial path.

[Job limits and operation parameters](manufacturing.md#specify-the-setup) apply to each request.
Grid estimates report bounds for the modeled sweeps. They do not certify local surface tolerance,
machine clearance or controller behavior. Feed minutes exclude rapid travel and ancillary time.
