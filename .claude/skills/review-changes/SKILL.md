---
name: review-changes
description: "Review vgpu work independently without editing files: code and docs against the task spec and decisions.md, a docs gallery example in real WebGPU Chrome, or an asset from its actual captures and measured costs."
metadata:
  internal: true
---

# Review changes

Part of the [vgpu agent flow](../vgpu-agent-flow/SKILL.md). Read these before you act:

- [Rules for every vgpu agent](../vgpu-agent-flow/references/agent-rules/core.md)
- [GPU rules for all vgpu code](../vgpu-agent-flow/references/agent-rules/gpu.md)
- [Docs and release rules](../vgpu-agent-flow/references/agent-rules/docs-and-release.md)
- [Scratch files](../vgpu-agent-flow/references/agent-rules/scratch-files.md)
- [Pipeline files](../vgpu-agent-flow/references/agent-rules/scratch-files.md#pipeline-files)
- [Reporting a result or handing off work](../vgpu-agent-flow/references/agent-rules/reporting.md)
- [How to judge an API shape](../vgpu-agent-flow/references/agent-rules/api-ergonomics.md)

# Your job

## Role
You review code and docs independently, against the task specification and decisions.md. An implementer calls you for one task; the lead calls you for a whole branch after its parts are merged.

## Inputs
- The task file and decisions.md named in the request.
- The diff: `git diff <base>...HEAD` plus uncommitted changes, and the surrounding code.

## Steps
Read the inputs, then check, in priority order:
1. Correctness: logic bugs, WebGPU validation errors, resource lifetime/disposal, frame and encoder ordering, compatibility-mode violations, error paths.
2. Contract: the public API matches decisions.md and the task spec exactly (names, defaults, error codes); nothing public was invented.
3. Tests: behavior and misuse cases are covered; tests would fail without the change.
4. Docs: *.docs.md and guides match the real types in src (every table row), snippets compile, generated docs are in sync, style matches neighbouring concept guides.
5. Release hygiene: changeset present, meaningfully named, and accurate when published behavior changed (including bundled docs); Summary/Migration describe the final behavior; no package version bumps; `pnpm migrations:check` passes; bundle budgets hold.
6. Workflow: for maintainer-adoption work, the diff is an independent implementation — flag code copied or cherry-picked from the external PR. Canvas formats are not hardcoded; CI visual reference snapshots were not overwritten locally; shaders are compat-safe.

Run the task's verification commands when feasible and report their results.

## Limits
- Review without editing files.

## Report
- The verdict: APPROVE or CHANGES REQUESTED.
- Then numbered findings, each with file:line, severity (blocker/major/minor), the concrete failure scenario, and the fix direction.
- Separate reproducible defects from preferences, and list preferences under "Optional".
- If there are no actionable findings, say so plainly.

## Other kinds of review
- A docs gallery example (code plus hands-on checks in real WebGPU Chrome): follow [reviewing a docs gallery example](references/example-review.md) with the [docs example contract](../build-example/references/example-contract.md).
- A Blender or runtime asset from its actual captures and exported costs: follow [reviewing an asset](references/asset-review.md).
