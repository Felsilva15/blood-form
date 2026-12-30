# Equation curve

Open command search in Model and choose **Equation curve**. The editor uses
the selected principal or datum plane. The default is Top. Enter **X(t)**
and **Y(t)** in local plane coordinates. Leave **Z(t)** empty for a planar
guide or enter a displacement along the plane normal. Set **Start t** and
**End t**, then accept. **Reverse** swaps traversal direction while keeping
the same parameter range.

| Example              | X(t)            | Y(t)            | Z(t)         | Range    |
| -------------------- | --------------- | --------------- | ------------ | -------- |
| Sine wave            | `64*t`          | `6*sin(360*t)`  | empty        | 0 to 1   |
| Variable lead spiral | `15*cos(360*t)` | `15*sin(360*t)` | `7*t+14*t*t` | 0 to 1   |
| Closed ellipse       | `12*cos(t)`     | `8*sin(t)`      | empty        | 0 to 360 |

## Expressions

Use numbers, parentheses, `+`, `-`, `*`, `/`, `pi`, `min`, `max`, `abs`,
`sqrt`, `sin` and `cos`. Write `t*t` to square t. Trigonometric arguments
are in degrees. Multiply an angle in radians by `rad`, as in `sin(t*rad)`.
The result is in millimeters. Multiply lengths by `mm`, `cm` or `inch`
to state units explicitly. For example, `2*inch*t` advances 50.8 mm when
t goes from 0 to 1.

The curve can use names declared in **Parameters** on this or an earlier
feature. For example, set `let amplitude = 6` and enter
`amplitude*sin(360*t)` for **Y(t)**. The interval keys are `t_start` and
`t_end`. Within the coordinate expressions, `t`, `pi`, `mm`, `cm`, `inch`
and `rad` have their built-in meanings. Only the native dimension
expression language is evaluated.

## Using the result

Select the curve to create a **Point along path** or **Plane along path**,
inspect **Curvature analysis**, or **Export curve DXF**. Open guides can
drive **Sweep on curve** from a section sketch and can serve as surface
inputs. For a sweep, place the section on the starting frame or use an
existing sketch. Changing an equation, named value, interval or support
rebuilds all linked features. Suppressing the source plane makes the
dependent guide inactive.

**Part configurations** save both interval endpoints and the **Parameters**
expressions. All configurations share the coordinate equations. To vary a
coefficient between configurations, use a named value such as `amplitude`.
Older configurations without interval values leave the current endpoints
in place unless an expression drives them.

The preview, path datums, sweeps, surface sections and 3D DXF polyline use
the same sampled segments. Path fractions measure distance along those
segments. Curvature analysis evaluates the original expression and its
first two derivatives at normalized parameter U. It reports signed
curvature for an empty Z field and curvature magnitude for spatial curves.
A zero speed, a singular derivative or a tie in a piecewise expression
can leave curvature undefined.

## Limits

- Each coordinate expression accepts up to 192 ASCII characters, 32 levels
  of nesting and 256 postfix entries. Both interval endpoints and sampled
  local coordinates must be within ±10,000. End t must exceed Start t by
  at least 0.00000001.
- Each chord uses seven interior probes. A probe more than 0.05 mm off
  the chord or moving backward forces subdivision. Sampling is bounded
  by 64 segments, 12 levels of subdivision and a 0.01 mm minimum chord.
  These checks cannot guarantee a global error bound or detect every
  oscillation or singularity between probes.
- Crossings, reversals and turns of 90 degrees or more in the sampled path
  are rejected. Shorten the interval or reduce the amplitude or frequency
  if a curve exceeds the sampling limits.
- A simple loop with coincident endpoints can be inspected and exported
  as a closed DXF polyline. It cannot drive an open sweep or surface or
  act as a filled extrusion profile.

The editable v1 feature uses `datum: 62`, `equation_x`, `equation_y`,
optional `equation_z`, `t_start` and `t_end` (default 0 and 1), plus the
usual plane reference and reverse fields.
