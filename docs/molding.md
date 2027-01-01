# Molded features

Open **Sensor carrier posts** in the gallery. Edit **Carrier rule** to change all four bosses. The **Post pilot** drawing follows the opening at the tip. Try **Stacking seal frame** in section to compare a lip with a mating groove.

## Place a feature

1. In Model, create a solid. Optionally search for **Plastic rule** and set the wall thickness, draft and side clearance. The rule occupies a row in the feature tree and adds no material.
2. Select one planar face. Search for a command in the table. **Face X** and **Face Y** locate the center in the axes of that face. Rotation changes the local directions around that center.
3. Set the dimensions. A new feature takes the latest active rule by default. To use another earlier rule or edit dimensions independently, use **Plastic rule** in the feature inspector and choose the rule or **Local dimensions**.
4. Accept the feature. Editing the support or rule rebuilds its dependents. Suppressing a linked rule makes its features inactive. Detach them before deleting it.

| Command | Geometry and dimensions | Example |
| --- | --- | --- |
| Molded housing | Build a rim, four pilot posts, two ribs and two opposed catches on the selected floor. Dimensions follow the support and the shared rule. | Monitor housing |
| Molded boss | A hollow post with a floor at the support. The pilot diameter is measured at the foot. The outside diameter there equals the pilot diameter plus twice the wall thickness. | Sensor carrier posts |
| Locating lip | A rectangular rim with optional rounded corners. Set the outside width and length at the foot. | Stacking seal frame |
| Lip groove | A recess with a central island. Enter the nominal lip dimensions. Clearance increases the outer opening and shrinks the island by the same distance per side. | Stacking seal frame |
| Snap fit | A tapered beam with a triangular hook. The beam spans local Y. The retaining ledge extends toward local +X. Rotating the feature 180° reverses the catch. | Twin latch cradle |
| Rest pad | A rectangular raised seat. The width, length and optional corner radius describe its base. Only draft comes from the rule. | Three-point support disk |

## Resize a housing

Open [Monitor housing](../kernel/gallery/housing.blood) and shorten **Housing floor** from 50 to 38 mm. Each row of posts moves inward 6 mm. Edit **Wall and fit** and increase **Side clearance** from 0.4 to 0.8 mm. Each post moves another 0.4 mm inward along both axes. Choose **Local dimensions** on **Molded housing** to detach its dimensions from the rule.

To start a housing, select a complete rectangular face and search for **Molded housing**. The selected solid supplies the floor. The feature follows the rectangle's perimeter and uses **Height** for the rim and catch height. **Pilot diameter** controls all four holes at their feet. **Beam width** controls the span of each catch.

With wall thickness *t* and positive side clearance *g*, the [housing layout](../kernel/cad/features/molding/housing.blood) uses these dimensions.

- Each post has wall thickness *t* at the floor. The post foot clears both neighboring inner walls by *t + g*. Its top sits *t + g* below the rim.
- Each catch starts *g* from the inside wall. The hook projects *t/2* toward the center and the ramp rises *t*.
- Each reinforcing rib meets the inner wall and the floor. Its foot is *t/2* wide and extends *2t* across the floor. The rib rises to half the height of the rim. Draft narrows both sides.
- The layout reserves at least *g* between the envelopes of the ribs, posts and catches. A change that collapses a tip, overlaps a keep-out or leaves a feature without a complete seat fails before the model changes. Reduce the pilot diameter, beam width or wall thickness, or enlarge the floor.

The combined feature uses faceted circular sections. Keep a BloodForm project to retain its editable rule and support references. An interrupted or rounded floor needs individually placed features instead. The shared layout checks static clearance within the housing. It does not evaluate catch deflection or the fit of a separate lid.

## Draft and fit

All linear dimensions use millimeters. The draft angle runs from 0° up to, but excluding, 89.9°. Each drafted wall moves inward by the height times the tangent of the draft angle. On a boss, the pilot widens and the outside narrows. The remaining wall at the tip must be at least 0.01 mm. The latch tapers on its back only. Keep the ramp shorter than the beam and leave a positive ledge. Rounded lip and groove profiles require room for the inside corner.

In the 7 mm high carrier example, a 1.5° draft shifts each wall about 0.1833 mm. A 3 mm pilot therefore measures about 3.367 mm at the tip. For a [circular drawing dimension](drawing.md#circular-dimensions) use rim 1 there for the pilot or rim 2 for the outside.

Use **Parameters** or configurations to drive the displayed dimensions. For a rule, `thickness` controls the wall, `draft` sets the angle and `second` sets the groove or housing clearance. On a snap fit `second` controls ramp height. Fields that come from a rule must be edited on the rule.

## Boundary and exchange

Independent bosses on rectangular or round stock with parallel axes and clear footprints can keep exact cylindrical or conical walls, signed distances and mass properties. The stock can come from an extrusion. A supported plate can also contain separate [drilled holes](face-drilling.md). More general combinations, lips, grooves, catches and pads use the faceted boundary. Check the actual result in the gallery or mass properties.

[Editable STEP import](step-import.md#machined-parts) can reconstruct matching pairs of post walls and their support. The STEP file carries geometry. Save a BloodForm project to keep the rule, named dimensions and drawing links.

These features model shapes. They do not calculate insertion force, snap life, shrinkage, tool separation or mold filling.

See the [Blood tools](../kernel/cad/features/molding/molding.blood), [analytic post calculations](../kernel/cad/features/molding/post.blood), [geometry tests](../tests/molding.test.ts) and [offline workflows](../tests/molding.spec.ts).
