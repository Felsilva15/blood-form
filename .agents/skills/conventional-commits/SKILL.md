---
name: conventional-commits
description: Compose, check and repair Git commits and squash titles under Conventional Commits 1.0.0. Use for commit creation, PR preparation, history cleanup or commit policy enforcement.
---

# Conventional commits

Read the active repository rules and inspect the staged patch and target branch.
Apply [Conventional Commits 1.0.0](https://www.conventionalcommits.org/en/v1.0.0/).
Use `feat` when adding a capability, `fix` for a correction and a descriptive type
such as `docs`, `test`, `refactor` or `ci` for other work. Split unrelated changes.

Write a concise subject such as `feat(cam): save operation tooling` or
`fix(ui): clear stale stock previews`. An optional parenthesized scope identifies
the affected subsystem. For an incompatible change put `!` immediately before
the colon or use an uppercase `BREAKING CHANGE: ...` footer. Explain migration.
Leave a blank line before a body and before a footer block.

For BloodForm, use the tracked `.githooks/commit-msg` and
`node scripts/check-commits.mjs --range <base> HEAD`. Validate all commits between
the actual PR base and head, even in a stacked branch. Use a conventional PR title
for a possible squash. Confirm that generated merge or revert subjects comply too.
Do not bypass a hook. For other repositories use their own checks.

For an authorized repair, record the old tip, compare tree IDs after changing
messages and update affected descendant branches in order. Verify that only
intended commits changed. Avoid rewriting published history without specific
authorization. If updating an authorized remote branch, use an explicit
`--force-with-lease=refs/heads/<branch>:<observed-tip>` and stop on divergence.
Creating this skill grants no permission to commit, rewrite or publish.
