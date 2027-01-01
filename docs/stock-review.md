# Reviewing a machining simulation

See the [in-viewport review workflow](integrated-manufacturing.md) for interruption, event locations, revision history and saved paths.

Set `"review": true` on a [manufacturing job](manufacturing.md) to include the setup, intermediate material, checks and comparison in the JSON report. The result is an offline simulation. Its motion text contains comments only. A report cannot certify machine motion or workholding.

Use the [linked plate](../examples/cam/linked-plate.json) with [its CAD part](../examples/cam/linked-plate.bloodform). Save a copy of the job with review enabled. Generate it with the part. Inspect these checkpoints in order.

1. At the end of the pocket the floor is at Z −5 mm. The four drill centers are still at Z zero.
2. After the tool change the second tool drills to Z −10 mm. The pocket is unchanged.
3. Replay from the first checkpoint. The final material must match fresh replay. Move the clamp into the pocket or change the stock datum and repeat. Contact blocks the job. A stale checkpoint cannot be used even when the new datum happens to produce identical local motion.

## What to inspect

| Report field                                         | Meaning                                                                                                                                                                                                                                                     |
| ---------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `setup`                                              | Portable record of the supplied job, process, tool definitions, workholding, datum, interpreted units, time basis and limitations. The revision binds normalized input and part history. Regeneration of a linked job still requires the part.              |
| `path.moves`, `tooling`                              | Absolute endpoints in stock coordinates. Each segment starts at the previous endpoint. Indices are zero-based. Tool events identify the operation, selected tool ID, saved operation ID and boundary move. Time includes feed and plunge only.              |
| `checkpoints`                                        | Milling and sheet stock at selected operation boundaries. Each checkpoint includes the final move index, operation, key, sampled removed volume and row-major Z grid. The first cell is at the lower-left of the blank.                                     |
| `changes`                                            | Only samples lowered by a move. Each entry carries a move index, cell indices and the new Z level or per-cell depths for a variable-height move. The kernel reconstructs any display frame from the nearest preceding checkpoint and the following updates. |
| `turning_changes`                                    | Starting annuli followed by sections reconstructed from actual turning motion. The final sections must agree with the operation-based stock calculation. See [turning](turning.md) for insert bounds and the gripped interval during bar advance.           |
| `comparison`, `residuals`                            | Comparison basis and signed vertical difference per cell. Positive means material remains above the target. Negative means the sample fell below it. Nominal comparisons use the active operation regions. Omitted CAD details are outside the comparison.  |
| `rest_mm3`, `max_rest`, `overcut_mm3`, `max_overcut` | Estimated remaining and excess removal volumes in mm³ and maximum sampled height errors in mm. Relief retains its integrated tile-volume estimate. These are separate from the lower and upper bounds on the total removed volume.                          |
| `unknown_cells`                                      | Number of grid samples without an applicable comparison. A mixed job with an unsupported comparison reports the entire grid as unchecked. A lathe has no planar cells.                                                                                      |
| `warnings`                                           | Near misses, missing models, sparse checkpoints or unavailable comparisons. Always inspect these even if planning succeeded.                                                                                                                                |

Each tooling record binds one active operation to the inclusive range of positions from `at` to `end_at`. Its first motion goes from position `at` to position `at + 1`. The next operation starts at the previous final position. All positions share the frame, units, linear interpolation and verification limits in the setup sheet. The job carries the original cut names and tool definitions. A nested wall finish preserves intermediate islands in the nominal comparison. The [nested plate](../examples/cam/nested-plate.bloodform) demonstrates residual stock in the corners of both recesses.

## Milling workholding

In **Job setup → Setup**, add a box or choose **Add cylinder**. Set its role, dimensions and position in stock coordinates. A cylinder stands parallel to Z. X and Y locate the lower corner of its bounding square and Z locates its base. The diameter controls both `width` and `length` in the saved job. The kernel requires equal dimensions and a diameter and height of at least 0.001 mm.

Each milling fixture can carry a `shape` (`box` or `cylinder`), a `role` (`clamp`, `locator` or `support`) and a unique integer `id` from 1 to 999999999. Older records default to box, clamp and their one-based position. The editor assigns IDs before removing a fixture to keep the remaining references stable. All roles receive the same contact checks. Travel remains a plain axis-aligned box. These checks assume fixed workholding and do not assess retention.

Generate the [round locator example](../examples/cam/cylindrical-fixture.json). The slot ends at (11, 7) mm and locator 42 is centered at (12.5, 8.5) mm. Each radius is 1 mm, giving a minimum clearance of about 0.12132 mm. The near-miss warning identifies the locator. Changing its shape to `box` causes contact at the corner. The report includes `clearance_fixture` when a fixture is the nearest recorded pair. It gives the row number, ID, role, shape and tool component. The preview uses a 48-point display outline from `fixture_outlines`. The kernel checks the continuous circular boundary independently of that outline.

## Tool clearance

Set all three dimensions of a mill assembly in millimeters. `stickout` is the distance from the tip to the bottom of the cylindrical holder and must be at least the flute length. `holder_diameter` and `holder_length` define its finite extent. Omitting an assembly uses an upward, unbounded cylinder of cutter diameter for fixture checks and reports the holder as unchecked.

For level and vertical motion, the kernel measures the complete swept cutter and holder against each box or cylindrical fixture, including tangency between endpoints. For sloping moves it checks a conservative envelope spanning both endpoint heights. See [continuous motion](surface-milling.md#program-continuous-motion) for ball contact and the per-cell depths used by variable-height events. Clearance at or below 0.00000001 mm blocks the job. The diagnostic identifies the operation, move and fixture or stock cell. Travel checks cover the reference point translated by the stock origin.

Set `near` to a nonnegative mill warning distance. `clearance_min`, `clearance_move` and `clearance_pair` identify the nearest measured fixture pair or a closer holder-to-stock lower bound within the warning distance. A value of −1 means no measured gap was recorded. The holder check uses the guaranteed-cleared stock depth and expands cells by the half diagonal in `uncertainty`. Ambiguous stock contact blocks generation. Refine the sampling or revise the setup before trying again.

Neither these checks nor the preview model machine bodies, tool-change trajectories, retention, machine dynamics or controller behavior. For turned parts, supply [jaw and holder dimensions](turning.md) to enable envelope checks. Sheet work omits heat, standoff and released-part motion.

## Replay and evidence

The compiled Blood kernel exposes two separate entry points.

- `cad_cam_replay` accepts the original job as a JSON string, optional CAD features, the path and an optional complete checkpoint. It generates the canonical plan, validates the supplied motion and checkpoint, then consumes the submitted moves independently. An invalidated input, altered checkpoint, reordered event or changed feed rejects the corresponding evidence. A restart checks the final grid against the full calculation. Turning replays from initial bands.
- `cad_cam_frame` serves playback. It accepts the job string, path, grid dimensions, material changes, checkpoints, turning changes and an `at` move index. Its response supplies the tool and material for drawing only. Display data cannot authorize a plan or replace the checked replay.

The revision covers the complete job and ordered CAD history. This deliberately invalidates all saved checkpoints after any job or part edit, including downstream-only changes. The digest is a change identifier. Integrity checks also compare checkpoint contents and motion against regenerated evidence.

## Resource limits

The input job remains limited to 1 MiB. The replay and frame requests and resulting reports each have a 16 MiB limit. Review records at most 500,000 changed grid samples or 32,768 turning sections across all frames. Checkpoint copies share a 131,072-cell budget. Where full copies stop, subsequent moves are still available as individual cell updates. Exceeding a mandatory budget rejects the request. Use a coarser resolution or omit the optional history if necessary.

The [kernel replay tests](../kernel/cam/simulation/replay_tests.blood), [material checks](../kernel/cam/simulation/review_tests.blood) and [compiled-module tests](../tests/cam-review.test.ts) cover restart, stale inputs, moving and reversed playback, clearance and material checks.

## Reopen a review offline

In **Manufacturing → Job setup**, generate a job. Jump to an operation or checkpoint,
step through moves and switch between the motion, stock and available final residuals.
The plan's XY texture colors the kernel's samples by depth. In residual mode, green
marks samples on target, amber shows material left and red shows excess removal.
A sampled comparison can miss features between samples. The setup sheet lists exclusions.

**Setup sheet** saves a printable HTML document. **Export review with CAD inputs**
saves the full job definition, motion, revision and the attached CAD history in a
portable JSON file. Treat it as design data. **Open review** replays the file in
Blood before displaying a read-only result. Opening a packet leaves the active
part and setup unchanged. A revision identifies the checked inputs, not who
produced the file. A change to the recorded motion or a conflicting revision
prevents review. An ordinary job JSON contains settings only.

## Batch evaluation

Run `pnpm --silent cam --batch manifest.json` after building the kernel.
A manifest contains `entries`, an array of 1–16 records. Each record has a
`job` string containing the original JSON and optional `features` with the
attached part history. A saved setup already contains this string in
`manufacturing.job`. Results appear as `reports` in input order. The kernel
rejects unknown job keys, malformed jobs and unsupported combinations. A failure
identifies the job without returning earlier results. The manifest is limited
to 3 MiB and the combined output to 16 MiB. Each job starts from its own
declared stock.
