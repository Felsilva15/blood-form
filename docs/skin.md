# Interpolated NURBS skins

Use `skinSurface(sections, stations?, degree?)` on the object returned by `startQueries`. It builds one open tensor-product surface in Blood. It accepts 2 to 64 clamped B-spline or rational B-spline curves. Order the curves along the loft and orient each from the same side. Use `reverseSpline(curve, 'u')` to change the correspondence.

```ts
const sections = [0, 1, 2].map(y => ({
  u: { degree: 1, knots: [0, 0, 1, 1] },
  points: [{ x: -2, y, z: y * y }, { x: 2, y, z: y * y }],
}))
const sheet = q.skinSurface(sections, [0, 1, 2])
const middle = q.surface(sheet, 0.5, 1.5).point // (0, 1.5, 2.25)
const step = q.surfaceStep(sheet)
```

- U uses the first curve's interval. Blood maps the other intervals affinely, raises lower degrees and inserts missing knots to form a shared basis. This preserves the section geometry at every parameter.
- V uses the supplied strictly increasing stations. Omit them or pass an empty array for uniform spacing from zero to one. The degree defaults to the smaller of three and the number of sections minus one. Zero also selects this default. Explicit degrees range from one to twelve and must be smaller than the section count.
- The interior V knots are averages of consecutive station parameters. With simple interior knots, a cubic skin has two continuous derivatives in V. A linear skin is piecewise ruled. A section may have its own lower continuity in U.
- Each rational row is normalized by its largest weight in the shared basis. A uniform rescaling of a section's weights leaves the loft unchanged. Blood solves for all homogeneous control coordinates together, checks the entire control row at every station and rejects nonpositive solutions. One common scale can bring the solved weights back into the supported range of 1e-8 to 1e8.

Control points can lie outside the supplied sections. The shape can also overshoot between stations. The constructor rejects ill-conditioned solves, coincident adjacent control rows, singular sampled normals, unsupported knots and nets exceeding 256 U controls or 16,384 total controls. These checks cannot prove global regularity or absence of self-intersections. Input requests use the existing 1 MiB query limit.

The resulting surface supports the usual evaluation, projection, section and tessellation queries. For a regular open patch with four distinct corners that passes the export checks, `surfaceStep` writes one open STEP face with four exact spline edges. It returns `null` when the patch fails the export checks or exceeds their sampling budget. The open surface does not enclose a solid.

The gallery cases **Five-rib canopy**, **Quarter-circle throat** and **Cubic wave strip** show the input sections against the interpolated surfaces.

## Sweeping a profile on one rail

`sweepSurface(profile, spine, xAxis, stations?, degree?)` returns `{ surface, mode }`. Both curves must be clamped. The profile uses local XY coordinates with Z equal to zero. Its origin travels along the spine. The initial local X axis is the projection of the supplied world vector onto the plane perpendicular to the starting tangent. Local Y is the tangent crossed with local X. The vector must have a nonzero projection.

```ts
const profile = {
  u: { degree: 2, knots: [0, 0, 0, 1, 1, 1] },
  points: [{ x: 2, y: 0, z: 0 }, { x: 2, y: 2, z: 0 }, { x: 0, y: 2, z: 0 }],
  weights: [1, Math.SQRT1_2, 1],
}
const spine = {
  u: { degree: 1, knots: [0, 0, 1, 1] },
  points: [{ x: 4, y: 0, z: 0 }, { x: 4, y: 0, z: 15 }],
}
const { surface, mode } = q.sweepSurface(profile, spine, { x: 1, y: 0, z: 0 })
const openFace = q.surfaceStep(surface)
```

Blood returns one of three modes.

| Mode | Construction |
| --- | --- |
| `straight` | Exact translation along collinear, forward-moving rail controls. The original rail degree, knots and parameterization survive. |
| `circular` | Exact rotation around the axis of one circular arc or a chain of matching arcs. The rail must use rational quadratic Bézier spans, equal endpoint weights and the standard tangent-intersection control for each span. Adjacent spans must share an axis, radius and turning direction. |
| `interpolated` | A skin through discrete rotation-minimizing frames along a general smooth spine. Each step transports the frame by the shortest rotation between two consecutive tangents. Blood takes eight substeps per station interval and splits the integration at each internal rail knot. |

The default is 17 uniformly spaced stations on the rail domain. Custom stations must include both endpoints and satisfy the skin limits. Stations and degree affect only interpolated construction. Exact modes preserve the original rail basis.

The interpolated sheet reproduces the transported profile at every station. The frame transport is numerical. Between stations the surface approximates the sweep, without a prescribed error bound. Use more stations to resolve rapid bends. STEP preserves the resulting spline exactly, including any approximation already present in the spline.

The constructor rejects closed spines, general C0 corners, invalid initial frames, sampled vanishing tangents, undersampled sharp turns and circular sections whose control hull reaches the bend axis. Singularities or self-intersections between probes may remain. A closed profile may be evaluated, but the current four-edge STEP exporter requires distinct corners.

The gallery includes **Semicircular return bend** and **Spatial channel sweep**. The latter displays the groups of points where the section radius and orientation are checked.
