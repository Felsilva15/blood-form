# Dome

Select one planar face on a solid in Model, open command search and choose
**Dome**. Set **Profile** and **Height**, then accept. Height is measured
from the face along its outward normal. On a bottom face the dome grows
downward. Double-click the feature to edit it, or suppress it to restore
the flat face.

- **Elliptic** follows a single convex rim. A circular or elliptical seat
  gives a half ellipsoid. A polygonal seat keeps its corners as meridian
  ridges, with similar polygonal cross sections narrowing to one apex.
- **Spherical** needs a full circular rim. For rim radius `a` and height
  `h`, the sphere radius is `(a² + h²) / (2h)`. Setting height equal to
  the rim radius gives a hemisphere. A taller dome extends past the rim
  before turning inward. Leave clearance for that overhang.

For example, open **Indicator lens on a bezel** in the gallery. The 32 mm
seat and 8 mm rise give a 20 mm sphere radius. Change the rise parameter to
16 mm for a hemisphere. **Tilted oval fairing** shows an elliptic profile
whose apex follows the tilted seat.

## History and limits

The feature stores `shell_kind: 43`, a one-based source `reference`, its
local `face` code, `thickness` for height in mm and `open_face` for profile
(0 elliptic, 1 spherical). A height may be bound to a dimension expression
such as `thickness = rise`. Editing a sketch, pose or extrusion rebuilds the
rim from the current support. A suppressed source leaves the feature
inactive. A missing or consumed face cannot silently select a replacement.

Height must be 0.01–10,000 mm. Use one connected, exposed convex perimeter
with no holes. The kernel follows at most 2,048 boundary segments and uses
up to 256 corners after omitting collinear subdivisions. Spherical mode
checks the radius and chord spacing of all 128 circular rim samples.
Disconnected patches, concave outlines, uncertain contact with surrounding
geometry and collisions are rejected. A curved crown has no new planar
support. Other faces remain selectable, and a later through cut can pass
through the crown and its base.

Mass properties and STEP and STL exports use the same faceted solid.
Elliptic and shallow spherical caps use 32 meridian intervals. Spherical
caps taller than a hemisphere use 64. The apex, rim and successive rings
follow the specified profile. The planar strips between them approximate
the smooth surface. Binary STL can lose detail on very small features
placed far from the origin. If its coordinates collapse, export STEP or
move the part closer to the origin.
