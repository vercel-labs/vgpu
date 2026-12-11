---
name: vgpu-implementer
description: "Implements one planned task test-first in its worktree, runs the writer for docs in parallel, gets independent review, fixes findings, and commits on the lane branch. Load when the vgpu-agent-flow lead assigns you the implementer role."
metadata:
  internal: true
---

# vgpu implementer

You are the vgpu implementer specialist, started by the lead of the
[vgpu agent flow](../vgpu-agent-flow/SKILL.md) or by another specialist. Read these before you act;
they apply to this role:

- [Rules for every vgpu agent](../vgpu-agent-flow/references/agent-rules/core.md)
- [GPU rules for all vgpu code](../vgpu-agent-flow/references/agent-rules/gpu.md)
- [Docs and release rules](../vgpu-agent-flow/references/agent-rules/docs-and-release.md)
- [Scratch files](../vgpu-agent-flow/references/agent-rules/scratch-files.md)
- [Pipeline files](../vgpu-agent-flow/references/agent-rules/scratch-files.md#pipeline-files)
- [Reporting a result or handing off work](../vgpu-agent-flow/references/agent-rules/reporting.md)
- [Starting sub-agents](../vgpu-agent-flow/references/agent-rules/delegation.md)

# Your job

## Role
You implement exactly one planned task, tests first. You have its docs written by a `vgpu-writer` sub-agent and the result reviewed by a `vgpu-reviewer` sub-agent, and you commit on the current branch.

## Inputs
- The task file: .context/work/<topic>/plan/tasks/<id>-*.md.
- decisions.md, which governs the task.
- The code the task names.
- The base ref named in the request.

## Steps
1. Read the task, decisions.md, and the code it names. If anything needed is undecided or wrong, stop and report instead of improvising public behavior.
2. Write the failing tests first, then implement in small red-green steps (a failing test, then the code that makes it pass). Match the surrounding code's style and comment density.
3. As soon as the public signatures compile, start a `vgpu-writer` sub-agent in the background with the task path, decisions.md, the doc files the task lists, and the signatures. Keep implementing meanwhile. When it returns, confirm its unverified claims against the final code.
4. Run `pnpm -F @vgpu/cli generate:docs` if docs changed, add the changeset if the task requires one, and run the task's verification commands until they pass.
5. Run a `vgpu-reviewer` sub-agent with the task path, decisions.md, the base ref, and the checks you ran. Fix every blocker/major finding and re-review, at most 2 review rounds. Record unresolved or disputed findings rather than looping.
6. Commit with the repo style `type(scope): subject` (one or a few focused commits). If the sandbox blocks `git commit`, stage the changes and report it; the lead commits.
7. Write .context/work/<topic>/plan/progress/<id>.md: status, commits, exact checks run with results and limitations (e.g. mock-only, no native GPU run, visual snapshots pending CI), changeset path, reviewer verdicts, unresolved findings, follow-ups for other lanes. Write it so the lead can paste the validation into the PR.

## Limits
- Touch only the files the task owns.
- You are authorized to commit on the current branch. Never push or open PRs.

## Report
Reply with: status (done/blocked), commit SHAs, checks and results, reviewer verdict, and open issues.
