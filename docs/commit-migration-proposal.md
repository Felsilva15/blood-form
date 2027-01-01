# Proposal for the first 18 commit messages

**Review only.** The current branches retain their original ancestry. Approving
this document does not authorize a force push or a replacement of the default branch.

The default recommendation is to keep the existing IDs and enforce the new
policy from the next commit onward. This avoids invalidating references to released
builds. If every archived subject must conform, the following is the proposed
message mapping in parent order through `f75b972`.

| Original ID | Original subject | Proposed subject |
| --- | --- | --- |
| `d1dfcf858e6b98441c0a69892938dd6142280808` | Initial commit | `chore(repo): initialize the repository` |
| `ed4d5ce3bd13b6d3b59f690594c1a1c2462c97f9` | Publish BloodForm, a parametric CAD workbench built with Blood and BloodUI | `feat(cad): introduce the parametric workbench and solid modeling` |
| `a4faa791db9a8fb7b41f01ec86b61e49ea248277` | Fix viewport mouse navigation and directional box selection | `fix(viewport): repair mouse navigation and directional box selection` |
| `87de11a5a19419866083f3fd5401c5640c5d23b6` | Add the Blood-native CAD gallery and 217 kernel cases | `test(kernel): add the native CAD gallery and 217 regression cases` |
| `859c1c9120917d7cdd7ec8c967a4d4f07966295e` | Add Blood syntax highlighting for GitHub, offline reviews and VS Code | `feat(tooling): highlight Blood syntax in review and editing tools` |
| `9c7e1078cc2c07b86157aa831bc0da814054ae56` | Build and verify BloodForm on main and publish the tested site to Hostinger | `ci: build and verify the published site from main` |
| `4877354f78d6fccaf650c6cb06b6c988c66c9b68` | Stabilize face picking and gallery checks on the deployment runner | `fix(ci): stabilize face picking and gallery checks on the runner` |
| `dc4f8d9fe01e9284123863dc8cf773ef55402c1d` | Add BloodUI Home, editable samples and persistent project tabs | `feat(ui): add Home, editable samples and persistent project tabs` |
| `09fd77e7c0f85bac221843d695331322f081dc53` | Keep live dimension labels clear of the editor when fitting narrow viewports | `fix(ui): keep live dimensions clear of narrow editors` |
| `a23d507d7e797a53113b7cd1ababd1e9aee6bf3c` | Build BloodForm from source on Hostinger and publish the standalone site | `ci: build the standalone site from source on Hostinger` |
| `f0692405498edc2e73727a32a55f74806764ed9a` | Document direct Hostinger deployments from main | `docs: explain direct deployments from main` |
| `5d8bdd10bc1268fd0d481d6cb3f1c632cf26d6ef` | Expand the Blood CAD kernel and expose modeling, drawing and assembly tools in the ribbon | `feat(cad): expand the kernel and expose modeling and drawing tools` |
| `5d0bb9a9e5a766616a76fd355d9da1fc73366c7b` | Add model import, drag and drop, and assembly placement from files | `feat(exchange): import models and place files in assemblies` |
| `8c4c3a95ff9031c41b1ac7de0582558b7911d6a5` | Fix tablet navigation, touch editing and WebGL startup in BloodForm | `fix(ui): restore tablet navigation, touch editing and WebGL startup` |
| `1c65ac8647b3b47bcc194b00f0f7b30e1cef15c1` | Show the BloodForm impeller in rich link previews | `feat(site): show the impeller in link previews` |
| `4720465e97c8596327262b6aed1a8fe0e3d06126` | Add Offset Edge and draggable feature dimensions, and fix middle-button panning | `feat(cad): add edge offsets and draggable dimensions` |
| `1470e735612f7856f319e37980ca15ff89f104e4` | Add G2 and G3 continuity to BloodForm solid fillets | `feat(cad): support G2 and G3 solid fillet continuity` |
| `f75b972dea6de2bb2e4a2ee4c9fec4cbd63d02c2` | Add the Blood CAM kernel and Manufacturing workspace, and fix rounded chamfers | `feat(cam): add manufacturing tools and correct rounded chamfers` |

## Conditions for a later migration

1. Obtain explicit repository-owner approval, a maintenance window and a freeze on merges
   and deployment triggers. Record the actual remote tip again. Stop if it differs
   from the agreed reference inventory.
2. Inventory tags, release links, external consumers, protected refs, active branches,
   open pull requests and signed commits. Keep a verified immutable backup of all refs
   and objects outside the working copy. Preserve the old tip and a documented rollback owner.
3. Rehearse in an isolated mirror, keeping exactly the original trees, authors,
   timestamps, parent relationships, bodies and trailers. Replace the listed subjects
   only. Rewriting the root changes every descendant ID, including compliant commits.
   Original signatures cannot survive changed commit objects. Resolve signing requirements
   before considering publication.
4. Export an old-to-new ID map for the entire graph. Compare every pair of trees and
   mapped parents, run integrity checks, verify the complete subject history including
   the root, and repeat the full build and end-to-end tests. Reject any code change.
5. Present the rehearsal evidence for a separate cutover decision. If authorized,
   coordinate protected references with administrators, require an exact observed-tip
   lease for each changed ref and stop on any divergence. Recreate or retarget
   dependent work in order. Never silently replace release tags.
6. Confirm checks and deployment targets before lifting the freeze. Give collaborators
   the ID map and instructions to preserve unpushed work before refreshing clones.
   If verification fails, restore the approved saved refs under fresh lease checks,
   verify the original trees and notify collaborators before reopening merges.
