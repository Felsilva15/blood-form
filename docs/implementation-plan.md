# BloodForm implementation plan

The goal is to reproduce the documented CAD workflows in original Blood while preserving the current workbench. Start with a recoverable baseline, finish the drawing tools already under development, then tackle model identity and geometry. These foundations determine whether downstream features, assemblies and exports survive an edit.

The [workflow checklist](workflows.md) separates workbench evidence from open limits. The restored baseline passed 778 kernel, 179 BloodUI and 1,714 host checks. Of 425 offline checks, 424 passed together. The remaining agent transport check passed in isolation. The first combined drawing and robot build passed all 805 kernel, 184 BloodUI, 1,720 host and 432 browser checks.

## 1. Protect the work and measure coverage

- [x] Save a private, restorable snapshot of the local changes, including untracked source and tests. Preserve the unfinished drawing and robot export work separately. Exclude credentials, caches and installed dependencies. Verify that the snapshot restores in an isolated directory.
- [x] Preserve the verified example archives outside the build output before rebuilding. Record the compiler, source revision, local diff, test results and file checksums.
- [x] Run `pnpm verify` in the restored copy. Compare the gallery report and reopen the saved projects. Keep the existing checkout and running development server untouched during verification.
- [x] Expand [feature coverage](coverage.md) into a [checklist of observable workflows](workflows.md). Record the input, action, expected output, supported limits, workbench command, gallery case and automated check for each. Record [commands and selection states](search-inventory.csv) separately from workflow results.

The [verified gallery baseline](kernel-status.md#verification-snapshot-for-443-cases) contains 337 solids, 60 open faces, 10 inspection surfaces and 36 expected rejections. There are 307 editable projects, including 42 assemblies. Preserve these cases by name. A refusal only passes when the test expects that specific failure. Review any changed outcome individually.

Use **Verified** for a tested end-to-end workflow, **Partial** for a limited subset, **Prototype** for isolated or kernel-only work, **Missing** for absent behavior and **Unverified** for an untested claim. Track enhancements separately from confirmed gaps. The gallery count measures regression coverage.

## 2. Finish drawings first

The combined drawing build includes reusable templates. The [drawing checklist](workflows.md#drawings) records supported limits and examples.

| Work item | Verification | Acceptance test |
| --- | --- | --- |
| Reusable sheet templates | [Template tests](../tests/drawing-templates.spec.ts) | Save a setup in one project, apply it to another and undo it. Reject invalid feature references, duplicate names and failed fits without changing the destination. |
| PDF, SVG, PNG and print | [Offline exports and print](../tests/drawing-plot.spec.ts) | Connect command search to the compiled kernel. Export **Slide rail drawing set** as two ordered PDF pages on A3 and Letter. Export each sheet as SVG and PNG. Verify a 40 mm edge measures 20 mm at half scale in the vector files and 120 pixels at six pixels per millimeter. Check print preview at actual size. |
| Auxiliary and flat-pattern views | [Scale and projection](../tests/drawing-plot.test.ts) | Rotate an inclined view by 90° and check its dimensions. Compare **Slotted Z bracket** and **Refolded latch carrier** against their developed DXFs, including openings, bend directions and allowances. |
| Assembly balloons and parts lists | [Balloon assignments](../kernel/cad/drawings/plot_bom_tests.blood) | In **Twin bushing section**, match each numbered leader to a visible occurrence and table row. Repeat after suppression and a placement edit. Reject ambiguous or overcrowded layouts. |
| Linked annotations | [Linked sheets](../tests/drawing-linked.spec.ts) and [placement](../tests/drawing-pack.spec.ts) | Extend dimensions and view placement. Regenerate **Pivot arm callouts** and **Bridge drill schedule** after edits. Verify tolerance text, hole locations, hidden lines, hatch voids and title-block clearance. |

The first deliverable is a reusable template and a correctly scaled multi-page PDF from a reopened project. Existing [DXF workflows](drawing.md) must produce the same geometry. A failed page must leave no incomplete download. Keep the existing ribbon, panels and shortcuts unchanged. Use command search for additional actions.

## 3. Make model edits reliable across bodies

- [x] Support multiple closed regions and inner loops in a sketch. Test a plate with two holes, overlapping contours, a collapsed loop and an underconstrained profile.
- [x] Give each editable body a persistent identity. Add explicit targets for create, join, cut and intersect. Preserve references through rollback, reordering, suppression, undo and reload. Migrate existing single-part files without changing their geometry.
- [x] Carry identity through patterns, mirrors, component creation, parameters, configurations and downstream drawings. Report broken references before committing a change.
- [x] Extend constraint solving, unit handling and linked sketches. Verify conflicting constraints and cyclic parameter dependencies leave the last valid model intact.

**[Exit test](workflows.md#modeling-and-regeneration).** Build two bodies from one sketch, cut only the second, resize the first, reorder an independent feature and reopen the project. Verify each body's volume and references separately. Repeat the [Extrude regressions](../tests/editor.spec.ts) with a just-finished sketch, a deselected sketch and a face.

## 4. Complete geometry and fabrication workflows

See [geometry and fabrication](workflows.md#geometry-and-fabrication) for the commands, editable cases, supported profiles and automated checks.

| Area | Scope | Acceptance test |
| --- | --- | --- |
| Solid modeling | Extend edge finishes, shell, draft, direct edits, sweep and loft beyond the current restricted profiles. | Check near-tangent cases, short edges and thin walls. Compare volume, topology and rollback after a failed edit. |
| Surfaces | Trim arbitrary boundaries, join compatible trimmed patches and close them into solids. | Measure seam gaps and continuity. Reject singular or self-intersecting patches. Reopen the exported model independently. |
| Sheet metal | Add bend reliefs, openings across bends and recognition of folded stock. | Unfold, edit, refold and unfold again. Compare cut positions, bend lengths, stock thickness and bend-table entries. |
| Weldments and molded parts | Extend member coping, joint details and rule-driven housing features. | Compare cut lists to individual blanks. Resize a housing and check boss, rib, latch and wall clearances. |

Start each operation with a failing geometric test and an independently calculated expected result. Link its gallery case to the corresponding [kernel coverage entry](kernel-status.md).

## 5. Complete assemblies and exchange

See [assemblies and exchange](workflows.md#assemblies-and-exchange) for supported motions, file limits and explicit refusals.

- [x] Preserve component links across sessions and handle changed or missing sources explicitly. Test **Linked jack fixture** after editing the source, closing it and reopening the assembly.
- [x] Extend joint solving and collision checks beyond supported linkages and discrete samples. Verify a closed mechanism through its travel and a narrow obstruction between sample positions.
- [x] Implement URDF export from solved placements. Begin with fixed, revolute and sliding joints. Check transforms, axes, units, limits and mesh references in an independent reader. Refuse unsupported mechanisms explicitly. Recheck 3MF files when changing the shared ZIP writer.
- [x] Extend STEP placement, body and component metadata, trimmed boundaries, IGES surfaces and mesh exchange. Verify names, transforms, topology and physical measurements after round trips. Keep the three known ambiguous mesh cases explicit until their contacts can be resolved correctly.
- [x] Audit remaining behaviors such as appearance overrides, inspection tools, automation, native file compatibility and selected-body export. Give each confirmed gap its own test and milestone before declaring coverage complete.

## 6. Verify every milestone

Follow [the project rules](../AGENTS.md). Keep geometry, model evaluation and file conversion in `kernel/`. Put interaction state, commands and forms in BloodUI under `ui/`. Limit browser code to input, rendering, storage and transport. Use external readers only for independent checks.

1. Run focused native tests and the compiled WebAssembly path. Exercise valid, invalid and degenerate inputs.
2. Test the workbench offline, including edit, cancel, undo, redo, save and reopen where applicable. Add an editable Blood gallery example for each new modeling workflow.
3. Run `pnpm verify`. Check the gallery and exported files independently. Compare Model, Assemble, Home and Extrude at 1366 × 850 and 2312 × 1315 against the baseline.
4. Update the coverage checklist with evidence and remaining limits. Keep the work local until publication is requested.

**Parallel work.** After the baseline is safe, separate drawing integration, model identity, assembly export and regression testing into isolated workspaces. Assign one integrator to shared project schemas, command dispatch and gallery registration. Merge in dependency order and rerun the checks on the combined source.

**Completion rule.** Every confirmed target workflow must be verified in the workbench with its documented behavior and limits. Any partial, missing or unverified target keeps the overall rewrite open.
