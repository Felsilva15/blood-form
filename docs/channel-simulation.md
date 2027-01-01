# Two-channel stock and transfer simulation

[Open the example](../examples/cam/channel-cell.json) in the workcell or pass its original JSON to `engine.camChannels(raw)`. The [Blood kernel](../kernel/cam/channels/) executes the complete schedule before returning a result. A failure identifies the invalid event or resource conflict. No partial program, controller stream or synchronization commands are emitted.

The example advances a bar by 10 mm, turns its front 15 mm from radius 10 to radius 8, drills a transverse 4 mm hole, grips the front, cuts off a 20 mm part and delivers it to a receiver. The trace shows six events in 104 scheduled seconds. The main bar retains 99 mm after a 1 mm kerf. The separated part's cutoff face becomes its new free end, moving the hole from 9 mm to 11 mm in its local frame.

## Schedule format

All dimensions are millimetres, time is in seconds, angle is in degrees and volume is in cubic millimetres.

| Field | Meaning |
| --- | --- |
| `radius`, `length` | Original solid bar. The main spindle owns body 1. |
| `grip`, `exposed` | Required axial engagement on each spindle and initial distance from the free face to the main grip. |
| `kerf` | Width lost to the cutoff blade. Defaults to 1. |
| `guide` | Maximum unsupported projection. Omitting this check produces a warning. |
| `bushing` | Optional fixed cylindrical guide. Positive `front` is the initial distance from the free face. Its `length` must fit before the main grip. Bore `radius` must admit the stock and `outer` must exceed the bore radius. |
| `programs` | Up to 16 named recipes, each with a positive numeric `id`, original `job` JSON string and optional CAD `features` array. |
| `events` | 1–128 reservations, including up to 16 program runs. Each supplies a unique positive `id`, `channel`, `kind`, nonnegative `start` and positive `duration`. |

Channel 1 controls the main spindle. Channel 2 controls the pickup spindle. An event may name an event on the opposite channel in `wait`. That event must finish by the stated start. The kernel rejects unknown waits, cycles including channel order, overlapping use of a channel, shared turret station conflicts and conflicting access to the two spindles. Intervals include their start and exclude their end. Independent events may run concurrently. Effects are recorded in completion order.

| Event | Resources and effects |
| --- | --- |
| `advance` | Channel 1 slides the bar forward by `value`. Remaining length must permit full grip and the unsupported projection must remain within the guide limit. |
| `turn` | Either channel runs a referenced lathe `program` on its own spindle at a numbered `station` from 1 to 64. |
| `cross` | Either channel indexes the held body at angular `value` in [0, 360) and uses a live-tool `station` and referenced drill `program`. |
| `pickup` | Channel 2 reserves both spindles. The clear, cylindrical front grip must be solid and uninterrupted. Both spindles then reference the same body. |
| `cutoff` | Channel 1 reserves both spindles and a `station`. `value` specifies the part length measured from the front. The entire kerf must lie between the pickup grip and nearest support. Separation requires confirmed pickup. |
| `release` | Channel 2 delivers its separated body to an ideal receiver and becomes available for another pickup. |
| `wait` | An explicit timed reservation of one channel after its named predecessor finishes. |

## Material and motion checks

The kernel validates each referenced job and regenerates the motion from its inputs, including CAD history where supplied. The event duration must cover at least the resulting feed and plunge time. The motion count and a revision digest of the effective job, CAD inputs and generated moves accompany the event. Scheduled time is supplied by the author. Acceleration, indexing speed, rapid time, tool changes and spindle synchronization are unqualified.

Turning programs use the current body length and original blank radius. The kernel injects the actual annular stock automatically. Independent bands, user reversal and facing are refused. The leading support plane excludes cutters and holder envelopes. A supplied chuck must match the active grip. See [turning](turning.md) for tool and insert assumptions.

A cross program uses one full-depth mill drill on a rectangular envelope. Its width is the current body length. Its length and depth equal the original diameter. X is distance from the free face and Y equals the bar radius. The verified plunge must cross a single solid cylindrical station. The kernel integrates the intersection of perpendicular cylinders using upper and lower endpoint sums over 1,024 intervals. It tracks the actual local turned radius, hole angle and axial position separately from the annuli. A hole crossing a shoulder, pilot, another hole, grip, support or kerf is rejected. Further turning of an interrupted body is unavailable.

The trace reports the current `main` and `sub` body IDs, with zero for an empty sub spindle. `body` identifies the affected stock. `remaining` and `exposed` describe the main bar. `support` is its current projection ahead of the bushing or main grip. `removed` and `removed_max` bound the event's material loss against the represented stock. Each separated body receives a new ID. The final `bodies` inventory stores its owner, annular sections and volume range after subtracting the separately listed `holes`. Rounded tools preserve the conservative section approximation described in the turning report.

The simulation assumes a centred bar, fixed bushing and ideal clamping, pickup, blade and receiver. The entire support plane is excluded even where an actual assembly might pass outside the bushing. It does not model jaw force, bar flex, bearing clearance, mechanical engagement during transfer, physical synchronization, spindle acceleration, control interlocks, machine-specific command streams or production authorization.
