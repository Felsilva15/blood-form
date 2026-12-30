# Replay actions

Search for **Replay actions** in Model or Assemble. Paste JSON or use
**Open actions** for a saved list. **Preview actions** rebuilds a private
copy with the Blood kernel and shows the result and volume. Editing the
list invalidates that preview. **Save actions** downloads the JSON for
reuse. **Apply actions** commits the whole list as one undo step.
**Cancel** leaves the current project untouched.

Try this list on **Twin roller carriage**.

```json
{
  "version": 1,
  "actions": [
    { "op": "set", "target": 1, "params": { "depth": 6 } },
    { "op": "instance", "target": 2, "params": { "appearance": "Graphite", "x": -32 } },
    { "op": "instance", "target": 3, "params": { "suppressed": true } }
  ]
}
```

The preview includes the thicker deck and one truck. Its volume is
17,680 + 810π mm³. Undo and reopen the command to replay the last
accepted list on this tab. Save the action file for use after a reload.
Save the project separately as `.bloodform` to retain the resulting features
and placements.

The command accepts 1–128 edits and up to 16 KiB of UTF-8 JSON. Put
part edits before occurrence edits. Number targets from 1 in the order
that exists at each step. Dimensions use millimeters and rotations use
degrees. Check the targets before applying a list to a different project.

| Operation | Target | Parameters |
| --- | --- | --- |
| `add` | 0 | New feature fields |
| `set` | Feature | Fields to change |
| `remove` | Feature | Empty object |
| `material` | 0 | A material name in `material` |
| `insert` | 1 | Placement and optional component number or appearance |
| `instance` | Occurrence | Placement, mate, fixed, suppressed or appearance fields |

The list uses the existing declarative editing rules. It runs offline and
cannot issue shell commands, execute scripts or replace the entire project.
A failed rebuild leaves the current project unchanged.

[BloodUI validation](../ui/replay_tests.blood) and the
[offline tests](../tests/replay-actions.spec.ts) cover preview, approval,
replay, invalid operations, failed geometry and project round trips.
