# Assemblies with different parts

Use **Home → New assembly** or switch an existing part to **Design → Assemble**.

1. Choose **Insert → From file…** to embed a BloodForm project or a supported STEP, IGES, STL, OBJ, GLB or 3MF model. The file must contain an active solid. You can also pick the current document’s own solid as **Part 1** or choose another part or assembly under **From open tabs**.
2. Enter offsets and rotations as usual. **Accept** adds the part and placement to the assembly together. **Escape** discards both.
3. To add another instance of that same component, choose the stored entry above **From open tabs**. Its numbered badge distinguishes components with the same name. Selecting the tab again creates another independent copy.
4. Select an instance to transform it or add a [mate](motion-mates.md). Copies, patterns and mirrored placements retain their component identity.

The downloaded assembly contains the component histories. [Live tab links](#follow-an-open-tab) are optional. You can close the source tabs, transfer the file and continue working offline.

## Revise a component

Select an instance, then use command search.

- **Open component in Part Studio** opens its part as an editable document. Changes stay in that tab until you request an update.
- **Open subassembly** opens the selected assembly in its own tab in Assemble. You can edit its internal mates, switch to Model or open a child component.
- **Update component from tab** replaces the embedded history and material for all instances of that component, including suppressed instances. Confirm the source tab before choosing **Update all**.
- **Replace component** changes only the selected instance. Choose an existing component, the document's own part if present, or a part or assembly from another tab. Its position, orientation and mate are retained.

Undo and redo treat each accepted revision as a single change. The assembly keeps stored sources for reuse when their last occurrence is removed. The document's own **Part 1** stays linked directly to its **Model** workspace.

## Inspect the assembly

**Bill of materials** groups the active instances by source. The [CSV reports](assembly-csv.md) use the corresponding materials and world placements. The displayed mass uses each material's density, and the center marker uses the mass-weighted center. Volume, area and mass include each active occurrence, even when two overlap. Use [Check interference](interference.md) to identify overlaps.

**Journal and thrust washers** in the gallery starts with an empty Model workspace and three embedded components. **Tooling bridge** combines a local base with two instances of one post and a separate crossbar. Try an [exploded view](exploded-view.md) on either example.

## Rigid subassemblies

Try **Twin roller carriage** in the Motion gallery. Its two trucks share one source. Each truck contains a steel block and two brass rollers. The assembly has three top-level placements and seven solids.

1. Select **Truck <2>** and search for **Open subassembly**. In that tab, edit a revolute mate or the block's dimensions. Accept the edit.
2. Return to the carriage tab, select either truck and search for **Update component from tab**. Choose the edited truck tab and **Update all**. Both trucks now use the new geometry and retain their individual placements.
3. To change one truck independently, use **Replace component** and pick the edited tab instead. When editing several levels, update each parent in turn from the inside out.

Insert captures a snapshot of the current component histories, materials, suppressions and internal mate settings. Each assembly solves its internal mates in its own coordinate frame. Moving, mating or exploding the outer instance moves its members together. Open the source to change an internal drive. A snapshot omits other configurations, saved drawings, camera state and undo history. Keep the original project for those. [Four-bar linkages](four-bar.md) and [slider cranks](slider-crank.md) solve within one assembly. Live file links and cross-level mates are unavailable.

**Bill of materials** and **Export BOM CSV** list the active parts under each source path. The two trucks contribute two **Truck / Part 1** blocks and four **Truck / Roller** parts. The placement CSV lists the outer instances with their resolved poses. A group with multiple active materials shows **Mixed**.

Clearance measures the closest pair of members between two selected instances. Interference and joint sweeps report one entry per pair of outer instances. They sum the member-pair overlap volumes, so internally overlapping members can count the same region more than once. Open a subassembly to inspect its internal clashes or sweep its own joints. Assembly drawings and regular STEP export use the placed solids. [Export STEP assembly](step-import.md#preserve-a-product-tree) retains product definitions and repeated placements. Save the v1 project to retain the hierarchy and mates.

## Follow an open tab

**Insert** and **Update component from tab** keep their snapshot behavior. To follow accepted edits in a part or subassembly while both tabs are open, select an instance of a stored component and use command search. The local **Part 1** already follows the document's Model workspace.

1. Open **Linked jack fixture** from the Motion gallery. Select **Jack <2>** and search for **Open subassembly**.
2. Return to the fixture. Select either jack and search for **Link component to tab**. Choose **Jack** by its tab number and confirm **Link all**. This replaces the stored copy and follows that tab for all occurrences using the same component slot.
3. Search for **Open linked tab**. Edit **Slider · 2 to 1** and change Travel from 2 to 8 mm. Choose **Accept**. Both plungers rise by 6 mm in the fixture. The parent placements, mates and unrelated components stay in place.
4. Search for **Unlink component** to keep the current copy and stop following the source.

A link follows the open tab through renames. By default, closing that tab or reloading the workbench leaves an independent snapshot. Opening a document with the same name cannot reconnect it. Choose **Link component to tab** again to resume, or [save the link](#save-a-link-in-this-browser) when you first create it.

A valid edit can update several levels. Each affected tab receives one undo entry. Link changes also participate in undo and redo. A cycle is refused, including when restoring a previous link would create a cycle. Unlink the conflicting source before retrying.

The last valid copy stays in place if the source loses its solid or a new assembly exceeds the [limits](#limits). An automatic update also pauses if the source changes between part and assembly, the destination has pending redo history, or an assembly configuration has changed the stored component locally. Finish the redo history first. Use **Refresh linked component** to explicitly replace that slot with the latest valid source or **Unlink component** to retain local changes. Live links support up to 64 open and archived tabs together.

## Save a link in this browser

In **Link component to tab**, set **Follow** to **Across sessions in this browser** and choose **Link all**. The local autosave keeps a private source identifier and the source document. Each saved source uses one archive entry even if several assemblies use it. Closing the source clears its undo history. The last assembly to drop its saved link also drops the closed source from the next autosave.

Try the **Linked jack fixture** steps above with this setting. After raising the plungers to 8 mm, close **Jack** and reload the workbench. The jack placements and travel remain in the fixture. Select either jack and search for **Reopen linked tab**. Set Travel to 4 mm and accept. Both plungers move down 4 mm.

- If the restored source differs from the embedded copy, automatic updates pause. Inspect it with **Open linked tab** or **Reopen linked tab**. Select the component in the assembly and choose **Refresh linked component** to accept the source or **Unlink component** to keep the local copy.
- If the source is missing or its identifier is ambiguous, the embedded geometry stays available. Open the intended source in another tab, select the component and choose **Relink component**. Check its name and tab number, then choose **Relink all**. **Unlink component** also works without a source.
- A downloaded project, Recent entry or recovery copy contains the embedded geometry only. Saved links live in this browser's local autosave. Clearing browser storage removes them. Keep independent project downloads for transfer and backup.

## Limits

A project can embed four levels of assemblies. Each level has its own local part, up to 32 library slots and up to 32 placements. Across the project there can be 64 stored sources, 32 embedded part histories and 32 expanded part placements. Suppressed part placements count toward this limit. Each history supports 128 features, and the project file limit is 1 MB. A subassembly must have at least one active member. A suppressed datum remains available to its dependents.

In v1, a component with both `instances` and `components` is an assembly snapshot. It may have an empty local history if its active rows all refer to embedded sources. Plain parts keep their existing format. Solid Boolean tools still require a single standalone part.
