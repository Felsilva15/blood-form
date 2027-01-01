# Rotary motion review

Open Manufacturing → Simulation → Rotary motion. Run the [directional guide](../examples/cam/guide.json) or load the [wrapped seam](../examples/cam/wrap.json). Every position uses millimeters and degrees. Both are offline studies with an ideal rigid assembly. They carry no output eligibility.

## Directional guide

Supply an ordered curve of ball centers (x, y, z) and unit directions (i, j, k) pointing toward the holder. Stock fills the half space below Z zero. The exposed shank has the ball radius. Reach is measured from the center to the cylindrical holder, whose radius is holder and axial span is length. The pivot at the other end of the holder moves in XYZ. B tilts from +Z, then C rotates about +Z.

The planner selects B between 1° and 75° and the closest C winding in ±360°. It rejects near-vertical singularities, ambiguous half-turns, invalid unit vectors, zero-length links, overtravel and stock or clamp interference. With rewind enabled it can retract 40 mm, turn C through a full revolution at 30°/s around the stationary pivot, then re-enter. Intermediate rotate records and the final rewind record subdivide the arc to the same error tolerance. The fixture sweep reserves the entire rewind circle. The default is rejection. A separate opt-in avoid flag allows retries at fixed 45° azimuth increments after a fixture conflict. This changes the supplied orientations while preserving the ball centers. Review the reported azimuth before accepting the change.

Center coordinates and unwrapped B and C are interpolated along each segment. For gauge length G and angular increments in radians the center displacement caused by chordal pivot interpolation is bounded by G (|ΔB| + |ΔC|)² / 8. Subdivision continues until that bound meets tolerance, subject to the 4,096 position budget. The forward check reconstructs each midpoint. The test suite also independently reconstructs 15 interior positions per span. Swept assembly boxes include this error. Conservative checks may reject a clear path.

Each XY sample reports a nominal cut height and an interval obtained from the inscribed and enclosing swept balls. A floor is a protected minimum Z at that sample. Material between samples has no floor guarantee. The head checks use an intact stock plane and admit only spherical-cap engagement. This limits the model to shallow guided cuts. See [guided cuts](guided-strategies.md) for separate planar flank, straight edge and circular backbore cases. Arbitrary changing-axis cavities and automatic avoidance over an arbitrary solid remain unavailable.

## Wrapped curve

Enter the drum radius and developed XYZ points without tool directions. X runs along the cylinder. Y is signed, continuous arc length on the nominal circumference. Z is radial ball-center height above the cylinder. The rotary work axis receives Y divided by radius in radians. The example crosses 180° in the positive direction without reversing. Feed time uses the developed three-coordinate distance and includes the 40 mm plunge and retract. Out-of-range winding is rejected. No wrapped stock sections or work-axis rewind are inferred.

In both modes the first record defines the initial posture. Simulation excludes the journey to that point, controller interpolation modes, physical axis velocity and acceleration limits, drive behavior, spindle dynamics and fixture motion. The separate [two-channel simulation](channel-simulation.md) tracks ownership, timing and transfer.

## Shallow pocket example

Open the [varying tilt pocket](../examples/cam/guide-pocket.json) in Rotary motion. It supplies five alternating passes spaced 1.5 mm apart. Both tilt and azimuth vary while a 3 mm radius ball follows a plane 2.5 mm above the original surface. The center of a pass reaches Z −0.5 mm. Halfway between passes the nominal crest is at Z = 2.5 − √(3² − 0.75²) mm. Compare that value against the reported interval and check the two protected perimeter samples. Changing the center sample's floor to −0.4 mm rejects the job. This example takes explicit guide nodes and checks the requested sections. It does not infer pocket boundaries or guarantee every surface point.
