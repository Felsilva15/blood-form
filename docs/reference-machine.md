# Reference axis simulation

Open [the linked plate](../examples/cam/reference-plate.bloodform), select Manufacturing, open the setup manager and generate the job. In **Reference machine** export the axis simulation. Use **Verify saved file** to check the same bytes after transport. Version 1 milling jobs require review, complete holders and gauge lengths. The job and CAD must still match. Reports always say physical use is unqualified.

BF-XYZ-1 is a fictional fixed Cartesian frame. Travel is −50 to 450 mm in X, −50 to 350 mm in Y and −125 to 250 mm at the spindle face in Z. The absolute work offset translates tool tips into the machine frame. Gauge length is holder length plus stickout. Feed is in mm/min with a ceiling of 12,000. The head is a radius 25 mm cylinder extending 75 mm above the spindle face. Exchange retracts vertically from clearance to gauge Z 250, loads a tool and lowers vertically at the same XY. The check reserves the exchange column against clamps. It does not model a tool magazine, enclosure, acceleration, servo error, spindle drive or retention.

The inert UTF-8 .bfsim file has one parenthesized record per LF-terminated line. The writer serializes the revision, fixed mode, origin, park/load/lower transitions, ordered gauge moves and an end marker. The independent reader reconstructs tip positions, checks state, travel, spindle clearance, motion and feed against regenerated Blood results and rejects unsupported records. The reader rechecks the reconstructed cutter and holder sweeps and requires byte-for-byte identity with the reviewed serialization. Axis drift over 0.0000001 mm is rejected. Revision checks detect accidental mismatch. They provide no authentication.

## Save the verification record

After **Verify saved file** accepts the bytes you selected, use **Save verification record**. Keep this JSON next to the file and its setup review. The record contains the byte count, BLAKE3 digest, setup revision, simulated profile, writer and interpreter versions, event and tool load counts, maximum measured drift and acceptance limit. A new file selection clears the previous result. Failed verification produces no record.

The record is unsigned and can be edited. Reopen the associated setup and verify the actual file to reproduce it. The controller stays unassigned and `qualified` stays false. The workbench accepts no receipt as proof of qualification.

## Physical qualification remains closed

A generic post can inform a future review. The responsible owner must supply a specific machine and control build, enabled options, exact frame tree, offsets and tooling, fixed bodies, operating limits, documented control semantics and approved cases. A separate review must record versioned interpreter and post evidence, exact serialized file tests, independent inspection, restrictions, sign-off and rollback. Any change invalidates that decision until repeated. There is no transfer or execution command.
