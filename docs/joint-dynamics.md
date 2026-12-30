# Joint dynamics

In **Assemble**, press **/** and choose **Joint dynamics**. Choose the spin, travel or planar cross travel of an active joint. The study starts from the current assembly pose.

- **Run study** uses the values in the dialog. It shows the moving mass, effective rotational inertia for spin, applied drive effort, peak speed and final state. **Export dynamics CSV** downloads the trace.
- **Save settings** records just the four joint properties for the selected coordinate. This is an undoable document edit. It preserves the pose, other coordinates and existing position stops. Clear all four fields and save to remove the settings.
- **Done** closes the dialog. Switching drivers reloads the saved values. Unsaved inputs, test loads and responses last only for the current study.

## Try two examples

Open **Damped guide carriage** from the gallery. Run the slide with gravity on and a duration of 2 seconds. The steel carriage reaches its 0.065 m/s speed limit and comes to rest at the lower stop, 80 mm below the start. Switch gravity off to see the zero-load response.

Open **Compound pendulum** and run the default study. The tilted pin carries an arm with a separate brass weight. Gravity drives the arm toward −90°. Export the trace, reduce damping and compare the next swing.

## Inputs and output

| Saved property | Spin      | Travel | Meaning                                         |
| -------------- | --------- | ------ | ----------------------------------------------- |
| Effort limit   | N·m       | N      | Maximum absolute motor torque or force          |
| Speed limit    | rad/s     | m/s    | Maximum absolute speed in either direction      |
| Damping        | N·m·s/rad | N·s/m  | Viscous resistance per unit speed               |
| Friction       | N·m       | N      | Constant dry resistance and breakaway threshold |

Limits must be positive. Blank limits are unlimited. Damping and friction must be nonnegative. Blank drag is zero. Explicit zero drag survives a save. The four settings each have an input ceiling of 10⁹ in the units shown.

**Torque** or **Force** applies a constant signed effort, clipped to the motor limit. Positive effort acts toward increasing joint coordinates. Gravity acts separately at 9.80665 m/s² along world −Z when enabled. **Initial speed** takes the signed velocity in the table's units and must respect the saved or proposed speed limit. The study accepts a duration of 0.001 to 10 seconds, an absolute drive effort up to 10⁹ and absolute starting speed up to 10,000. These units stay the same in inch projects.

The CSV includes 51 evenly spaced samples with both endpoints. Each row contains the one-based instance ID, coordinate ID (0 spin, 1 travel, 2 cross travel), time in seconds, position in degrees or mm, signed SI velocity, applied motor effort, gravity contribution, kinetic energy in joules and any active position stop. Stop labels describe the sampled position. A brief stop can fall between rows. The peak in the dialog uses integration steps between the exported samples.

## Physical model and limits

One independent coordinate moves at a time. A revolute, slider, cylindrical, screw, planar or pin-slot mate can drive the study. The parent frame and every other joint coordinate stay fixed. The moving payload includes the selected occurrence and its descendants, including active nested components. Suppressed solids add no mass. Their datum frames can still carry active children. A joint that drives a linked transmission or carries a mirror, loop or cam follower cannot run this rigid-payload study. You can still save its settings and use **Joint sweep** to inspect linked poses.

The kernel integrates solid mass properties using the same faceted boundary and material densities as the principal inertia report. Curved parts therefore have tessellation error. Each active solid contributes separately, even if solids overlap. The calculation treats the payload as rigid and ignores contact, deformation, drive electronics and bearing losses beyond the specified drag.

For linear travel the effective mass is the total moving mass. For spin the kernel projects the inertia tensor onto the joint axis, adds the parallel-axis term at the actual connector and includes the screw's translational contribution of mass times squared lead per radian. Gravity follows the changing lever arm and signed screw lead. The equation of motion balances drive and gravity against viscous damping and dry friction. At rest, friction holds until the net effort exceeds its threshold. The velocity cap is an ideal speed governor. The position stops absorb impact without rebound.

The solver advances a constant-load viscous solution on substeps up to 1 ms and splits at speed saturation or reversal. Rotating gravity uses midpoint loads and additional substeps for fast motion. Stops clamp the pose at a step boundary. The study rejects unresolved or excessively fast motion beyond 50,000 substeps. Results estimate motion and cannot establish safe hardware limits.

Version 1 projects store optional `dynamics` entries on each occurrence, keyed by coordinate ID in `axis`. Each entry can hold `effort`, `velocity`, `damping` and `friction`. Changing joint type or detaching clears incompatible properties. Existing projects need no migration. Settings affect only the dynamics study. Assembly placement and geometric export still use the authored joint pose.
