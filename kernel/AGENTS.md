CAD, CAM and the gallery share one Blood package (`package.blood`, namespace
`bloodform`). Modeling lives in `cad/`, machining and stock simulation in
`cam/`, and common geometry and formatting in `shared/`. Native regression
tests live alongside the code they cover.

Run `blood guide` for syntax/laws, `blood guide std` for typed stdlib signatures, and `blood guide list` for all topics.
Run `blood check` and `blood test` after edits (both auto-sync disk).

The repository's Blood-only kernel requirement in ../AGENTS.md is mandatory.
No external CAD, CAM or geometry implementation. Other projects are reference only.
