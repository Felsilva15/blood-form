# Following a hole through edits

Open **Bridge drill schedule** from the gallery. In **Drawing sheets**, edit **Mounting fit**. **Circular feature** selects column 2, row 2 of **Mounting holes**. The 6.5 mm bore carries an upper tolerance of 0.03 mm and a lower tolerance of 0.01 mm.

Change the machine setup by editing **Mounting holes**. Enter 7 mm for **Diameter**, 86 mm for **X spacing** and 36 mm for **Y spacing**. Accept the edit and export the sheets again.

| Sheet | Expected result |
| --- | --- |
| Mounting fit | The leader moves to the upper-right bore. SVG shows Ø7 +0.03/-0.01. |
| Drill setup | H06 moves to X 99, Y 50 mm from the lower-left corner. Section A retains the blind register recess. |
| Center coordinates | The same bore lies 43 mm right and 18 mm above center, displayed as 1.6929134 and 0.7086614 inches. |

**Diameter** and **Radius** accept one fully visible rim on a direct round cut in a rectangular or circular pattern. Keep **Rim number** at 1. Columns and rows count from 1 along the local X and Y directions. Circular stations count counterclockwise from local +X. Changing the count preserves the chosen indices when they still exist. Table sorting and the displayed hole ID have no effect on the link.

A lost station, a different pattern type, a suppressed cut or an obscured rim prevents export. To repair a link, edit the sheet, choose an available occurrence and save. A failed save leaves the previous sheet intact. Sketch-driven and path patterns, chamfered or drafted cuts and assembly links are unsupported for these patterned callouts.

For a single bore and arc, use **Pivot arm callouts**. Change **Through bore** to 7 mm and **Pivot arm** length to 20 mm. **Bearing fit** should read Ø7 +0.02/-0 and **Return end** should read R10 ±0.05.

The [compiled checks](../tests/drawing-linked.test.ts) measure the exported geometry, hidden walls, title clearance and hatch around the stepped void. The [offline checks](../tests/drawing-linked.spec.ts) use the editable gallery downloads to verify saving, reopening and repairing links.
