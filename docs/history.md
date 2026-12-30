# Editing several features

In Model, press **/** and search for **Copy features**, **Paste features** or **Move features**. The dialog starts with the selected rows. Choose **Include** or **Skip** next to each step. Selection order does not change the build order.

## Copy and paste

Copy keeps a snapshot until the next copy or a page reload. It leaves the project and undo stack alone. Switch Part Studio tabs if needed. **Paste features** appends the copies as a single undo step. You can put them into a named folder and translate free sketches and primitives in world X, Y and Z in millimeters. A linked extrusion follows its copied profile. For geometry driven by other references, use zero translation. Expressions that set a coordinate prevent moving it directly.

Try **Twin bearing saddles** in the gallery. Each saddle has its own sketch, extrusion and pocket. The right saddle is a copy shifted 52 mm along X. Change its pocket depth to check that the left pocket stays unchanged.

- A link between two copied rows follows the new row numbers. A reference outside the copy is reusable only in an unchanged prefix of the same open tab. In a different tab include the referenced steps and any parameter definitions they need.
- A copied declaration keeps its name when available. If the part already defines that name, a suffix such as `_copy` or `_copy2` distinguishes the new variable. Expressions and equation curves use the matching copy. Unit names and the independent curve parameter retain their meaning.
- Components, drawing sheets and named configurations stay with the original part. The copied features use the current values. Paste keeps the original feature labels, so use the step numbers when labels repeat.

## Move features

Choose a stationary step under **Place after**, or choose **Start of history**. All included steps move together. An empty folder field preserves the original folders. Drawing dimensions and configuration overrides follow the moved steps. The editor checks the new order and rebuilds the whole result before recording it. If a source would end up after its use, the dialog stays open for correction.

In **Keyed register bed**, the window cut was moved from the end to immediately after the bed. Both extrusions still refer to the correct sketches. The order of Boolean operations matters. Check the rebuilt part before saving, especially when moving a cut past another solid.
## Play history

Search for **Play history** to see each step in order in the rollback inspector. Pause, drag the existing history slider or click a feature to stop on that step. Resume from there or replay from the beginning at the last step. **Roll to start** opens the same inspector at zero without playing. **Esc** returns to the complete model. Previewing does not change the saved project or its undo stack.
Search for **Compute all** to rebuild the current part and see the number of errors and inactive steps. During rollback it rebuilds only the visible prefix. The total includes later and suppressed rows. Neither contributes to the error count.

## Body targets

In Model, press **/** and choose **Body targets**. The list shows the faceted volume of each active body in cubic millimeters. Curved faces can produce a slightly different result from analytic measurements.

- Choose a sketch as **Source** to append an extrusion. Set **Depth** and **Start offset** in millimeters. **Add material** with **New body** starts a separate body. Select an earlier body to join material to it. **Cut**, **Through cut** and **Intersect** use only the chosen body. Through cuts span its full thickness.
- Choose an existing solid feature to change its target while keeping its dimensions and operation. You can assign targets to primitive solids, profile operations, transforms and Combine steps. A target must precede the step. Suppressing a creator makes the dependent steps inactive. Retarget or remove them before deleting the creator.
- **Default body** holds the original unscoped feature history. Opening an existing part preserves that history and its measurements. New body numbers belong to this part and survive renaming, reordering, undo and file reload. Copying a creator and its dependent steps together assigns a fresh number to the copy.
- A body can include several patterned pieces. Separate bodies must have positive clearance. The workbench rejects overlapping, touching or enclosed solid material across body boundaries. Shell, sheet and face-edit operations do not have a target selector. Use the editable project file to retain body identifiers.

Try **Selective tooling plates** in the gallery. Both extrusions reference **Plate outline**. The slot passes through body 70 alone. The lower plate starts at 4,800 mm³ and the upper plate at 4,608 mm³. Set **Lower plate** depth to 8 mm and move it after **Upper slot**. Save and reopen the part. Check that body 30 now measures 6,400 mm³ and body 70 still measures 4,608 mm³.

## Independent copies

Start with a named solid in **Body targets**. Select its creator or a step that edits it. Use **Linear body pattern** to add up to 32 bodies at a signed pitch along X, Y or Z. **Mirror body copies** reflects one named body about a plane with the chosen normal and offset. A copy can drive a subsequent mirror or pattern. The part still has a limit of 128 history steps.

Each new row gets a distinct number. It reads the source as it existed immediately before that row. Editing an earlier cut updates the copies. A cut added later can target just one of them. A hidden source makes dependent copies inactive until the source returns. The editor reserves their numbers and rejects references to a later or missing body. Touching and overlapping copies fail before the undo history changes.

Open **Mirrored locator set** to compare the three bodies. The original has a slot, the mirrored locator has two slots and the back copy has one. Increasing **Blank** depth from 6 to 9 mm changes their volumes from 528, 504 and 528 mm³ to 792, 756 and 792 mm³. Inspect the values with **Body targets**. A conventional pattern on an existing body still shares that body's number.
