# Turning a stepped shaft

Open [the shaft project](../examples/cam/turning-shaft.bloodform) or supply its [job](../examples/cam/turning-shaft.json) and project together.

```sh
pnpm --silent cam examples/cam/turning-shaft.json examples/cam/turning-shaft.bloodform > shaft-report.json
```

The example turns a solid bar of radius 16 mm and length 60 mm. The first tool leaves 0.8 mm on each outside radius. The second finishes with a 0.4 mm corner radius. Use the report's tooling events, section history and clearance diagnostics to inspect both passes. These are simulation results. The motion listing contains only comments.

## Try a rounded bore and groove

Import [the three-tool insert job](../examples/cam/turning-inserts.json) in **Manufacturing → Job setup** and choose **Generate job**. Expand **Setup and verification** to inspect the active grip and tooling.

1. The bar advances 16 mm before machining. The active jaw span runs from Z −40 to −48 mm. The bar end remains at Z −60 mm.
2. Two pecks drill a 6 mm pilot to Z −22 mm. Two boring passes open it to radius 5 mm with a 0.5 mm internal fillet. The straight bore ends at Z −11.5 mm.
3. A 2 mm blade with 0.4 mm corner radii plunges three times per depth to produce a 3.5 mm groove. Its 2.7 mm flat floor lies at radius 12 mm between Z −27.4 and −30.1 mm.
4. The report shows ten cuts checked for jaw engagement. Set **Bar advance** to zero and regenerate. The jaws then obstruct the grooving tool and the kernel rejects the plan.

## Coordinate and tool conventions

- `machine: "lathe"` fixes the spindle on X = Y = 0. X is radius, Y remains zero and Z decreases into the bar from the free end. Only the motion listing doubles X for display. Distances are millimetres, feed and plunge speeds are millimetres per minute.
- Each `turn-profile` uses the named `target` of the last solid feature or an explicit `profile` array. Each station specifies `x` as the finished radius and `length` as its own axial span. The first station starts at the remaining front face. The example uses (8, 10), (10, 8) and (12, 12).
- Profiles require one to 64 contiguous, increasing outside radii. The kernel replays the driving dimensions and sketches, checks for a single closed solid and reads the solved meridian from a coaxial cylinder stack or full axis-touching stepped revolution. The high end of its axis becomes the free end. Discovery reports the minimum bounding cylinder. Choose larger stock to allow cutting and gripping. Tapers, cavities, interrupted shoulders, offsets and ambiguous links require another operation or remain unavailable.
- `allowance` adds radial stock on every profile station. Schedule a separate finishing operation with zero allowance. `step_down` bounds the radial step on straight turns and profiles. An optional positive `section_limit` further bounds the annular cross section per pass in square millimetres. It does not estimate torque or force.
- `tool_id` selects a numbered tool. Tool zero uses the job's default tool. `flute` limits axial reach on turns, drills and bores, and radial reach in a groove. Boring requires a continuous pilot with a diameter at least as large as the specified tool diameter. A projecting shoulder that blocks axial entry stops planning.
- `nose_radius` defaults to zero. A positive value up to half the tool diameter applies to outside turning, boring and grooving. X and Z describe the virtual sharp corner. The rounded tip leaves extra material on the outside or a smaller opening at the end of a bore. On return, the boring edge retracts to half the tool diameter to center the bar in the pilot. Facing and drilling use square or flat geometry. Regenerate older boring jobs before review. Packets with the former X zero return fail motion comparison.
- A groove blade occupies one diameter toward negative Z. A wider groove requires at least 0.001 mm of flat cutting edge between the two corner radii. Adjacent plunges advance by at most that flat width. The final plunge meets the back wall. A fully round blade is limited to a single blade width.

## Grip and clearance

A `chuck` defines negative `front` Z, axial `grip`, clamped `grip_radius`, outer `jaw_radius`, outer `body_radius` and `body_length`. The swept jaws extend rearward from the jaw front. The body starts behind the jaws. The declared grip radius sets the inner radius of both envelopes. A bar must contact the jaws along the full grip and fit behind them. A positive `advance` exposes additional material before cutting. With the bar frame fixed, the new jaw front is `front - advance`. Before cutting, the kernel checks full geometric contact over the union of all jaw positions. Even a relief between two valid endpoint grips blocks the advance. Replay rechecks the active grip after every cutting pass. The optional `turning_grip` record reports the initial jaw front, active front and back, bar tail and number of verified cuts. This setup change does not simulate feeder motion, jaw actuation or holding force.

Supply `stickout`, `holder_diameter` and `holder_length` together. On an outside tool the holder starts one stickout radially above the tip and extends outward for its length. Its diameter spans Z, centred on the programmed corner or the middle of a groove blade. Drill and boring holders extend toward positive Z with a radial half-width of half the diameter.

Every supported move is axis-aligned. The kernel checks swept radial and axial envelopes against the declared jaws and chuck. It also checks the holder against the material present before each move. Conservative envelopes can reject a move that a more detailed assembly might clear. Contact stops the plan with a component pair and move index. Positive gaps below or equal to `near` produce a warning. Missing holder, jaw and travel data leave checks incomplete and produce warnings.

## Reading the result

A second calculation replays actual cutting moves, feed selections and blade widths. It compares every resulting annular section with the planned stock. Use `review: true` for `turning_changes` indexed by move. Reuse final `bands` in another setup and set `flip: true` to bring the opposite end to Z zero. Recheck grip against that orientation.

Sharp sections integrate exactly as annuli. A rounded shoulder uses at most 16 angular subdivisions, reduced where necessary to keep axial sections at least 0.001 mm thick. Each annulus conservatively retains the larger outside radius or the smaller inside radius. `turning_bound` bounds the radial approximation error in millimetres. `removed` and `removed_min` use those annuli. For `removed_max`, the kernel integrates an additional shell on each side affected by rounded tools. The material left after subtracting these shells must still form connected annuli with at least 0.001 mm of radial overlap. The global error bound can reject a thin wall that a finer model would accept. Carrying `bands` to another job preserves the sampled stock only. The original arcs and uncertainty do not carry over.

The single-setup planner requires connected material and refuses unsupported separation. Thread synchronization, support loads, retention forces, tool-change trajectories, tailstock geometry, controller behavior and production output remain outside this simulation.
