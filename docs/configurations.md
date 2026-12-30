# Part and assembly configurations

## Part configurations

Use **Part configurations** in command search (`/`) in Model after accepting or canceling any open edit. Configurations let one feature history describe several sizes of a part.

1. Create a block, a through hole and any other features you want to vary.
2. Open **Part configurations**, enter **Drilled** and choose **Save configuration**.
3. Suppress the hole and change the block width in the inspector. Save this version as **Plain**.
4. Open **Part configurations** and choose **Drilled**. BloodForm restores the original width, enables the hole and rebuilds the part. Choose **Plain** to restore the wider blank.

Each save, update, deletion or application is a single undo step. To update an existing configuration, edit the model and save with the same name. Names ignore case. Editing the current model does not overwrite the stored values. To return to unsaved edits after applying a configuration, use **Undo**.

### What changes

BloodUI records scalar feature dimensions, sketch constraint values, parameter expressions, feature suppression and the part material. Dimensions use the model's internal units, including millimeters for inch entries. A linked extrusion gets its width from the source sketch. Applying a configuration restores saved expressions and lets the Blood kernel resolve them again in history order.

Feature names, operation types, references, sketch vertices, constraint definitions, rail stations and display visibility remain shared. A configuration cannot change the sketch type or switch from a grid to a circular pattern. If a feature no longer supports a saved dimension, the dialog identifies the feature. Update that configuration or undo the change in feature type. A failed rebuild keeps the original document intact.

Try **Adjustable indexing jig** in the gallery. **Short** sets the two constrained lengths to 48 and 24 mm and uses three slots and steel. **Wide** restores the sketch formulas, four slots and aluminum. Each saved sketch value refers to a particular constraint, its position and its numbered vertices. If any of these change, update the configuration before applying it. Configurations saved before support for materials and sketch values leave those fields alone.

### File behavior

The optional v1 `configurations` array holds up to 32 names of at most 64 characters each. Each override links to one feature using its one-based history number. Moving features remaps these links even if names repeat. Deleting a feature removes its entries and drops configurations left empty. Later additions and duplicates keep their current values when applying older configurations.

Configurations travel with the part in autosave and `.bloodform` downloads. The project must fit within the 1,000,000-byte file limit after defaults are restored. A part inserted into an assembly carries the dimensions of its current state.

## Assembly configurations

In **Design → Assemble**, accept or cancel any open edit. Press `/`, choose **Assembly configurations**, enter a name and choose **Save configuration**. Change the assembly, then save under another name. Reopen the command and choose a saved name to apply it. Saving with the same name updates the snapshot. Each save, update, application and deletion takes one undo step.

Try the gallery's **Paired swing stops** project. **Working** sets the input to 30° and the geared stop to 150°. **Service** rotates both stops to 90° and changes the stops from brass to steel. Apply **Working** again to restore the original positions and material.

### What gets restored

- The assembly stores each instance's local position, three rotation angles, fixed and suppressed states, mate type, links, drives and limits. The kernel recalculates world positions, including coupled gears, racks and mirrors. Suppressed instances remain usable as mate references.
- The current part and each embedded component have one saved material per source. All occurrences of the same source share its material. Change Part 1 through the material control. To change an embedded material, open the component in Part Studio, edit its material and use **Update component from tab** in Assemble. Applying a configuration restores the material and keeps the latest geometry.
- Later instances retain their own inputs, so a later child still follows its restored parent. Later component slots keep their materials. Display visibility and camera settings remain independent. Part configurations are separate.

### Changes to the assembly

**Replace component** changes which source an instance uses. A configuration saved for its previous source will ask you to restore the source or save over the configuration. A failed rebuild leaves the current assembly unchanged.

Removing an instance also removes its saved placements and renumbers later references. If an instance anchors a saved mate or drives a saved gear or rack, update or delete that configuration before removing its reference. Removing the last saved placement drops the empty configuration.

The optional v1 `assembly_configurations` array stores up to 32 named configurations independently of part configurations. Each contains the name, Part 1 material, embedded materials in component order and the instances present at capture. The same 64-character name and project size limits apply. Configurations travel with autosave, project tabs and downloaded files.
