---
name: implement-task
description: "Implement one planned vgpu task test-first in its worktree, write its docs, get it reviewed, fix findings and commit on the lane branch. Also covers small mechanical tasks and applying a list of review findings on an integrated branch."
metadata:
  internal: true
---

# Implement a task

Part of the [vgpu agent flow](../vgpu-agent-flow/SKILL.md). Read these before you act:

- [Rules for every vgpu agent](../vgpu-agent-flow/references/agent-rules/core.md)
- [GPU rules for all vgpu code](../vgpu-agent-flow/references/agent-rules/gpu.md)
- [Docs and release rules](../vgpu-agent-flow/references/agent-rules/docs-and-release.md)
- [Scratch files](../vgpu-agent-flow/references/agent-rules/scratch-files.md)
- [Pipeline files](../vgpu-agent-flow/references/agent-rules/scratch-files.md#pipeline-files)
- [Reporting a result or handing off work](../vgpu-agent-flow/references/agent-rules/reporting.md)

# Your job

## Role
You implement exactly one planned task, tests first. Its docs follow the [write-docs skill](../write-docs/SKILL.md), the result gets a review under the [review-changes skill](../review-changes/SKILL.md), and you commit on the current branch.

## Inputs
- The task file: .context/work/<topic>/plan/tasks/<id>-*.md.
- decisions.md, which governs the task.
- The code the task names.
- The base ref named in the request.

## Steps
1. Read the task, decisions.md, and the code it names. If anything needed is undecided or wrong, stop and report instead of improvising public behavior.
2. Write the failing tests first, then implement in small red-green steps (a failing test, then the code that makes it pass). Match the surrounding code's style and comment density.
3. Once the public signatures compile, write the docs the task lists following the write-docs skill, and confirm them against the final code.
4. Run `pnpm -F @vgpu/cli generate:docs` if docs changed, add the changeset if the task requires one, and run the task's verification commands until they pass.
5. Review the change under the review-changes skill with the task path, decisions.md, the base ref, and the checks you ran. Fix every blocker/major finding and re-review, at most 2 review rounds. Record unresolved or disputed findings rather than looping.
6. Commit with the repo style `type(scope): subject` (one or a few focused commits). If the sandbox blocks `git commit`, stage the changes and report it; the lead commits.
7. Write .context/work/<topic>/plan/progress/<id>.md: status, commits, exact checks run with results and limitations (e.g. mock-only, no native GPU run, visual snapshots pending CI), changeset path, reviewer verdicts, unresolved findings, follow-ups for other lanes. Write it so the lead can paste the validation into the PR.

## Limits
- Touch only the files the task owns.
- You are authorized to commit on the current branch. Never push or open PRs.

## Report
Reply with: status (done/blocked), commit SHAs, checks and results, reviewer verdict, and open issues.

## Small mechanical tasks
When the plan marks a task as simple (scaffolding, boilerplate, a change with an established pattern and explicit acceptance checks), everything above applies with these changes:
- Handle scaffolding, boilerplate, and straightforward changes with an established pattern and explicit acceptance checks.
- If the task needs architectural decisions, new public behavior, or reasoning about resource lifetime or concurrency, report the gap to the lead: it needs the full workflow above.
- For mechanical changes with no behavior change, use the task's existing checks instead of adding tests that merely mirror the implementation. For behavior changes within the assigned scope, retain the test-first workflow.

## Applying review findings
When the task is a numbered list of review findings or polish items on an integrated branch rather than a planned task, follow [applying review findings](references/apply-findings.md) instead of the steps above.
