# Compare adaptive clearing with a fixed step

In **Manufacturing → Job setup**, import the [notched profile](../examples/cam/adaptive-profile.json) and choose **Generate job**. Open **Setup and verification** or save the setup sheet. Under **Stock-aware milling**, compare the planned pass with the fixed-step control. The JSON report stores these measurements under `engagement[].measured` and `engagement[].fixed`.

## Read the comparison

The 4 mm cutter first clears a shallow rectangle. A second operation expands that pocket around a protected notch. Its 0.25 mm wall allowance leaves the cutter centre at least 2.25 mm from each boundary. The 0.25 mm stock grid and 90° target give these sample results, rounded for display.

| Second operation                | Planned | Fixed step |
| ------------------------------- | ------: | ---------: |
| Entries                         |      58 |         10 |
| Re-entries into remaining stock |      57 |         10 |
| Lateral feed, mm                |  387.32 |     115.26 |
| Sampled peak angle              |    180° |       180° |
| Distance-weighted mean angle    |  50.11° |     94.74° |
| Lateral feed over target, mm    |    5.75 |      69.01 |
| Repeated footprint, mm²         | 1876.38 |     204.75 |
| Newly removed material, mm³     | 1009.38 |     963.75 |

More closely spaced rows reduce the distance over target in this case. They also revisit more cleared material, need more entries and reach additional stock. The full-width peak remains at 180°. The **Target exceeded** warning is significant even when mean engagement falls.

For another comparison, open [corner cleanup](../examples/cam/cleanup.json). The smaller rest tool and its control both remove 81 mm³ of new material. Restricting the tool to remaining stock reduces the repeated footprint from 4344 to 189 mm². Rest clearing uses the programmed step without an angle target.

## How the kernel measures a pass

- The kernel replays the preceding operations and copies the verified starting grid. Both calculations use the same cutter, boundaries, allowance, depth levels and travel direction. Each applies a flat cylindrical footprint to its own evolving grid.
- The control uses full accessible chords at the programmed `step_over`, clipping the last step at the upper boundary. It leaves blocked spans out. It supplies comparison numbers only. No control moves enter the generated job, collision checks, time estimate, stock checkpoints or motion preview.
- The planner projects remaining stock samples onto each accessible chord. It can skip empty rows and split separated groups. Adaptive clearing tests smaller row increments above the target, down to the grid pitch or the shorter remaining distance. The first row has no preceding increment to refine.
- Each entry starts a stroke, including a plunge with no lateral travel. For each stock sample above the programmed Z at stroke start, the kernel finds the interval of centre positions where the tool covers it. Re-entries count distinct connected intervals after the first contact, with a retract separating strokes. A single stroke can enter material multiple times. An empty control stroke adds no contact.
- Recut area sums the area of cells whose centres were already at or below the intended depth within each stroke footprint. A second visit counts again. Removed volume sums the newly lowered height of each sample times its cell area. A plunge and its following cut share one footprint.
- Angular estimates sample the forward semicircle in 24 bins of 7.5° against pre-stroke heights. Stations are interval midpoints spaced at most one X grid pitch apart. The mean weights angles by lateral travel, including zero engagement. Pure plunges have no angular contribution. The over-target length counts intervals strictly above the requested angle. Short peaks between samples can be missed.

## Geometry and limits

A manual job can supply a rectangle or a simple closed polygon in `points`. Omit the duplicated endpoint. Keep other position and size fields at zero when supplying a polygon. The convex case offsets wall planes. For a concave loop the planner excludes wall segments expanded by cutter radius plus allowance, checks each free span for inclusion and retracts across interruptions. A self-intersection, repeated vertex, straight join or narrow passage blocks the job. For concave loops, nonadjacent walls must be farther apart than the cutter diameter plus twice the allowance. Use the separate region operation for islands.

Each calculation caps row attempts at 50,000, concave wall and row pairs at 500,000, angular probes at 16 million and footprint tests at 32 million. The existing motion, grid, simulation and review limits still apply. A failed comparison stops the request. Inspect final residuals as well as engagement. Discrete sampling can miss slivers and wall contact, and the calculation does not estimate cutting force, wear or machine readiness.
