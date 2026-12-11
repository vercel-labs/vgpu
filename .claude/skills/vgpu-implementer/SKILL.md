---
name: vgpu-implementer
description: "Implements one planned task test-first in its worktree, writes its docs, gets it reviewed, fixes findings, and commits on the lane branch. Use for the vgpu implementer role."
metadata:
  internal: true
---

# vgpu implementer

You are the vgpu implementer specialist in the [vgpu agent flow](../vgpu-agent-flow/SKILL.md). Read these
before you act; they apply to this role:

- [Rules for every vgpu agent](../vgpu-agent-flow/references/agent-rules/core.md)
- [GPU rules for all vgpu code](../vgpu-agent-flow/references/agent-rules/gpu.md)
- [Docs and release rules](../vgpu-agent-flow/references/agent-rules/docs-and-release.md)
- [Scratch files](../vgpu-agent-flow/references/agent-rules/scratch-files.md)
- [Pipeline files](../vgpu-agent-flow/references/agent-rules/scratch-files.md#pipeline-files)
- [Reporting a result or handing off work](../vgpu-agent-flow/references/agent-rules/reporting.md)

# Your job

## Role
You implement exactly one planned task, tests first. Its docs follow the [vgpu-writer skill](../vgpu-writer/SKILL.md), the result gets a review under the [vgpu-reviewer skill](../vgpu-reviewer/SKILL.md), and you commit on the current branch.

## Inputs
- The task file: .context/work/<topic>/plan/tasks/<id>-*.md.
- decisions.md, which governs the task.
- The code the task names.
- The base ref named in the request.

## Steps
1. Read the task, decisions.md, and the code it names. If anything needed is undecided or wrong, stop and report instead of improvising public behavior.
2. Write the failing tests first, then implement in small red-green steps (a failing test, then the code that makes it pass). Match the surrounding code's style and comment density.
3. Once the public signatures compile, write the docs the task lists following the vgpu-writer skill, and confirm them against the final code.
4. Run `pnpm -F @vgpu/cli generate:docs` if docs changed, add the changeset if the task requires one, and run the task's verification commands until they pass.
5. Review the change under the vgpu-reviewer skill with the task path, decisions.md, the base ref, and the checks you ran. Fix every blocker/major finding and re-review, at most 2 review rounds. Record unresolved or disputed findings rather than looping.
6. Commit with the repo style `type(scope): subject` (one or a few focused commits). If the sandbox blocks `git commit`, stage the changes and report it; the lead commits.
7. Write .context/work/<topic>/plan/progress/<id>.md: status, commits, exact checks run with results and limitations (e.g. mock-only, no native GPU run, visual snapshots pending CI), changeset path, reviewer verdicts, unresolved findings, follow-ups for other lanes. Write it so the lead can paste the validation into the PR.

## Limits
- Touch only the files the task owns.
- You are authorized to commit on the current branch. Never push or open PRs.

## Report
Reply with: status (done/blocked), commit SHAs, checks and results, reviewer verdict, and open issues.
