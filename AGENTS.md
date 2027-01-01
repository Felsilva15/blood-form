# BloodForm engineering requirements

Both the CAD/CAM kernel and the workbench UI must be written in Blood and compiled
from source with the Blood compiler. Neither package may be replaced by a host-side
implementation. These requirements remain in force unless the project
owner explicitly changes or withdraws them.

## CAD and CAM kernel

Implement and maintain the entire kernel in original Blood source under
`kernel/`. This requirement applies to every build, preview, export, agent
operation, fallback, and test that exercises the production code path.

The kernel must evaluate all new geometry and make all geometric decisions.
Its responsibilities include geometric primitives, intersections, Boolean
operations, topology, sketch and constraint solving, curve and surface
evaluation, feature evaluation, tessellation, mass properties, and CAD format
conversion. CAM responsibilities include deriving machining targets from CAD
history, generating toolpaths, simulating stock removal, checking fixture
clearance and machine travel, and generating and verifying motion previews.

### Implementation restrictions

- External projects may be downloaded for reference only. Keep their source
  code outside the project. Never copy, port, vendor, link, call, or package another
  project's implementation as part of the kernel.
- Do not use external geometry engines, native libraries, web services,
  subprocesses, implementations in other languages, or precompiled third-party
  kernels to perform kernel operations.
- Do not bypass these restrictions through a foreign function interface (FFI)
  or by performing modeling operations in the renderer.
- Report unsupported operations as unavailable until their Blood
  implementations are complete.
- Use external file readers only for independent verification. Never include
  them in the application's modeling path.

### Verification

- Before implementing a geometric operation, write a test that demonstrates
  the expected behavior and confirm that it fails.
- Build the kernel from source, run the kernel policy check, and test the
  resulting compiled module.
- Test how the kernel handles invalid inputs and degenerate geometry. Check
  exported models for invalid or degenerate topology.
- Never weaken the kernel policy or substitute a dependency to make a test pass.

## Workbench UI

Implement workbench components, interaction modes, forms, commands, navigation,
and state-dependent presentation in `ui/*.blood`. Use the BloodUI registry
components in `ui/src/`. BloodUI is a workbench-only dependency. All other
external projects remain reference material only.

## Application shell and host integration

- The application shell may handle user input, document storage, UI integration,
  display projection, picking, graphics, and data transport. Treat display
  meshes as read-only.
- The web host may connect the workbench to DOM events, styles, icons, browser
  APIs, file transport, and viewport rendering.
- The optional local CLI agent may propose only declarative feature edits.
  The Blood kernel must evaluate all resulting geometry.

## Mandatory commit format

Every commit must follow [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/).
Use a type, optional scope, optional breaking marker, a colon and space, then a meaningful
description. Use `feat` for a feature, `fix` for a fix and `!` or a `BREAKING CHANGE`
footer for breaking changes. Separate the body and footer sections with blank lines.
This applies to generated commits, reverts, merges, squashes and amendments as well.

Enable the tracked hook with `git config --local core.hooksPath .githooks` in a new
clone after checking for existing custom hooks. Do not bypass commit validation.
Run `node scripts/check-commits.mjs --range <base> HEAD` for the entire proposed history
before pushing. Keep the PR title suitable for the squash commit. Use the
[commit skill](.agents/skills/conventional-commits/SKILL.md) when composing or repairing commits.
