# Assembly CSV exports

In **Design → Assemble**, open command search. Both exports download a
UTF-8 CSV and leave the current design and undo history unchanged.

- **Export BOM CSV** downloads the same list as **Bill of materials →
  Download CSV**. Each row counts active instances of one [source part](assembly-components.md),
  including hidden instances. Subassembly names prefix the paths of their member parts. Suppressed instances are excluded.
- **Export instance placements CSV** downloads one row per instance, including
  suppressed instances that may still serve as reference frames. A rigid subassembly occupies one row and shows **Mixed** when members use different materials. This command
  appears after placing the first instance.

The placements file records the design name, one-based instance number,
instance name, material, active or suppressed status and placement type.
**Source** points to the parent instance, or the reflected source for a
[mirror](instance-mirror.md). **Driver** identifies a linked gear or rack's
driving instance. A blank reference means no link.

X, Y and Z give the world position of the instance origin in mm.
**Rotation Z** gives the resolved world heading in degrees. Z-only
placements retain full turns. For [tilted instances](assembly-orientation.md),
two additional columns give the world X and Y rotations in degrees.
Editing an offset, [motion mate](motion-mates.md) or source updates
the next export. Numeric positions are rounded to eight decimal places.

CSV text containing commas or quotes is quoted, and embedded quotes are
doubled. Line breaks and tabs become spaces. Text that could be evaluated
as a spreadsheet formula is prefixed with an apostrophe. Numeric fields
remain numeric, including signed coordinates.
