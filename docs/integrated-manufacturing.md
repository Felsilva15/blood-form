# Manufacturing in the part viewport

**Simulation only.** Use this workflow for design review. It produces no machine program. A successful replay checks the modeled inputs. Physical workholding, machine bodies, controller behavior and prove-out remain outside this workflow.

## Try the linked plate

1. Open [the linked plate](../examples/cam/linked-plate.bloodform), switch to **Manufacturing** and select **Tray** in the job tree. The setup inspector opens alongside the part. The active profile and stock axes appear over the model. Orbit or zoom with the usual view controls. **Show or hide overlay** clears the drawing without changing the job.
2. Select a supported pocket or hole from the model or tree. A compatible pick changes the current target. A different type can add a new operation. Check its tool and parameters. **Add boundary finish** appends a finish to a linked pocket. Choose direction and a one-based start vertex in the inspector. The kernel uses a zero-based start in JSON. Directed finishes require a single supported convex boundary without leads. The green profile shows source order. The orange arrow shows the generated finish direction.
3. Choose **Generate job**. Inspect motion and material separately with the preview display selector. Step or scrub through moves and use the event list. The main viewport follows preview position where a model frame is available. **Resize review** changes the inspector size on wide screens.
4. Choose **Verify replay**. A second instance of the same Blood kernel runs in a worker. It compares the motion with the canonical plan and recomputes stock. **Stop verification** discards the run and leaves it incomplete. Review warnings and coverage before **Acknowledge review**. The acknowledgment applies to the matching simulation revision only.
5. Choose **Save setup**, then save the project. Reopen the file and select an operation. **Replay saved path** checks the locally cached motion against the current job before display. Use **Generate job** when the cache is unavailable or the inputs changed. Transfer full review packets separately for use in another browser.

**Download diagnostics** saves the current verification state and coverage or a blocked contact event. For fixture or holder contact, **Locate move** centers the failed segment endpoint when an aligned frame exists. Coordinates are stock-local millimeters. The endpoint can differ from the first point of contact. A blocked plan supplies no partial toolpath. Other validation errors can have no move location.

## What persists

- A project keeps the active setup in `manufacturing` and up to 15 others in `otherSetups`. The combined project still has a 1 MB limit. The selected operation, setup label, placement, workholding, tool settings and ordered cuts travel with it. Removing or switching a setup is an undoable document change. Older readers may reject extended records.
- A saved linked operation keeps both the feature name and an identity. Existing name-only jobs acquire pins on save. Deletion, duplication, rename or replacement can require a new selection. A highlighted same-name replacement needs **Rebind to this feature**. Check the proposed geometry before accepting. A feature identity cannot disambiguate arbitrary subfaces of a changed solid.
- Each operation has a dependency key covering the typed part history, setup inputs, preceding operations and effective tools. Editing an earlier cut invalidates its dependent suffix. Whole-part changes conservatively invalidate all operations. An input match alone grants no review or machine approval.
- Each setup retains up to eight history summaries. The project contains counts and revision keys. A browser-local IndexedDB cache holds up to 16 recent paths across projects. Private mode, browser data deletion, quota limits or moving the HTML file can make a path unavailable. Review packets are the portable option. Imported evidence stays separate from the current job.

## Setups and stock

Use **+ Setup** for independent stock. Manual milling stock can be displayed with its local top facing any of six orthogonal directions. The anchor locates stock zero in design coordinates. Travel checks still use the separate translated machine origin. Linked targets own their plate frame. The overlay is withheld when the kernel cannot recover that frame.

Use **Continue stock** after saving a checked parent. The child replays the whole source sequence and appends new cuts in the same frame. Change the inherited prefix, stock, fixture, frame or source job and the continuation needs to be recreated. Remove dependents before their source. This workflow does not transfer remaining stock across a physical flip, new clamping arrangement or arbitrary orientation. The other specialty studies remain separate.

## STEP fidelity

**Model → Manage → STEP fidelity** inventories surface records in the bytes offered for download. It cannot infer design tolerance or a deviation bound from record counts. Run the independent test from the repository root after compiling the kernel.

```sh
node scripts/fidelity.ts
python scripts/check-fidelity.py
```

The reader uses a separate Python environment with `cadquery-ocp-novtk==8.0.1.2.0` for verification only. To add the private 45-feature regression model, pass its local `.bloodform` path to the Node command. Test files remain under the ignored `.tools/fidelity` directory. The Python reader checks for a valid single solid and expected bounds within 0.001 mm. It measures one-way distances from analytic sample points to the imported shell. The maxima below are sampled values. They do not bound the entire surface.

| Test solid | Reopened surfaces | Samples | Largest measured deviation | 0.001 mm target |
| --- | --- | ---: | ---: | --- |
| Ø20 × 12 mm cylinder | 2 cylinders, 2 planes | 32 | 0 mm | Within |
| R2 G1 rim | 2 cylinders, 2 tori, 2 planes | 160 | < 0.000001 mm | Within |
| R2 G2 rim | 2,178 planes | 160 | 0.006204 mm | Outside |
| R2 G3 rim | 2,178 planes | 160 | 0.006211 mm | Outside |

The Meridian CAD regression reopened with 7,217 planar faces. Its envelope ran from (−216, −62, 0) to (215, 58, 46) mm. The source volume was 754,838.433214 mm³. These figures describe the model as a whole.

### Meridian Seat 1 L1

The model references side face 13 of Mounting flange 1. The regression checks the Blood face frame and both −13 mm offsets. The independent reader then inspects the reopened STEP edges near the expected feature. It checks that each ring is a single connected loop and evaluates radial extrema along every straight segment, including interior points.

| Ring | Segments | Maximum radial error | 0.001 mm test threshold |
| --- | ---: | ---: | --- |
| Ø9 seat entrance | 128 | 0.00135532 mm | Outside |
| Ø9 seat shoulder | 135 | 0.00135532 mm | Outside |
| Ø5 bore entrance | 128 | 0.00075295 mm | Within |
| Ø5 bore floor | 128 | 0.00075295 mm | Within |

Ring planes agree with a 3 mm seat depth and 9 mm total depth in the CAD frame. These are radial errors at four boundaries. They leave the intervening wall surfaces unverified. The 0.001 mm threshold is a diagnostic choice. The handoff supplies no drawing tolerance for the hole. No machine coordinates or correspondence to the other flange sampled in Mastercam are inferred.

The separate Mastercam study remains partial and unsuitable for production. No NC was posted.
