# Turning a stepped shaft

Open [the shaft project](../examples/cam/turning-shaft.bloodform) or supply its [job](../examples/cam/turning-shaft.json) and project together.

```sh
pnpm --silent cam examples/cam/turning-shaft.json examples/cam/turning-shaft.bloodform > shaft-report.json
```

The example turns a solid bar of radius 16 mm and length 60 mm. The first tool leaves 0.8 mm on each outside radius. The second finishes with a 0.4 mm corner radius. Use the report's tooling events, section history and clearance diagnostics to inspect both passes. These are simulation results. The motion listing contains only comments.

## Coordinate and tool conventions

- `machine: "lathe"` fixes the spindle on X = Y = 0. X is radius, Y remains zero and Z decreases into the bar from the free end. Only the motion listing doubles X for display. Distances are millimetres, feed and plunge speeds are millimetres per minute.
- Each `turn-profile` uses the named `target` of the last solid feature or an explicit `profile` array. Each station specifies `x` as the finished radius and `length` as its own axial span. The first station starts at the remaining front face. The example uses (8, 10), (10, 8) and (12, 12).
- Profiles require one to 64 contiguous, increasing outside radii. The kernel replays the driving dimensions and sketches, checks for a single closed solid and reads the solved meridian from a coaxial cylinder stack or full axis-touching stepped revolution. The high end of its axis becomes the free end. Discovery reports the minimum bounding cylinder. Choose larger stock to allow cutting and gripping. Tapers, cavities, interrupted shoulders, offsets and ambiguous links require another operation or remain unavailable.
- `allowance` adds radial stock on every profile station. Schedule a separate finishing operation with zero allowance. `step_down` bounds the radial step on straight turns and profiles. An optional positive `section_limit` further bounds the annular cross section per pass in square millimetres. It does not estimate torque or force.
- `tool_id` selects a numbered tool. Tool zero uses the job's default tool. `flute` limits axial reach on turns, drills and bores, and radial reach in a groove. Boring requires a continuous pilot with a diameter at least as large as the specified tool diameter. A projecting shoulder that blocks axial entry stops planning.
- `nose_radius` defaults to zero. A positive value up to half the tool diameter applies to OD turning and single-blade-width grooves. OD position denotes the virtual sharp corner. A groove blade occupies one diameter toward negative Z. The cutter leaves one rounded shoulder on a turn or two on a groove. A half-width nose produces a full round groove. Facing, drilling and boring retain ideal square or flat geometry.

## Grip and clearance

A `chuck` defines negative `front` Z, axial `grip`, clamped `grip_radius`, outer `jaw_radius`, outer `body_radius` and `body_length`. The swept jaws extend rearward from the jaw front. The body starts behind the jaws. The declared grip radius sets the inner radius of both envelopes. A bar must contact the jaws along the full grip and fit behind them. A positive `advance` exposes additional material before cutting. With the bar frame fixed, the new jaw front is `front - advance`. Both grip positions are checked on entry and the active position is rechecked on completion. This setup change does not simulate the motion of a feed mechanism.

Supply `stickout`, `holder_diameter` and `holder_length` together. On an outside tool the holder starts one stickout radially above the tip and extends outward for its length. Its diameter spans Z, centred on the programmed corner or the middle of a groove blade. Drill and boring holders extend toward positive Z with a radial half-width of half the diameter.

Every supported move is axis-aligned. The kernel checks swept radial and axial envelopes against the declared jaws and chuck. It also checks the holder against the material present before each move. Conservative envelopes can reject a move that a more detailed assembly might clear. Contact stops the plan with a component pair and move index. Positive gaps below or equal to `near` produce a warning. Missing holder, jaw and travel data leave checks incomplete and produce warnings.

## Reading the result

A second calculation replays actual cutting moves, feed selections and blade widths. It compares every resulting annular section with the planned stock. Use `review: true` for `turning_changes` indexed by move. Reuse final `bands` in another setup and set `flip: true` to bring the opposite end to Z zero. Recheck grip against that orientation.

Sharp sections integrate exactly as annuli. A rounded shoulder uses at most 16 angular subdivisions, reduced where necessary to keep axial sections at least 0.001 mm thick. Each annulus conservatively retains the larger endpoint radius. `turning_bound` bounds the radial approximation error in millimetres. `removed` and `removed_min` use the retained annuli. `removed_max` adds a conservative volume bound based on the full bar radius and length. Carrying these sections to another job preserves the sampled stock.

The single-setup planner requires connected material and refuses unsupported separation. Thread synchronization, support loads, retention forces, tool-change trajectories, tailstock geometry, controller behavior and production output remain outside this simulation.
