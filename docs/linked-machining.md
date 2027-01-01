# Machine a pocket and a hole pattern from the same part

Use the [linked plate](../examples/cam/linked-plate.bloodform) to review a two-tool setup with a named pocket, four holes and a clamp. The setup is saved in the part. The [standalone job](../examples/cam/linked-plate.json) contains the same settings for headless use.

**Simulation only.** The path and volume estimates describe a fixed-axis cutter. A successful review does not authorize machine movement.

## Rebuild after a design change

1. Open the linked plate and choose **Manufacturing**. Open **Job setup**.
2. Inspect the operation order. Tool 1 clears **Tray** at 2 mm maximum stepdown. Tool 2 pecks **Mounts** at 4 mm maximum stepdown. Both are 4 mm ideal flat-end cutters. The tools have different feeds.
3. Generate the toolpath. Verify a 5 mm deep pocket and four holes through the 10 mm blank. The clamp starts at X = 59 mm. Moving it to X = 30 should reject the job.
4. Edit the **Tray** depth to 3 mm in the part and change the **Mounts** X pitch from 48 to 44 mm. Reopen the setup and generate again. The pocket floor moves to Z = −3 mm and the hole columns move from X = 6 and 54 mm to X = 8 and 52 mm. Save, reopen and generate to inspect the same operations.
5. Suppress or rename **Mounts**. Its active drilling operation must fail until you restore the cut, select a valid replacement or suppress the operation. Assigning the same name to a second feature also blocks the link.

Use **Local recipes** to store a copy of the setup in this browser. Load it
on another part and review every target. Stored names refer to unique compatible
features on the current part. Renaming a feature requires reselection. Replacing a
feature with a different one of the same name and type can bind the replacement,
so keep the names dedicated to a single machining role. Recipes are independent
snapshots. Export JSON for transport between devices.

After building the kernel, compare the saved and standalone inputs from the repository root.

```sh
pnpm --silent cam --project examples/cam/linked-plate.bloodform > saved.json
pnpm --silent cam examples/cam/linked-plate.json examples/cam/linked-plate.bloodform > separate.json
cmp saved.json separate.json
```

The standalone job needs its original part. The full job contains an array of operations. A linked operation stores its selection in `target` and omits explicit locations, depth, dimensions, point lists and islands.

```json
{
  "id": 2,
  "kind": "drill",
  "target": "Mounts",
  "tool_id": 2,
  "step_down": 4
}
```

## How links work

The [Blood target resolver](../kernel/cam/targets.blood) reevaluates dimensions, sketch profiles, feature history and the solid boundary. It requires a single closed plate with an axis-aligned rectangular base. The blank dimensions must match the stock. All coordinates are measured from the lower-left corner of the stock top. A translation of the complete part leaves this coordinate system unchanged. Rotations of the complete blank, assembly work, added bosses, draft, free-form surfaces, dress operations and tilted setups are unavailable here.

An exact, unique **feature name** identifies the cut. Its role must still match. History reordering preserves the link when the CAD dependencies remain valid. Names are user-managed keys. Replacing a deleted feature with another compatible feature of the same name can reuse that link. Review the geometry after replacement or reimport. Do not use a name from a previous file as proof of persistent identity.

The `cad_cam_targets` export accepts a JSON object containing `features` and returns `stock` and `targets`. Each candidate reports the name, kind, count, diameter, depth, through flag, seat and a reason when unavailable. Invalid part histories can fail the entire query. Candidate discovery describes geometry. Actual cutter fit, clearances, operation order and travel still require planning.

- **Drill** follows an exposed top-side circular cut, including rectangular or polar hole patterns. The cutter diameter must match the hole. A blind face drill uses its actual mouth and depth. A through hole reaches the stock bottom.
- **Bore** can use one circular target with a smaller tool and a specified lateral step. The resulting path follows concentric polygonal rings.
- **Counterbores and countersinks** from the face drilling command are identified separately. A single flat-ended drilling operation cannot reproduce a stepped seat. The candidate explains that a separate process is required.
- **Pocket** follows an exposed top-side rectangular or supported planar extrusion. Linked rectangular corners retain the cutter radius. Other supported outlines use the kernel's evaluated section. A sampled outline can leave material between the chords and the design curve.
- **Finish** follows the walls of a rectangular, convex, concave or nested pocket at the specified depth spacing. Set a positive `allowance` in mm on the rough pocket to leave wall stock. Use the same target on a separate `finish` operation with zero allowance to cut the nominal wall. Give the finishing operation a separate tool snapshot for a different feed or flute reach. Omit `step_over` on the finish operation. The allowance affects radial offset only.
- **Manual operations** can coexist with linked operations. They retain their explicit coordinates when the part changes. A relief target continues to require its own setup.

## Concave regions and islands

A linked pocket can use a single grouped sketch with straight edges, one outer boundary and nested inner loops. Each crossing alternates between a recess and a protected island. The order and winding of the inner loops do not change which material is protected. Concave pockets and grouped sketches use separate horizontal cuts with vertical retracts between disconnected passes. Use `kind: "region"` for explicit input. Supply `points` for the outside boundary and optional `islands` as an array of inner point lists. Each loop closes implicitly, so omit its repeated last point.

```json
{
  "kind": "region",
  "depth": 3,
  "step_down": 2,
  "step_over": 1,
  "points": [
    { "x": 2, "y": 2 },
    { "x": 38, "y": 2 },
    { "x": 38, "y": 20 },
    { "x": 25, "y": 20 },
    { "x": 25, "y": 30 },
    { "x": 2, "y": 30 }
  ],
  "islands": [
    [
      { "x": 10, "y": 10 },
      { "x": 16, "y": 10 },
      { "x": 16, "y": 16 },
      { "x": 10, "y": 16 }
    ]
  ]
}
```

Use a 40 × 32 mm or larger blank and a 4 mm cutter for this example. The [region planner](../kernel/cam/milling/regions.blood) excludes each boundary expanded by the cutter radius and tests the remaining intervals for inclusion. It accepts up to 15 islands and 256 total vertices. Edges from different loops and nonadjacent edges of a concave loop must be farther apart than the cutter diameter plus twice the radial allowance. This can reject short concave segments. Strictly convex loops may contain short chords, as in the [circular island example](chain-preparation.md#preserve-an-island-and-clear-a-well). A convex recess still needs a nonvanishing inset. Each nested recess receives a separate set of rows. If one recess has no accessible row the entire operation fails. Touching loops and automatic recutting of leftover material remain unavailable. Inspect residual stock, especially at inside corners and sloping or oblique boundaries.

## Finish a nested pocket

Open the [nested plate](../examples/cam/nested-plate.bloodform). The 60 × 60 mm plate contains a 56 mm pocket, a 32 mm square island and a 10 mm well centered inside the island. Tool 1 leaves 0.5 mm on every wall. Tool 2 finishes the three loops with a 1 mm lead. Check the stock across the center at X = 8, 18 and 30 mm. The two recesses reach Z = −3 mm and the island stays at Z = 0.

- For a linked finish, choose **Finish pocket** and select the same named cut. For manual boundaries, choose **Finish region walls**, enter the outer points and separate each inner loop with a blank line.
- Use **Entry and exit lead** for a perpendicular approach and departure at cutting depth. Enter zero in the editor to plunge on the compensated path. In JSON omit `lead` or give a positive length in millimetres. The planner chooses the longest compensated segment with an accessible midpoint, retraces the lead on exit and returns to clearance between loops and levels. It rejects a lead that intersects any protected boundary.
- At a projecting corner, short tangent segments approximate a circular offset with at most 0.002 mm radial excess plus a 0.0000001 mm clearance margin. Inside corners retain the tool radius. A collapsed offset, a crossing, inadequate clearance or more than 2,048 compensated points on one loop stops generation. The simulation assumes a flat center-cutting tool. Check stock after roughing before selecting the finishing tool.

## Imported geometry

Use **File → Import model** or drop a STEP or DXF file onto the workbench. The tab keeps the bytes passed to the Blood reader. **File → Save original STEP** or **Save original DXF** downloads that snapshot unchanged, even after feature edits. Save the original beside the project before closing or reloading. Source snapshots stay out of project files, components and local recovery.

**Reimport original STEP** or **Reimport original DXF** reads the same bytes again in a separate tab with no manufacturing setup. To evaluate a new revision on disk use **Import model** again. Compare the recovered features and units, select the targets and regenerate. Reimport never transfers approval or silently retargets a setup. A recovered feature name does not establish that a supplier preserved the same manufacturing intent.

The [compiled-module tests](../tests/cam-targets.test.ts) rebuild an axis-aligned STEP plate with through and blind holes. They verify the recovered solid and drive a separate operation from each named cut. A DXF test reopens one closed outline, places it on the stock top and references its cut extrusion. Recheck units and orientation after import. A transformed or ambiguous input can require a new setup or explicit reselection.

See [manufacturing](manufacturing.md), [STEP exchange](step-import.md) and [DXF import](dxf-import.md) for the supported inputs.
