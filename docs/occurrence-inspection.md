# Occurrence appearance and inspection

In **Assemble**, open **Twin roller carriage** and select **Truck <2>**.
Use command search for **Occurrence appearance**. Set **Display finish** to
**Aluminum** and apply. Only the chosen truck changes color. Choose
**Use source** to remove the override. The four available finishes are
Aluminum, Steel, Brass and Graphite.

Search for **Inspect occurrence** to compare the trucks. Each contains a
14 × 26 × 10 mm steel bolster and two Ø18 × 5 mm brass rollers. Each
report covers three shells and a volume of 3,640 + 810π mm³. The centers
of mass are (−29, 0, 10) mm and (29, 0, 10) mm. The physical material
remains **Mixed** even with a display finish.

## Workflow audit

| Verified behavior | Starting gap and scope | Evidence |
| --- | --- | --- |
| Appearance | The viewport used source material for all copies. A top-level occurrence now has one optional display finish. Suppressed rows keep their slots and overrides. Copies, mirrors, patterns and assembly configurations retain the finish. No per-face shading. | [Pixel check](../tests/component-materials.spec.ts) · [Commands and mirror draft](../ui/occurrence.blood) · [Pattern](../tests/occurrence-appearance.test.ts) |
| Inspection | The assembly totals could not isolate a mated member. Reports now solve the entire mechanism and measure the selected active occurrence, including all its active nested parts. Physical masses use each part's actual density. Mesh bounds are approximate for curved geometry. Overlapping parts count separately. | [Native checks](../kernel/cad/assembly/occurrence_report.blood) · [Analytical comparison](../tests/occurrence-appearance.test.ts) · [Offline commands](../tests/occurrence-appearance.spec.ts) |
| Native project | The v1 reader discarded an occurrence finish. Optional `instances[].appearance` now round-trips on placements, component snapshots and saved assembly configurations. Older v1 files need no migration. Unsupported versions or invalid finish names are rejected. Use the native file to retain this display choice. | [v1 reader](../tests/occurrence-appearance.test.ts) · [Save, reopen, undo and redo](../tests/occurrence-appearance.spec.ts) |
| Agent edits | Placement proposals could not change a display finish. Both `insert` and `instance` now accept `appearance`. Set it to `null` on an existing instance to remove the override. The local agent still requires preview and approval. Invalid edits leave the saved document unchanged. | [Local CLI test double](../tests/agent.spec.ts) |
