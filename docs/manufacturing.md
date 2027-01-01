# BloodForm CAM

Plan a machining job, inspect the motion and estimate the remaining material. The workbench and command line use the same [Blood kernel](../kernel/cam/) for toolpaths, stock calculations, checks and motion previews.

**Simulation only.** The preview contains inert comments. No hardware driver, spindle command or machine-ready post is provided. The checks apply to the ideal geometry and motion described below. They do not certify a physical setup.

[Job tree, setup inspector and replay](integrated-manufacturing.md) · [Nine walkthroughs with expected results](manufacturing-demos.md) · [Linked pockets and hole patterns](linked-machining.md) · [Material replay, review files and batch evaluation](stock-review.md)

## Choose a workflow

For the main CAD-to-CAM example open [the linked plate](../examples/cam/linked-plate.bloodform), select **Manufacturing → Job setup**, generate the operations and review the two stock checkpoints. Return to **Model** and change the tray depth. Regenerate the setup and compare the new floor. The [regression contracts](cam-contracts.md) list independent checks for the original examples.

| Workflow                                                                          | Where to begin                                                       | Scope                                                                           |
| --------------------------------------------------------------------------------- | -------------------------------------------------------------------- | ------------------------------------------------------------------------------- |
| [Chain preparation](chain-preparation.md)                                         | Simulation → Chain                                                   | Lines, arcs, cubic curves and nested islands to a saved planar job              |
| [Guided cuts](guided-strategies.md)                                               | Simulation → Guided cuts                                             | Inclined flank, conical edge breaks and backside access checks                  |
| [Plate milling](linked-machining.md)                                              | Job setup → Part features                                            | Named pockets, islands and hole patterns from supported histories               |
| [Surface work](surface-milling.md)                                                | Job setup or [drafted mold](../examples/cam/mold.bloodform)          | Ball and flat contact, sampled engagement, rest, flowlines and hybrid finishing |
| [Indexed bores and slots](surface-milling.md#check-indexed-bores-in-shared-stock) | Simulation → Indexed cuts                                            | Shared 3D stock, locked feed segments and three stock sections                  |
| [Turning](turning.md)                                                             | [Stepped shaft](../examples/cam/turning-shaft.bloodform) → Job setup | Radial profile, insert, jaw, holder and stock checks                            |
| [Axis file](reference-machine.md)                                                 | Job setup → Reference machine                                        | Inert replay for a fictional XYZ model                                          |
| [Rotary motion](rotary-motion.md)                                                 | Simulation → Rotary motion                                           | Wrapped coordinates, guided ball contact and shallow rectangular pockets        |
| [Bar transfer](channel-simulation.md)                                             | Simulation → Channels                                                | Timed turret clearance, cross drilling and separated bodies                     |
| [Sheet layout and wire](sheets-and-wire.md)                                       | Simulation → Nest sheets or Wire EDM                                 | Named tools, sheet clamps, retained cuts, paired wire guides and skims          |
| [Tool catalog](process-review.md)                                                 | Simulation → Process                                                 | Reapply named operations and acknowledge one revision                           |
| [Measurement](measurement-review.md)                                              | Simulation → Probe                                                   | Protected top-face contact and setter trials                                    |
| [Mesh preparation](mesh-inspection.md)                                            | Simulation → Mesh                                                    | Audited repair and straight-axis port access                                    |

Simulation studies open an editable example. Save a request as JSON to reuse it, and save the resulting report separately. Each study uses its own inputs. **Process → Use open part** copies a snapshot of the current CAD history and clears any earlier acknowledgment. The following job format applies to **Job setup** and the command line. Each separate study has its own schema, coordinate conventions and checks.

## Save a manufacturing setup

In **Manufacturing** select **Job setup**. Start with a sample or use **Import job**
to open a JSON file such as [plate.json](../examples/cam/plate.json). Imported legacy
jobs receive version 1 and stable operation IDs in the Blood kernel.

1. Expand **Setup** to edit the blank, grid pitch, stock origin, workholding and limits.
   Origin translates stock coordinates into machine coordinates for travel checks only.
   Keep cuts and fixtures in stock coordinates. Axes stay aligned.
2. Add, select, duplicate, move or suppress operations. Expand **Tool** to change feeds
   and cutter dimensions. Use **Copy tool** for an independent numbered tool.
   Editing a shared definition updates every reference. The default tool has ID zero.
3. **Generate job** validates and previews all enabled operations. **Export job** writes
   an editable definition. **Save setup** validates the plan and stores inputs in this
   part as an undoable document change. **+ Setup** keeps the current setup and adds another.
4. Reopen **Job setup** after editing or reloading a part. Generate again to evaluate
   the current inputs or choose **Replay saved path** to check a cached path. The project stores compact history summaries.

The project stores a versioned manufacturing record with the job JSON text, part attachment flag, setup ID and last successful revision. Save the project to keep the setup with it. Use
`pnpm --silent cam --project part.bloodform` to evaluate this same setup offline.
The 1 MB project limit includes the definition. The setup can reference up to 64
numbered tools. A mill holder requires stickout at least equal to the flute length,
a positive diameter and length. A tool event records the preceding clearance index,
operation ID and tool ID. The model does not simulate the physical tool change.
Use the same kerf for the entire sheet. See [regression contracts](cam-contracts.md).

### Read the setup revision

**Save setup** assigns the embedded setup an ID that stays with its project.
**Last valid** shows the first eight hexadecimal digits of the setup and part
fingerprints after successful generation. Hover over these values for their
full keys. The setup key covers the normalized job, including the ordered
operations, tools, fixtures, origin and sampling settings. The part key covers
the kernel's feature history, even when the job uses manually entered coordinates.
Changing folders, the project title or camera position leaves both keys intact.

Changing a relevant input clears the preview. The status identifies changed
setup inputs, part history, attachment or simulation version. A failed attempt
leaves the last valid keys intact. Restoring inputs can make the keys match
again, but motion and reports still require regeneration. A successful
**Generate job** updates the current session. Choose **Save setup**, then save
the project to retain the keys. Older projects without the keys open with
**No previous check**. These keys detect input changes only. They do not
authenticate the project or qualify a toolpath for physical use.

## Create a toolpath in the workbench

1. Finish any active feature edit. Open the **Design** picker at the top left and choose **Manufacturing**. Model and Manufacturing share the active part and camera.
2. Choose a tab and select an operation directly, or select **Create toolpath** to browse operations for that tab.
   - **Milling** opens by default. Use **Part relief** on the active solid. The workbench suggests stock dimensions from its bounding box and adds material above the part. **Face**, **Pocket** and **Drill** work on rectangular stock.
   - **Turning** offers **Turn**, **Face**, **Groove** and **Center drill** on round stock. X measures radius and Z starts at the front of the bar.
   - **Sheet Cutting** offers **Sheet cut** for an opening, **Profile** for an outside contour and **Trace** for an open laser path.
3. Check the stock, tool and cut settings in millimetres. Select **Generate toolpath**. Editing an input clears the preview until you generate again.
4. Use **Play** or drag the slider to inspect individual moves and coordinates. Dashed lines show rapid travel. Playback advances by move index. Feed time excludes rapid travel. For part relief, **Excess stock** and **Max excess** estimate how much material remains above the target and its largest sampled height.
5. Choose **Job JSON** to save the operation settings or **Download report** for the complete motion list, stock result and comment-only preview. A relief job also needs the original part when run from the command line.

The **Simulation** tab lets you reopen, play or download the last successful toolpath for the current document revision. Its settings stay in memory for this session and are separate from the saved CAD history. The quick dialog plans one operation at a time. Use **Job setup** for a saved sequence, fixtures and travel limits.

## Run a job

Run `pnpm kernel` from the repository root to build and check the WebAssembly module. After that, run any of these examples.

```sh
pnpm --silent cam examples/cam/plate.json > plate-report.json
pnpm --silent cam examples/cam/shaft.json > shaft-report.json
pnpm --silent cam examples/cam/sheet.json > sheet-report.json
pnpm --silent cam examples/cam/relief.json > relief-report.json
```

Open the report as JSON or inspect the preview with Node.

```sh
node -p 'require("./shaft-report.json").preview'
```

The CLI exits unsuccessfully and writes a diagnostic to stderr if any operation fails. An invalid job produces no partial program. The browser host exposes [planCam and camTarget](../src/engine.ts) on the engine returned by `startEngine`.

## How a job runs

The [API](../kernel/cam/api.blood) accepts a job and optional part history. The [job runner](../kernel/cam/job.blood) validates the setup and dispatches operations. All planners use the same [motion records](../kernel/cam/motion.blood).

| Code                                          | Responsibility                                                                                                             |
| --------------------------------------------- | -------------------------------------------------------------------------------------------------------------------------- |
| [Milling](../kernel/cam/milling/)             | Plan depth passes, pockets, holes and relief cuts. [Part replay](../kernel/cam/model.blood) can supply the relief heights. |
| [Turning](../kernel/cam/turning/)             | Plan radial and axial passes against the stock left by earlier operations.                                                 |
| [Sheet cutting](../kernel/cam/sheet_cutting/) | Plan through-cuts and check kerf clearance. Milling and sheet cutting share [planar paths](../kernel/cam/planar/).         |
| [Simulation](../kernel/cam/simulation/)       | Track milled and cut stock on a height grid and turned stock as annular bands. Check travel and milling fixture clearance. |
| [Post-processing](../kernel/cam/post/)        | Write the comment-only preview and read it back to check the motion.                                                       |

## Specify the setup

Use millimetres, minutes and mm/min. Stock runs from Z zero down to `-stock.depth`. Each job has a default tool and may include numbered tool snapshots. The `operations` array sets machining order. Every operation ends at clearance. The feed-time estimate excludes rapid time, acceleration, tool changes and dwell.

| Field               | Meaning                                                                                                                                                       |
| ------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `machine`           | `mill`, `lathe`, `laser` or `plasma`                                                                                                                          |
| `stock`             | `width`, `length` and `depth` for a block or sheet. Use `radius` and `depth` for a bar.                                                                       |
| `tool`              | `diameter`, `feed` and `plunge`. Supply `flute` for a mill or lathe.                                                                                          |
| `version`, `origin` | Version 1 jobs use positive unique operation IDs. Origin contains machine X, Y and Z for stock zero.                                                          |
| `tools`             | Optional array of numbered tool snapshots. Set `tool_id` per operation and `suppressed` to omit a cut.                                                        |
| `clearance`         | Positive distance above Z zero. Also sets the lathe's radial clearance.                                                                                       |
| `travel`            | Optional box bounding the programmed reference point, including the initial position. Specify minimum `x`, `y`, `z` and positive `width`, `length`, `height`. |
| `fixtures`          | Up to 64 [boxes or vertical cylinders](stock-review.md#milling-workholding) for milling only. Contact with any fixture rejects the plan.                      |
| `resolution`        | Target spacing for the block or sheet simulation. Omit it for approximately 64 cells on the longer side. Smaller positive values give finer sampling.         |

Jobs accept 1–128 operations and up to 50,000 position records. Inputs are limited to 1 MiB and reports to 16 MiB. Stock dimensions, tool sizes, feeds, clearance and positive pass sizes range from 0.001 to 100,000 in their respective units. The kernel rejects unknown keys and unsupported operations. The JSON API also rejects duplicate keys in raw job text.

## Milling

The origin is the lower-left corner of the top face. X increases along width, Y along length. The starting point is (0, 0, clearance). The default tool is a vertical flat-ended, center-cutting cylinder. See [surface milling](surface-milling.md) for ball cutters and varying Z. Use positive `depth` from the original top and a positive maximum `step_down`. In a point list each point has `x` and `y`. Do not repeat a polygon's first point at the end.

| Operation       | Additional inputs and behavior                                                                                                                                              |
| --------------- | --------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `face`          | `step_over`. Raster the whole top face with one cutter radius of center overtravel at each X end.                                                                           |
| `pocket`        | `step_over` and either lower-left `x`, `y`, `width`, `length` or strictly convex polygon `points`. Finish the inset boundary. A circular cutter leaves rounded corners.     |
| `profile`       | One simple outline of 3–256 points. Convex profiles use exterior miters. Concave profiles need a continuous, nonintersecting offset. The full cutter must fit inside stock. |
| `slot`, `trace` | Two centerline points for a slot or two or more for a trace. No lateral compensation.                                                                                       |
| `drill`         | One center `x`, `y` or up to 1,024 distinct centers in `points`. Each peck retracts fully. The ideal hole is flat-bottomed.                                                 |
| `bore`          | Center `x`, `y`, finished diameter `width` and `step_over` up to a tool radius. Concentric inscribed polygons leave at most 0.01 mm of radial chord error.                  |

For [nested pockets and wall finishing](linked-machining.md#finish-a-nested-pocket), use `region` and `finish` with the same loops. The wall finish can use a checked entry and exit lead. For a stock-aware pass, compare `rest` and `adaptive` with [the fixed-step control](adaptive-clearing.md). The requested engagement is a target. Check measured peaks, re-entry and recutting.

The [surface milling guide](surface-milling.md) covers ramp and helical entry, projected parallel and constant-height passes, flat cleanup, radial and guided patterns, paired guide curves, pencil and hybrid finishing. Its separate indexed study checks locked poses and shared stock. The main job's grid is a vertical height field.

### Relief from a part

Use a single `relief` operation with `step_down`, `step_over`, `columns` and `rows`. For a saved BloodForm part, adapt the stock and tool in [model.json](../examples/cam/model.json), then run the job with the part as a second argument.

```sh
pnpm --silent cam examples/cam/model.json examples/cam/raised-land.bloodform > model-report.json
```

The kernel replays the part history, checks closed boundaries, centers its bounding box in XY and aligns its bottom with the stock bottom. Each target cell protects the highest point of every intersecting face, including contact along a cell boundary. This conservatively preserves thin features. Supported inputs include planar extrusions, polygonal sections, simple round cuts and faceted edge fillets and chamfers on prisms. Whole-block rounds, circular rim finishes, curved additive solids and assemblies are unavailable.

For an explicit target, supply `heights` as in [relief.json](../examples/cam/relief.json). Use one absolute Z per tile in row-major order, X fastest, with 1–64 rows and columns. The cutter runs horizontal passes at descending levels around the protected tiles. A narrow channel can retain stock. Inspect `rest_mm3` for estimated excess volume and `max_rest` for the largest excess height at a simulation sample. Both are estimates. Choose a simulation grid at least as fine as the target in both directions.

## Turning

X is a nonnegative **radius**. Y is zero. The start is (stock radius + clearance, 0, clearance). Each rapid runs on a line outside the original cylinder. The listing alone converts X to diameter. Use positive axial lengths toward negative Z and a maximum `step_down`.

| Operation      | How to specify the cut                                                                                                              |
| -------------- | ----------------------------------------------------------------------------------------------------------------------------------- |
| `face`         | Remove `length` from the current front. Each pass feeds to X zero.                                                                  |
| `turn`         | Set `x` to the final outside radius and `z` to the front station.                                                                   |
| `turn-profile` | Link a stepped turned solid by name or enter front-to-back radius and length pairs. See [shaft setup and verification](turning.md). |
| `groove`       | Set the floor radius `x` and front wall `z`. The blade spans one tool diameter toward negative Z.                                   |
| `drill`        | Set `z` to the exposed front and use the tool diameter for the hole.                                                                |
| `bore`         | Set the final inside radius `x` and start `z`. Requires an open pilot hole through the entire cut.                                  |

For nose-radius compensation, jaw checks, pilot reach and overlapping groove passes, try the [rounded bore and groove example](turning.md#try-a-rounded-bore-and-groove). Recreate older boring review packets that returned to X zero.

By default, the model uses square shoulders, point tools for turning, facing and boring, a flat drill and an ideal groove blade. The remaining `bands` contain front `z`, axial `length`, `inner` and `outer` radii. Pass them to the next lathe job to continue from that stock. Use `flip: true` with the bands to bring their back end to Z zero. Adjacent annuli must overlap, and gaps or disconnected sections are refused. Volume changes apply only to the current job. The optional insert, holder and chuck dimensions enable [additional checks](turning.md). Threads and parting are unavailable in this single setup.

## Sheet cutting

[The sheet job](../examples/cam/sheet.json) uses `diameter` as the kerf width. List inner `cutout` contours before the surrounding `profile`. Both require strictly convex polygons. An open `trace` follows its centerline. The planner rejects overlapping kerfs and work inside a previously released outline. There is a limit of 2,048 position records. Both laser and plasma use an ideal through-cut, with `plunge` representing the simulated pierce rate. Z describes the swept material. Physical focus, standoff, power, heat and movement of loose pieces are outside the model.

## Reading the results

- `path.moves` starts with the assumed position. Each later record has a zero-based operation index, motion kind, absolute endpoint and feed. `rapid_mm`, `cut_mm` and `feed_minutes` summarize travel, including plunges in feed travel.
- `removed` and `remaining` are cubic millimetres. Turning integrates annular sections analytically. Milling and sheet cutting sample the deepest sweep at each grid cell's center. The grid records absolute Z. Shrinking and expanding the sweep by half a cell diagonal gives lower and upper removal estimates in `removed_min` and `removed_max`. Overlapping sweeps count once. The grid is limited to 512 cells per axis and 65,536 cells overall.
- Milling fixture checks use continuous segment sweeps with a vertical cylinder extending upward indefinitely at cutter diameter. They are independent of the stock grid. If an assembly is supplied, finite shank and holder sections are checked as described in [stock review](stock-review.md). Table, spindle, controller-specific rapid interpolation and workholding retention are outside these checks.
- `preview` renders metric motion blocks as comments. The kernel parses the blocks back and checks axes and feeds against the planned motion. The separate rotary and channel studies use their own records. Controller-specific output and physical machine control remain unavailable.

## Set cutting data for one operation

Enter an optional stock material or grade under **Setup**. Under **Tool → This operation only** set a feed, plunge rate or both in mm/min. A zero field inherits that rate from the shared tool. To restrict these rates to a grade, enter the same name in **Required material**. Changing the stock material then blocks generation until the overrides are reviewed. Clear the name and both rates to remove the override.

For example, a job can specify `"material": "6061-T6"` and a drilling operation can carry `"cutting": {"material":"6061-T6","plunge":45}`. The material is a user-supplied stock label independent of the CAD display material. Matching uses the exact name, including case. The kernel does not recommend rates or infer cutting parameters from a material name.
