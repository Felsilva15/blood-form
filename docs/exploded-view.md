# Exploded assembly view

Open an assembly with at least two unsuppressed instances. In command search, choose **Exploded view**. Change **Direction** or enter a **Separation** from 0 to 10,000 mm. The preview refits the camera on each valid change. Zero shows the assembled positions.

- **Radial** moves origins away from their mean position. The outermost origin moves by the requested distance and the others move in proportion to their distance from the center. When all origins coincide, the preview uses a World X stack.
- **World X**, **World Y** and **World Z** add the requested distance between each neighboring pair of origins along that axis. Ties follow the instance order in the tree. The mean origin stays in place.

Try the *Tilted spacer stack* gallery project. With 20 mm radial separation, the middle plate stays put and the ends move 20 mm each along the tilted stack. Choose World X to fan the three plates out along X.

The Blood kernel solves the entire mate chain first, including suppressed parents that serve as datums. It then translates each unsuppressed instance in world space, keeping its orientation. Fixed instances participate in the preview. Hiding an instance only changes visibility. Suppression excludes it from spacing. The calculation uses origins, so bodies with overlapping outlines may still touch or intersect. Choose an axis for partially coincident origins.

**Restore assembly**, the close button and Escape return to the original geometry, selection and camera. The preview has no saved feature or undo step. Close it before editing, running a report or exporting. STEP, STL, BOM and placement reports use the assembled positions.
