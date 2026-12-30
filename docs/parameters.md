# Linked dimensions

From **Design → Model**, open command search and choose **Parameters**.
Select a feature, write one statement per line and switch between features
to stage other changes. **Apply** rebuilds the whole design and saves the
edits as one undo step. **Cancel** drops the draft. The dialog reports the
first feature with a failed expression or rebuild.

## Example

Draw a rectangle sketch. In **Parameters**, select that sketch and enter

```text
let span = 80
width = span
length = span / 2
```

Extrude the sketch and set the extrusion's expression to

```text
depth = max(2, span / 10)
```

The result is an 80 × 40 × 8 mm block. Changing the first line to
`let span = 60` makes a 60 × 30 × 6 mm block. The **Driven inspection window**
gallery project extends this example with an offset through-cut.

A linked dimension is read-only in its usual editor. Change it in
**Parameters**. Removing its assignment retains the last applied numeric
value and unlocks the field. Other fields remain independently editable.

## Units in expressions

Add a unit to a number or a parenthesized fraction. Lengths accept `mm`, `cm`, `m`, `in`, `inch` and `ft`. Angles accept `deg` and `rad`. Examples include `depth = (3 / 8) in` and `angle = (pi / 6) rad`. The numeric cache uses millimeters and degrees even when a feature displays inches.

```text
let plate = 0.25 in
let spacing = 1 ft / 6
width = 3 cm
length = spacing - 2 mm
depth = plate
```

- Names retain their units. Sums, differences, `min` and `max` require compatible units. A plain number in a sum with a length uses millimeters. In a sum with an angle it uses degrees.
- Multiplication and division combine units. For example, `nx = 1 ft / 6 in` sets two copies. Counts and ratios take scalar values. `sqrt(3 cm * 3 cm)` returns 30 mm.
- `sin` and `cos` accept angles or plain numbers in degrees. Assigning a length to an angle, entering a length for a count or using an unknown unit blocks the edit. Correct the expression or cancel to keep the previous design.
- Bare values keep their original meaning. A declared name such as `mm` still works as a variable. The suffix in `10 mm` always means millimeters.

In **Projected ramp gauge**, `sketch_offset` controls the signed distance of a vertex from the projected line. The next link uses `angle` to set its slope relative to a projected edge. Edit these through **Parameters** or remove the assignments to edit them directly in [Link sketch geometry](sketch-links.md).

## Distance along a guide

[Point along path and Plane along path](spatial-curves.md#point-and-plane-along-a-path) use `edge_fraction` for distance along the curve divided by the full length. Use a value from 0 to 1.

## Sheet connections

On [linked sheets](linked-surfaces.md#connect-two-sheets), use `tension` for a match or the first edge of a blend and `target_tension` for the second edge of a blend. These assignments require tangent or curvature continuity on the corresponding edge. **Extend surface edge** uses `tension` for the extension ratio. These values range from 0.001 through 100 and default to 1. **Midsurface** uses `edge_fraction`, strictly between 0 and 1. All four operations use dimensionless values.

For [surface fillets and chamfers](sheet-editing.md), use `radius` for the rolling ball or `width` and `length` for the two setbacks in mm. For a morph, `offset_x` and `offset_y` locate the handle on the open unit square. The `x`, `y` and `z` fields give its world displacement in mm. The `tension` setting controls spread on a morph and strength on a fairing. On an [imported spline or pole edit](sheet-editing.md#edit-a-control-point), `x`, `y` and `z` set translation in mm. A pole edit also takes `tension` as a weight multiplier.

## Sheet metal

A channel can use one thickness rule for stock and bends. For example, enter

```text
let stock = 2.5
thickness = stock
radius = stock * 2
edge_fraction = 0.4
```

Use `edge_fraction` for the K-factor, `depth` and `second` for straight right and left
flange lengths, and `angle` and `draft` for signed right and left bend angles in degrees.
Use `right_hem` and `left_hem` for straight return lengths. A zero length suppresses
that return. Set `right_hem_angle` or `left_hem_angle` in degrees. Each defaults to
180° for an [open hem](sheet-metal.md#hems-and-returns).
Web width, stock length and position use `width`, `length`, `x`, `y` and `z` in mm.
The folded model and nominal flat pattern use the same resolved dimensions.

On a [converted plate](sheet-metal.md#convert-a-flat-solid), set `radius` and `edge_fraction` on the conversion. Set `depth` and `angle` on each edge flange or bend.

## Forms, shells and transforms

Try **Offset transition collar** in the gallery. Change the inlet's rise in **Parameters** to adjust the loft height, offset and wall thickness together.

| Operation | Fields |
| --- | --- |
| Revolve | axis_x, turn_degrees, z |
| Straight sweep and loft | depth, offset_x, offset_y, z and end_scale on lofts |
| Path sweep and multi-section loft | z |
| Screw sweep | axis_x, pitch, turns, z |
| [Thread](thread.md) | pitch, turns, thickness for radial depth, second for root flat, z for the starting offset |
| [Plastic rule](molding.md) | thickness, draft, second for groove or housing clearance |
| [Molded housing](molding.md#resize-a-housing) | width for pilot diameter, length for beam width, depth for the height. Local dimensions also allow thickness, draft and second for side clearance |
| [Molded features](molding.md) | width, depth, offset_x, offset_y. Use length and angle except on bosses. Rounded profiles also accept radius. On snap fits, second is the ramp height. Edit linked wall thickness, clearance or draft on the rule |
| [Sheet perforation](sheet-metal.md#perforations) | width, nx, ny, dx, dy, offset_x, offset_y, thickness for clearance, radius for row stagger |
| Shell, hollow, offset, thicken, rib, move face and bounding stock | thickness |
| Move body | x, y, z, angle |
| Scale body | factor |
| [Scale by axis](construction.md#scale-by-axis) | dir_x, dir_y, dir_z as multipliers |
| [Draft faces](direct-face.md#draft-faces) | angle for release, thickness for the neutral plane offset |
| [Split face](direct-face.md#split-face) | thickness for the plane offset |
| [Pipe](pipe.md) | width for outer diameter, thickness for the wall |
| [Dome](dome.md) | thickness for crown height |
| [Sheet bead](sheet-bead.md) | width, length, depth, angle, offset_x, offset_y, radius for the side ramp, second for the end ramp and thickness for clearance |
| Manual move, mirror and scale | pivot_x, pivot_y, pivot_z |
| Sketch offsets, arcs and cubic curves | sketch_offset, arc_height or spline_start and spline_end |
| Trim corner, sketch fillet and two-point slot | trim_in and trim_out, radius or length |

Angles are in degrees. Scale and turn counts are dimensionless. The kernel checks each field against the selected operation and rejects unsupported settings.

## Patterns and tools

For a grid use `nx` and `ny` for the column and row counts and `dx` and `dy` for spacing. For a circular array use `nx` for the count and `dx` for the radius. A [path pattern](path-pattern.md) uses `nx`, `pattern_start` and signed `pattern_span` in percent. Enter whole numbers for counts. A pattern can have at most 64 placements. For repeated sketch regions, assign these values to the pattern sketch.

For example, set the following expressions on a through cut to place four slots at the centers of four equal divisions across a plate.

```text
let span = 64
nx = 4
dx = span / 4
```

On a [Combine parts](combine-parts.md) row, `x`, `y` and `z` translate the tool in millimeters. `angle` rotates it around Z in degrees. Expressions inside the saved tool use a separate set of names.

## Sketch constraints

Start with an existing dimensional constraint on a closed polyline. **Parameters** lists the available names for the sketch. The numbers match the labels in the sketch editor. Their order matters. Editing the formula updates the constraint before the sketch solver runs.

| Example name | Driven dimension |
| --- | --- |
| `length_1_2` | Distance between vertices 1 and 2 |
| `dx_1_2`, `dy_1_2` | Signed horizontal or vertical displacement |
| `angle_1_2` | Direction of edge 1 → 2 in degrees |
| `angle_1_2_3_4` | Angle between the two directed edges in degrees |
| `distance_1_2_3` | Signed distance from vertex 1 to line 2 → 3 |
| `ratio_1_2_3_4` | Length of edge 1 → 2 divided by length of edge 3 → 4 |

Remove a constraint's formula before editing its value manually or deleting it. Missing or duplicate targets cause an error. The **Adjustable indexing jig** gallery project uses two length constraints and drives the slot spacing from the same name.

## Rules

- Each feature can declare names with `let`. Names are case-sensitive, start
  with an ASCII letter and may include digits and underscores. Names must be
  unique across the design. A name can refer to earlier declarations only.
  Reordering, removing or copying features must respect these rules.
  Suppression keeps declarations available to later features.
- Use decimal numbers, parentheses, unary signs, `+`, `-`, `*`, `/`, `pi`,
  `min(a,b)`, `max(a,b)`, `abs(x)`, `sqrt(x)`, `sin(degrees)` and
  `cos(degrees)`. Unsuffixed lengths use mm even if an extrusion displays inches.
  Functions, `pi` and `let` are reserved. An assignment writes a feature
  field. Use a declared name to share the result with another expression.
- Assign each applicable dimension once. Primitives and source sketches
  support `width` (diameter for round shapes), `length` where editable,
  rectangular `radius`, `x` and `y`. Blind primitives and linear extrusions
  support `depth` and `z`. Edit a linked extrusion’s profile on the sketch.
  An offset plane supports `z` and a construction point supports `x`, `y` and `z`.
  For a [linked end](extent.md) use `z` for its starting offset. The end determines its depth.
  A solved sketch gets its size from its constraints. Overall width and
  length, derived outline geometry, other reference geometry, edge finishes
  and individual rail stations cannot be assigned directly.
- Limits include 2,048 UTF-8 bytes per feature, 32 characters per name, 256
  declared names, 32 nested operations and 256 postfix slots per expression.
  Division by zero, non-finite results, invalid dimensions and expression
  results outside ±1,000,000 are rejected.

The project file retains each feature’s optional `parameters` text alongside
its numeric cache. Blood recomputes the values in feature order before
sketch solving, history replay, assembly evaluation and export.
