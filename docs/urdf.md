# Robot assembly export

In **Design → Assemble**, finish the current edit. Open command search with **/** and choose **Export URDF**. Extract the whole ZIP into a folder and open `robot.urdf` there. Keep `meshes/` beside it. A failed export writes no partial archive.

## Try it

1. Open **Damped guide carriage** from the gallery and export it. The sliding joint has a lower stop of −0.080 m, an upper stop of 0.008 m and a speed limit of 0.065 m/s.
2. Change **Travel** to −20 mm and export again. The same joint now starts 20 mm lower. Its remaining travel is −0.060 to 0.028 m.
3. Try **Tilting inspection table** to check an offset hinge, **Twin roller carriage** for nested components or **Synchronized clamp** for motion links.

## Placement and units

The saved pose is the robot's zero position. Joint limits are relative to that pose. Each top-level occurrence keeps its one-based row number in `link_1`, `joint_1` and so on. Free placements and rigid connections are fixed. Suppressed instances contribute no geometry or mass. An empty datum remains when another link depends on its connector or drive.

- A revolute or slider joint uses connector Z. Planar and pin-slot slides use the unspun connector X or Y. Cylinders, screws, planes and pin-slots use serial joints with intermediate frames. Additional translation names end in `_travel` or `_cross`.
- Screws, gears, racks and [motion links](motion-link.md) use mimic joints. The reader must honor mimic multipliers and joint stops. The drive offset is already included in the saved pose.
- Each embedded assembly moves as one rigid payload. Inner placements stay at their solved positions. Identical source slots reuse one binary STL file. Visual and collision elements reference these files in **meters**. The regular STL export uses millimeters.
- The [inertia calculation](inertia.md) uses the faceted boundary, part densities and the common mass center. Mass is in kilograms and inertia is in kg·m². Dimensions are in meters and angles in radians. Material overlap contributes separately for each member.

## Limits

[Joint dynamics](joint-dynamics.md) supplies optional effort, speed, damping and friction. With a missing effort or speed cap the writer uses URDF 1.2 and omits that cap. Older readers may reject it. For URDF 1.0 compatibility, set both limits for each moving coordinate when possible. Dependent joints without editable caps may require a 1.2 reader.

Mirrored placements, closed linkages and cam followers at the top level cannot be represented by these joint types. The exporter rejects them. It also rejects empty assemblies, invalid placements, mesh precision loss, input over 1 MiB and archives over 16 MiB. Check the intended simulator's units, inertial conventions, contact settings and actuator limits before use.
