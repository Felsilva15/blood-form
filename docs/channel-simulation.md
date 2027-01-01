# Two-channel stock and transfer simulation

[Open the example](../examples/cam/channel-cell.json) in the workcell or pass its original JSON to `engine.camChannels(raw)`. The [Blood kernel](../kernel/cam/channels/) executes the complete schedule before returning a result. A failure identifies the invalid event or resource conflict. No partial program, controller stream or synchronization commands are emitted.

The example advances a bar by 10 mm, turns its front 15 mm from radius 10 to radius 8, drills a transverse 4 mm hole, grips the front, cuts off a 20 mm part and delivers it to a receiver. The trace shows six events in 104 scheduled seconds. The main bar retains 99 mm after a 1 mm kerf. The separated part's cutoff face becomes its new free end, moving the hole from 9 mm to 11 mm in its local frame.

## Schedule format

All dimensions are millimetres, time is in seconds, angle is in degrees and volume is in cubic millimetres.

| Field              | Meaning                                                                                                                                                                                                                |
| ------------------ | ---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `radius`, `length` | Original solid bar. The main spindle owns body 1.                                                                                                                                                                      |
| `grip`, `exposed`  | Required axial engagement on each spindle and initial distance from the free face to the main grip.                                                                                                                    |
| `kerf`             | Width lost to the cutoff blade. Defaults to 1.                                                                                                                                                                         |
| `guide`            | Maximum unsupported projection. Omitting this check produces a warning.                                                                                                                                                |
| `bushing`          | Optional fixed cylindrical guide. Positive `front` is the initial distance from the free face. Its `length` must fit before the main grip. Bore `radius` must admit the stock and `outer` must exceed the bore radius. |
| `programs`         | Up to 16 named recipes, each with a positive numeric `id`, original `job` JSON string and optional CAD `features` array.                                                                                               |
| `turrets`          | Two shared-frame spindle registrations, required for concurrent cutting programs. See [timed clearance](#timed-clearance).                                                                                             |
| `events`           | 1–128 reservations, including up to 16 program runs. Each supplies a unique positive `id`, `channel`, `kind`, nonnegative `start` and positive `duration`.                                                             |

Channel 1 controls the main spindle. Channel 2 controls the pickup spindle. An event may name an event on the opposite channel in `wait`. That event must finish by the stated start. The kernel rejects unknown waits, cycles including channel order, overlapping use of a channel, shared turret station conflicts and conflicting access to the two spindles. Logical station and spindle reservations include their start and exclude their end. Independent events may run concurrently. Overlapping cutting programs also require timed clearance, even if they use different stations. Effects are recorded in completion order.

| Event     | Resources and effects                                                                                                                                                                                                    |
| --------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `advance` | Channel 1 slides the bar forward by `value`. Remaining length must permit full grip and the unsupported projection must remain within the guide limit.                                                                   |
| `turn`    | Either channel runs a referenced lathe `program` on its own spindle at a numbered `station` from 1 to 64.                                                                                                                |
| `cross`   | Either channel indexes the held body at angular `value` in [0, 360) and uses a live-tool `station` and referenced drill `program`.                                                                                       |
| `pickup`  | Channel 2 reserves both spindles. The clear, cylindrical front grip must be solid and uninterrupted. Both spindles then reference the same body.                                                                         |
| `cutoff`  | Channel 1 reserves both spindles and a `station`. `value` specifies the part length measured from the front. The entire kerf must lie between the pickup grip and nearest support. Separation requires confirmed pickup. |
| `release` | Channel 2 delivers its separated body to an ideal receiver and becomes available for another pickup.                                                                                                                     |
| `wait`    | An explicit timed reservation of one channel after its named predecessor finishes.                                                                                                                                       |

## Timed clearance

Open **Manufacturing → Simulation → Channels → Turret example** or import the [two-turn schedule](../examples/cam/channel-turrets.json). Choose **Run simulation** and inspect **Closest approach**. Events 5 and 6 occupy separate stations from 4 to 34 seconds. The narrowest gap is 1 mm at 8.75 seconds. **Download review** includes each timed tip trajectory in `runs` and one limiting component pair per overlap in `clearances`.

1. Change the second turret's `y` from 7 to 5.9 and run again. The envelopes intersect between recorded positions. A value of 6 produces tangency. Both block the entire review.
2. Leave `y` at 5.9. Set the start of event 6 to 20 and the start of event 7 to 50. The same paths now clear each other during the remaining overlap from 20 to 34 seconds.
3. Set event 6 to station 1. The logical station reservation still blocks the schedule.
4. Restore **Turret example**. Set the second turret’s `z` to 17, event 6’s start to 34 and event 7’s start to 64. The two program reservations meet at 34 seconds. Both tips reach X 14 and Z 13 at that instant. The 7 mm separation in Y gives a 1 mm gap between turrets. Setting Y to 6 causes tangency and blocks the report.

### Registration and timing

Each turret requires a unique `channel` of 1 or 2, spindle face coordinates `x`, `y`, `z` in a common right-handed frame, a bounding sphere `radius` in mm at the back of the holder, and a `rapid` speed in mm/min. Existing serial schedules may omit `turrets`. To review parallel cuts, provide both registrations and regenerate. Missing frames, conflicting station reservations and incomplete tool assemblies fail before a usable report is returned.

- The spindle axes are parallel to Z. Channel 1 starts at the initial bar face. Advances move that face along +Z and cutoff subtracts the part length and kerf. Channel 2 locates the free face of the separated part and faces the opposite direction. Its local Y and Z axes reverse. Transfer between these postures is idealized.
- Each registered program uses one outside turn, outside profile or through cross drill with zero local origin. Turning uses local XYZ. Cross drilling maps the mill coordinates to local (bar radius + Z, Y − bar radius, −X). Indexing rotates the work under the tool. The assembly extends toward +X on both channels.
- The kernel regenerates each tip path from its program. It times each linear segment at the recorded feed or declared rapid speed. A short reservation fails. Any remaining time holds the final pose. Registered geometric checks include both endpoints. If one channel finishes exactly when the other starts, the kernel compares both poses at that instant. Disjoint times and serial schedules without registrations receive no geometric comparison.
- Each program allows up to 2,048 path positions plus a final hold. Input frame and tip coordinates must stay within ±10,000 mm. Tool gauge, envelope cross-section radius and turret radius are limited to 500 mm. Speeds range from 0.001 to 12,000 mm/min. Motion segments shorter than one microsecond fail.

### Checking the closest pair

Gauge G is stickout plus holder length. The cutter and holder fit inside a sphere centered G/2 from the tip with radius √((G/2)² + r²), where r is the greatest of the cutter radius, holder radius and twice the nose radius. A second sphere at G encloses the turret. Its specified radius must cover the holder radius. This conservative model can reject geometrically clear paths.

The kernel splits the common time interval at either trajectory's move boundaries. For each of the four sphere pairs the relative center vector is D + uV for 0 ≤ u ≤ 1. The closest time fraction is −(D · V)/(V · V) clamped to that interval, or zero for stationary relative positions. Subtracting both radii gives the signed gap. A gap of 0.000001 mm or less fails, including tangency.

In the example the first bar face moves to Z = 10 + 20 − 20 − 1 = 9 mm. The second face is at Z = 10 mm. At 7 seconds the turret centers are at Z = 13 and 6 mm. They close at 4 mm/s, reaching equal Z at 7 + 7/4 = 8.75 seconds. The remaining Y separation is 7 mm. Subtract two 3 mm radii for the reported 1 mm gap. The [independent checks](../tests/cam-occupancy.test.ts) also cover holder contact, rapid travel, delayed motion and final holds.

**Scope.** This review compares the two moving assemblies during their program reservations only. It excludes parked axes, transitions between programs, tool changes, the other spindle's stock and chuck, fixed machine bodies, transfer travel and acceleration. It does not synchronize controllers. Every result retains `qualified: false` and the [equipment qualification gate](reference-machine.md) stays closed.

## Material and motion checks

The kernel validates each referenced job and regenerates the motion from its inputs, including CAD history where supplied. The event duration must cover at least the resulting feed and plunge time. The motion count and a revision digest of the effective job, CAD inputs and generated moves accompany the event. Scheduled time is supplied by the author. Acceleration, indexing speed, rapid time, tool changes and spindle synchronization are unqualified.

Turning programs use the current body length and original blank radius. The kernel injects the actual annular stock automatically. Independent bands, user reversal and facing are refused. The leading support plane excludes cutters and holder envelopes. A supplied chuck must match the active grip. See [turning](turning.md) for tool and insert assumptions.

A cross program uses one full-depth mill drill on a rectangular envelope. Its width is the current body length. Its length and depth equal the original diameter. X is distance from the free face and Y equals the bar radius. The verified plunge must cross a single solid cylindrical station. The kernel integrates the intersection of perpendicular cylinders using upper and lower endpoint sums over 1,024 intervals. It tracks the actual local turned radius, hole angle and axial position separately from the annuli. A hole crossing a shoulder, pilot, another hole, grip, support or kerf is rejected. Further turning of an interrupted body is unavailable.

The trace reports the current `main` and `sub` body IDs, with zero for an empty sub spindle. `body` identifies the affected stock. `remaining` and `exposed` describe the main bar. `support` is its current projection ahead of the bushing or main grip. `removed` and `removed_max` bound the event's material loss against the represented stock. Each separated body receives a new ID. The final `bodies` inventory stores its owner, annular sections and volume range after subtracting the separately listed `holes`. Rounded tools preserve the conservative section approximation described in the turning report.

The simulation assumes a centred bar, fixed bushing and ideal clamping, pickup, blade and receiver. The entire support plane is excluded even where an actual assembly might pass outside the bushing. It does not model jaw force, bar flex, bearing clearance, mechanical engagement during transfer, physical synchronization, spindle acceleration, control interlocks, machine-specific command streams or production authorization.
