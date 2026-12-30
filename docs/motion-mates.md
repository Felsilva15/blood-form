# Motion mates

In **Design → Assemble**, insert two or more instances of the current part or [other parts](assembly-components.md).
Select the later instance, choose **Fastened mate** and pick an earlier origin
under **Fasten to**. Set **Mate type** in that editor. A new mate starts at the
current placement. Change its motion and limits, then accept. Click the entry
under **Mate features** to edit it again.

| Type | Motion from the neutral connector | Project fields |
| --- | --- | --- |
| Fastened (0) | None | Omit `mate` or set it to 0 |
| Revolute (1) | Rotation about Z | `spin` |
| Slider (2) | Translation along Z | `travel` |
| Cylindrical (3) | Independent rotation and translation along Z | `spin`, `travel` |
| Screw (4) | One rotation drives axial travel | `spin`, `lead` |
| Planar (5) | Independent X and Y translations plus Z rotation | `travel`, `cross_travel`, `spin` |
| Pin-slot (6) | X translation plus Z rotation | `travel`, `spin` |
| Gear (7) | Rotation from another joint | `driver`, `drive_zero`, `ratio` |
| Rack (8) | X translation from another joint | `driver`, `drive_zero`, `lead` |

For example, choose **Screw**, set **Max spin** to 720°, **Spin** to 450°
and **Lead / turn** to 4 mm. The occurrence advances 5 mm along Z and turns
one and a quarter revolutions. A negative lead reverses the translation.
A lead must have a magnitude of at least 0.01 mm per revolution.

## Link a gear or rack

1. Insert three instances. Use the first as the common parent and set the
   second to **Revolute** with **Spin** at 0°.
2. Attach the third to the same parent. Choose **Gear** or **Rack** under
   **Mate type**. These options appear only when an earlier revolute or
   gear mate has the same parent.
3. Choose the second occurrence under **Driver**. For a gear, enter −2 in
   **Gear ratio**. For a rack, enter 60 mm in **Travel / turn**. Accept.
4. Edit the second instance’s mate and set **Spin** to 30°. The gear turns
   −60° or the rack advances 5 mm along its own reference X direction.
   Editing the parent’s angle rotates the whole mechanism together.

The driver number is one-based. Linking or switching drivers captures the
current driver spin as **Driver zero**, preserving the follower’s pose.
An authored project may set `drive_zero` explicitly, defaulting to 0° when
absent. Gear rotation equals the change from that angle times the signed
ratio (default −1, nonzero). Rack travel equals that change times the signed
lead divided by 360°. Set limits on the follower to reject moves that would
overrun it. A gear can drive later gears or racks. Detach dependents before
removing their driver. These relationships prescribe motion without fitting
teeth or computing collision response.

## Frames and limits

The neutral connector sits at the X, Y and Z offsets in the parent frame.
The [three rotation fields](assembly-orientation.md) orient its axes.
A spin turns the child around the connector’s local Z.
A downstream instance follows the moved frame. Suppressed instances keep
their origins as datums and contribute no geometry or mass.

For planar and pin-slot mates the neutral connector sets the travel direction.
Changing **Rotation Z** rotates the local X and Y directions. Changing **Spin**
turns the child about the translated pin and leaves the slot direction fixed.

Angular bounds `spin_min` and `spin_max` default to −180° and 180°.
Translation bounds `travel_min` and `travel_max` default to −100 mm and 100 mm.
Planar Y travel has its own `cross_min` and `cross_max` with the same defaults.
Bounds are inclusive and the minimum must be lower than the maximum.
The editor rejects out-of-range motion instead of silently limiting it.
A screw uses angular bounds alone. Screws and racks default to a 1 mm lead.
Independent motion coordinates default to zero. Local offsets, motion values and
bounds have a magnitude limit of 10,000 in their respective units.

Changing **Fasten to** to another valid parent keeps the joint settings and
world placement. Choosing **Free placement** removes the mate at its resolved pose.
Changing the mate type sets that pose as the new neutral connector and resets
motion and limits. Existing projects with only parent links stay fastened.

These are prescribed positions on an ordered graph of origins.
A revolute or geared drive can also move a [four-bar linkage](four-bar.md)
or a [slider crank](slider-crank.md). Sweep the drive to follow the two
passive links. Arbitrary constraint loops, contact and dynamics are outside this model.
The Blood kernel evaluates the same chain for the viewport,
mass properties and exported geometry.

## Sweep a joint for interference

Open **Rack travel check** from the gallery as a project. In **Assemble**, select
the pointer and run **Joint sweep** from Search. Choose **Run sweep** with 11
samples. The pointer drives the rack from 0° through 180°. Sample 8 at 126°
shows 64 mm³ of overlap between instances 3 and 4. First face contact occurs
at 117° on this fixture, between sampled positions.

The driver list contains the independent coordinates of active motion mates.
Choose spin for a revolute or screw, travel for a slider, either for a cylindrical
or pin-slot mate, and either or cross travel for a planar mate. To inspect a
gear or rack, sweep its upstream driver. Edit the mate itself to change its stops.

- Each sweep includes both stops and samples at uniform increments. Set 2 to
  101 samples with at least two active instances. The limit is 8,192 pair
  checks, allowing up to 16 samples with 32 active instances.
- The other independent coordinates stay at their current values. Each sample
  solves the entire assembly including linked joints, then checks every active
  pair. A follower outside its limits stops the sweep and no CSV is produced.
  Running a sweep leaves the project, its current pose and undo history intact.
- The result counts positions with positive overlap. For the first such
  sample, it shows the largest intersecting pair and its shared volume.
  Contact alone is excluded. For independent slides the solver also
  [checks between samples](joint-limits.md#check-between-samples) for
  supported convex and round parts. The additional poses count against
  the same work limit. Other motions and shapes can miss narrow contacts.
  A sweep cannot establish general continuous clearance.

Choose **Export CSV** to keep the results. The report numbers samples and
instances from one. Each **Placement** row records world coordinates,
orientation and local motion including gear spin and rack travel. Suppressed
frames remain available to children and have no collision geometry.
Each **Interference** row identifies one overlapping pair at that sample
and its volume in mm³. **Between** rows report additional positive overlaps
with their verified drive position and a blank sample number. The original
sample count, indices and placement rows stay unchanged.
Pair volumes can overlap one another, so their sum
can count the same material more than once.

## Reach point

In **Assemble**, search for **Reach point**. Choose the instance that carries the point. Use **Local X**, **Local Y** and **Local Z** to specify a point on it, or leave them at zero for its origin. The three **World** fields give the target in assembly coordinates. **Solve position** previews the joint values and residual. **Apply pose** accepts them as one undoable change.

Try **Articulated probe arm** in the gallery. Set the sixth instance's origin to (40, 30, 22) mm. The shoulder and elbow can reach the target at 0° and 90° with the probe extended 2 mm.

The solver adjusts up to 24 independent upstream coordinates within their limits. It follows linked motion and moves a rigid subassembly as one unit. Its position tolerance is 10⁻⁷ mm. It stops after 8,000 pose evaluations. A failed solve can miss a reachable target. A successful solve specifies a position only. Check the tool orientation and interference separately before using a pose.

## Rigid group

Position the parts first. In **Assemble**, search for **Rigid group**, select an **Anchor** and choose one or more later free instances. **Group members** captures their current position and orientation relative to the anchor. The anchor can be fixed or driven. Move it to reposition the whole group.

In **Rotary fixture nest**, edit the revolute joint to turn the fixture and its attached members together. Search for **Release rigid group** and choose the members to detach. **Release members** keeps their current world poses, including the orientation of each member. The remaining group keeps following the anchor. The project stores the relative placements as mate type 15.
