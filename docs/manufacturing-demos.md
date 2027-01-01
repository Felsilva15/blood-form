# Nine BloodForm manufacturing demos

In the offline demo folder, open `index.html` to watch the recordings or `BloodForm.html` to try them. From a checkout, build with `pnpm build` and open `dist/BloodForm.html` in a desktop browser. The project and job links below use repository paths. **Simulation only. No demo authorizes machine use.**

- **P0–P6** — Use **File → Open project** for a fresh copy of each linked `.bloodform` file. Switch to **Manufacturing → Job setup**. Use **Import job** for alternate jobs, **Generate job** to simulate and **Download report** to save results.
- **Indexed cuts and P7–P8** — In **Manufacturing → Simulation**, open one command at a time. Each starts with an independent example. Choose **Simulate** or **Run simulation**. For additional requests choose **Open JSON** or **Import** within that command.
- Dimensions are in mm and feeds in mm/min. The offline folder includes `inputs/` and `reports/` for comparison. Regenerate after edits.

## P0 — Repeat a job and catch a collision

1. Open the [reference plate](../examples/cam/reference-plate.bloodform). Generate, play to the end and download the report. Repeat.
2. Both reports should match, with 100 segments after the starting position, two tooling events, final Z of 6 and `removed` between `removed_min` and `removed_max`.
3. Expand **Setup**. Change the first fixture’s X from 59 to 30 and generate again. Expect a fixture error and no report button. Restore 59. This checks modeled contact only. [Reference cases](cam-contracts.md) · [Repeatability checks](../tests/cam-contract.test.ts)

## P1 — Save an independent drilling tool

1. In the offline folder open `examples/cam/shared-tool.bloodform`. Select **Mounts → Tool → Copy tool**. If using the repository’s [linked plate](../examples/cam/linked-plate.bloodform), **Mounts** already uses Tool 2, so skip copying.
2. Set Tool 2’s **Plunge** to 45. Generate, select **Save setup**, then **File → Save project**. Reopen the saved file and regenerate.
3. Check that **Tray** still uses Tool 1 at 80 and **Mounts** uses Tool 2 at 45. The project saves inputs only. **Local recipes → Store recipe** keeps a separate browser copy. [Setup checks](../tests/cam-setup.spec.ts) · [Operation overrides](../tests/cam-feeds.test.ts)

## P2 — Drive machining from CAD

1. Generate the [linked plate](../examples/cam/linked-plate.bloodform). Close **Job setup** and switch to **Model**.
2. Double-click **Tray**, set **Depth** to 3 and **Accept**. Edit **Mounts → Pattern**, set **X spacing** to 44 and **Accept**.
3. Regenerate the original setup. The floor moves from Z −5 to −3. Drilling moves from X 6 and 54 to X 8 and 52. Links require supported, uniquely named targets. Save a project copy for P8.
4. Try the [nested plate](../examples/cam/nested-plate.bloodform). On the second operation, **Entry and exit lead** of 200 fails. Set 1.5 and check for three finishing plunges. [Link rules](linked-machining.md) · [Nested boundary checks](../tests/cam-nested.spec.ts)

## P3 — Replay the tool change and reopen a review

1. Generate a fresh [linked plate](../examples/cam/linked-plate.bloodform). In **Stock and motion**, play, then use **Jump to event → After 1**. Select **+1** to see Tool 2 and **−1** to step back.
2. Jump to **After 2** and switch to **Final residuals**. Look for **Max overcut 0.0 mm**. The grid can miss details between samples.
3. Select **Setup sheet**, then **Export review with CAD inputs**. Use **Open review** on the exported JSON. Expect a read-only review.
4. For a near miss, reopen **Job setup** and import the [round locator job](../examples/cam/cylindrical-fixture.json). Generate and check locator 42’s gap of about 0.121 mm. [Stock model](stock-review.md) · [Replay checks](../tests/cam-review.spec.ts)

For a fixture check, import the [cylindrical locator](../examples/cam/cylindrical-fixture.json) as a mill job. The nearest clearance is about 0.12132 mm at locator 42. Change the shape to a box. Its corner contacts the cutter and generation stops. The [edited plate test](../tests/cam-acceptance.test.ts) compares three- and four-hole variants with independently calculated material volumes, STEP round trips and checkpoint replay.

## P4 — Verify the exact axis file

1. Generate the [reference plate](../examples/cam/reference-plate.bloodform). Expand **Reference machine → Export axis simulation**. Keep the original `.bfsim` file.
2. In a copy, change `(ABS MM MIN)` to `(INC MM MIN)`. **Verify saved file** must reject the copy. Verify the original against the unchanged setup. Expect two tool loads and **Physical use unqualified**.
3. Select **Save verification record**. Check the byte count against the original and confirm `qualified` is false.

**The controller gate stays closed.** BF-XYZ-1 is fictional. Its file is inert. A generic post cannot qualify it. Physical output requires a specific machine, controller build and enabled options, documented geometry, tooling, limits and control behavior, independent verification of the exact output, sign-off and rollback. No transfer or execution command is provided. [Qualification requirements](reference-machine.md) · [File checks](../tests/cam-pilot.spec.ts)

## P5 — Finish a mold and inspect shared stock

1. Open the [drafted mold](../examples/cam/mold.bloodform). Confirm **Tool → Cutter end → Ball**. Set **Ball scallop** to 0.045, generate and view **Final residuals**. Check `surface.cusp` is positive and at most 0.045. This nominal flat-surface bound does not establish accuracy on slopes. Try [transverse flowlines](../examples/cam/flowlines.json) on the same mold.
2. Expand **Setup and verification → Surface coverage**. Check the bounded peak excess and untreated area separately from the nominal cusp. For a clearer contrast, import the [stepped coupon](../examples/cam/crest.json). The nominal cusp is 0.1223 mm, yet the wall leaves about 3 mm of excess. Locate the strip ending at X = 6 mm in the setup sheet. [Section checks](../tests/cam-crest.test.ts)
3. Import the [notched pocket](../examples/cam/adaptive-profile.json) and generate. In **Setup and verification → Stock-aware milling**, compare **Planned** with **Fixed step**. Expect less distance **Over target**, more **Recut** area and a 180° peak for both. [Comparison details](adaptive-clearing.md)
4. Close setup. In **Simulation → Indexed cuts**, simulate the [two bores](../examples/cam/indexed.json). The second removes less because they intersect. Select [Angled slot example](../examples/cam/indexed-slot.json), simulate and inspect three sections and two feed rows under **Motion and material removal**. This uses a separate block with locked orientations. [Milling limits](surface-milling.md) · [Indexed checks](../tests/cam-index.spec.ts)

## P6 — Test turning and chuck grip

1. Generate the [stepped shaft](../examples/cam/turning-shaft.bloodform). Roughing leaves 0.8 mm of radial stock. Jump to Tool 2. Check **Setup and verification → Tool list** for a 0.4 mm nose radius.
2. In **Setup**, change **Bar advance** from 3 to 14. Generate. Only 6 mm of the required 10 mm remain gripped. Expect rejection. Restore 3 and regenerate.
3. Import the [rounded bore and groove job](../examples/cam/turning-inserts.json). Generate, then set **Bar advance** to zero. Generate again. Expect jaw interference. The model excludes clamping forces. [Turning conventions](turning.md) · [Grip checks](../tests/cam-turning.spec.ts)

## P7 — Inspect changing axes and spindle handoff

1. In **Rotary motion**, simulate the [guide](../examples/cam/guide.json) and inspect the maximum center error and two sections. Select [Pocket example](../examples/cam/tilt-pocket.json) and simulate. Expect six passes and a protected perimeter. The crest bound covers only the inset core. Changing the top-level `floor` to −0.5 must fail. [Independent section checks](../tests/cam-guide-pocket.test.ts)
2. In **Guided cuts**, simulate each example. The flank leaves 0.2 mm normal to the wall. **Backbore example** reports radial width by angle. In the [edge break](../examples/cam/strategy-edge.json), set `tilt` to zero for a 1 × 1 bevel. [Supported geometries](guided-strategies.md)
3. In **Channels**, run the four-event handoff. Import the [cross-drilling cycle](../examples/cam/channel-cell.json) and run again. Check for six events, two bodies and one hole. The schedule checks shared resources. It does not synchronize physical spindles. [Transfer checks](../tests/cam-channels.test.ts)
4. Choose **Turret example** or import the [concurrent cuts](../examples/cam/channel-turrets.json). Run and find **Closest approach**. The turret gap reaches 1 mm at 8.75 seconds. In the second turret, change `y` from 7 to 5.9. Regenerate to find interference between recorded positions. The study covers two active programs in a shared frame. [Scope and timing](channel-simulation.md#timed-clearance) · [Clearance checks](../tests/cam-occupancy.test.ts)

## P8 — Review specialty processes

Open each command in **Simulation**. Run the example and inspect these results.

| Command and request                          | Check                                                                                                                                                                                               |
| -------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [Nest sheets](../examples/cam/panels.json)   | Two panels, utilization and dashed remnants. Try the [beam job](../examples/cam/beam-panels.json) for pierces.                                                                                      |
| [Wire EDM](../examples/cam/taper-wire.json)  | Compare both guides across three passes. Each pass unthreads at its final cut to preserve the tab. The next starts separately.                                                                      |
| [Chain](../examples/cam/chain.json)          | The lines and arc close counterclockwise. Choose [Nested example](../examples/cam/chain-islands.json) and [save the result in Job setup](chain-preparation.md#preserve-an-island-and-clear-a-well). |
| [Mesh](../examples/cam/inspection-port.json) | The mesh keeps both port openings. The two reach estimates overlap. This checks access only.                                                                                                        |
| [Probe](../examples/cam/probe.json)          | Two readings show +0.03 deviation. No offset is applied.                                                                                                                                            |
| [Process](../examples/cam/process.json)      | Review **Tray**, **Mounts**, tools, warnings and unclassified samples. Select **Acknowledge simulation → Save report**. Confirm `approved` is true for that revision only.                          |

To reuse sheet settings, open **Nest sheets → Tool library** or import the [mixed catalog](../examples/cam/panel-library.json). Choose **Finish 3**, run and locate fixture 7. Switch to **Fine laser** and rerun. **Use fixed settings** preserves the 0.5 mm kerf for this layout. Run the fixed job and compare the moves. A single run uses one tool. [Library and fixture limits](sheets-and-wire.md#reuse-a-named-tool-library) · [Offline checks](../tests/cam-panel-library.spec.ts)

For a second **Process** run, open the edited P2 plate first. Simulate and acknowledge the example, then select **Use open part**. This clears acknowledgment. Recheck targets and simulate again. Acknowledgment grants no production authority. [Sheet and wire checks](../tests/cam-specialty.test.ts) · [Mesh checks](../tests/cam-inspection.test.ts) · [Probe and process checks](../tests/cam-inspect.spec.ts)
