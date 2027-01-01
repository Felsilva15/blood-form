# Probe and tool setter simulation

Open Manufacturing → Simulation → Probe. Load [the plate example](../examples/cam/probe.json), simulate it and inspect each surface number, trigger Z, spindle gauge Z and deviation. Save the report separately from the request. An edit invalidates the displayed result.

The example has two sites on the same 30 × 10 mm face. Its top is at Z +0.03 mm. A zero-bias probe approaches from Z +5 mm and stops on the top at each site. Both trigger errors are +0.03 mm. Changing the surface height from 5.03 to 6 mm triggers an early-contact error. Shortening it to 4 mm moves its top below the −0.2 mm stop and produces a missed contact.

## Model

Set `units` to `mm`. Each entry in `surfaces` is an axis-aligned box with minimum XYZ and positive width, length and height. Each site specifies one-based `surface`, X and Y, expected trigger Z and the lowest allowed commanded Z (`stop`). `fixtures` are additional protected boxes. Only horizontal top contact with the complete tip footprint inside the target face is supported. Edge and side contact are rejected.

In probe mode use the radius of the spherical tip. In setter mode use the radius of a flat tool over the setting pad. Both touch these horizontal targets at the lowest tip position. Nominal extension is `reach`. The holder has radius `holder` and axial length `length`. Positive `bias` lengthens the instrument below the holder. Trigger Z is surface Z plus bias. The gauge is trigger Z plus nominal reach plus holder length. Without independent reference geometry a single reading cannot distinguish pad-height error from tool-length error.

Each site begins with a protected traverse at clearance, a vertical descent at the specified feed and a vertical return. The first XY position at clearance is assumed. The kernel checks swept tip, exposed shank and holder envelopes against the other surfaces and fixtures. Holder contact with the target also rejects the request. A failed search returns no usable sequence. The instrument is an ideal rigid assembly. The model omits calibration uncertainty, pretravel, trigger latency, overshoot and controller response.

## Review limits

A positive tolerance defines the early-contact threshold and the acceptance band. A positive `limit` no greater than tolerance sets the narrower offset review threshold. A late contact within the search range can return an out-of-tolerance reading. An error within tolerance but beyond the limit returns an offset-limit reading. Both set `within` to false.

For a setter trial change the mode to `setter`, the face height to 5 mm and bias to 0.07 mm. At 0.1 mm tolerance and 0.05 mm limit the report identifies an offset-limit violation at gauge Z 30.07 mm.

**No offsets are written.** Both `applied` and `qualified` are always false. Using a real instrument requires the [separate equipment qualification](reference-machine.md) plus the instrument geometry, calibration, protected motion semantics, controller build, offset policy and responsible owner's approval.
