# Review a saved machining process

The [process example](../examples/cam/process.json) pairs a saved tool catalog and two named operations with the [linked plate](../examples/cam/linked-plate.bloodform). It is a review of a mill simulation. Approval records the reviewed revision. It does not identify a signer, authorize production or send a file to a machine.

## Inspect a preview

In Manufacturing → Simulation → Process, simulate the example and inspect its operations and warnings. **Save report** includes the underlying stock and path. **Acknowledge simulation** performs the second evaluation and stores the matching revision in the request. Use **Save inputs** to keep that request. Remove its approval field to start another review after editing.

1. Load the example without an `approval` value. The result should say `approved: false`.
2. Check the resolved operations. **Rough tray** uses **End mill 4** (tool 1) on **Tray**. **Drill mounting holes** uses **Drill 4** (tool 2) on **Mounts**. The drill appears first in the catalog. Operation order controls machining.
3. Inspect the path, two checkpoints, fixture and tool clearance, travel warnings, removal bounds and residuals. The tray floor should reach Z = −5 mm. The four holes should reach Z = −10 mm, with X columns at 6 and 54 mm and Y rows at 6 and 34 mm.
4. To record a review, submit the exact preview inputs with `approval` set to the returned `revision`. The kernel runs the simulation again and accepts only a matching revision. An approved result still carries the same simulation limits.
5. Change the tray depth to 3 mm and the hole pattern's `dx` to 44 mm. A previous approval must fail. Clear `approval` and preview again. Verify the new floor at Z = −3 mm and hole columns at X = 8 and 52 mm. Changing a tool's feed also invalidates the previous approval.

## Reuse the recipe on the open part

Open a single CAD part, then choose **Simulation → Process**. Open the recipe JSON or use the example. Select **Use open part** to copy the current feature history into the request. This replaces the previous history, removes any acknowledgment and clears its results. Tool names, operations, stock, workholding and offsets stay in the recipe. Check their suitability for the new part and select **Simulate**. The kernel resolves every enabled target again. Missing names, ambiguous targets and a mismatched blank stop the simulation.

For a repeatable trial, change the linked plate's pocket depth to 3 mm and the hole spacing to 44 mm before copying. Check the floor and hole positions described above. The [browser test](../tests/cam-inspect.spec.ts) repeats that workflow offline. This is a snapshot. Later edits in the CAD document require copying the history again. Assemblies and empty documents cannot replace a recipe history.

## Input contract

Use the optional top-level `material` to identify a stock grade. An operation's optional `cutting` record uses the same [per-operation settings](manufacturing.md#set-cutting-data-for-one-operation) as an ordinary setup. An exact grade mismatch rejects the recipe. Copying CAD history preserves the recipe's specified stock grade. Verify the material independently before reviewing the simulation.

| Field                                        | Meaning                                                                                                                                                                                                                  |
| -------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `units`                                      | Required literal `mm`. Dimensions are millimetres, feed and plunge are mm/min, angles are degrees. No implicit conversion. Feature records marked `inch: true` are rejected.                                             |
| `features`                                   | One to 128 CAD history records for a single supported plate. Replace the history with a changed design to reuse a process. Select active cuts by exact, unique name. An optional display folder never resolves a target. |
| `stock`, `clearance`                         | Rectangular blank and retract height. The blank must match the evaluated part base.                                                                                                                                      |
| `resolution`, `fixtures`, `origin`, `travel` | Optional stock pitch, identified milling boxes or cylinders, machine origin for translated travel and reference-point travel bounds.                                                                                                             |
| `tools`                                      | One to 64 records with a unique `name` and a `tool` object. Supply a unique positive `id`, diameter, flute length, feed and plunge. Include holder dimensions for assembly checks.                                       |
| `operations`                                 | One to 128 records with a unique `name`, `tool` name and `operation`. Supply a positive unique operation ID, `target`, `kind` and step sizes. Named resolution assigns the tool ID.                                      |
| `approval`                                   | Optional previous revision string. Omit or clear it for a new preview.                                                                                                                                                   |

Supported cuts are `pocket`, `finish`, `rest`, `adaptive`, `drill` and `bore`, subject to the [named-target restrictions](linked-machining.md). The current CAD history supplies positions and depth. Explicit competing geometry, suppressed operations, unavailable references, duplicate names and unknown fields fail. The kernel never guesses a replacement tool by diameter.

The return value contains a resolved operation list, a serialized linked mill `job`, a complete simulation `report`, `revision` and `approved`. The job retains CAD names, so regenerate it with the same feature history. The revision covers the validated model inputs, all catalog entries, operation definitions, setup and generated report. Formatting changes and display folders are outside that revision. Reordering the catalog can change the revision even when the selected tools are identical.
