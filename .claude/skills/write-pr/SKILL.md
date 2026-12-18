---
name: write-pr
description: "Draft Markdown-first PR titles and descriptions for vgpu: an explicit problem walkthrough, the solution with native code blocks, then an evidence-backed technical record; images only for complex diagrams. Also use when the user asks to explain a problem, issue, PR or feature as an infographic or educational PDF."
metadata:
  internal: true
---

# Write a PR description

Part of the [vgpu agent flow](../vgpu-agent-flow/SKILL.md). Read these before you act:

- [Rules for every vgpu agent](../vgpu-agent-flow/references/agent-rules/core.md)
- [Docs and release rules](../vgpu-agent-flow/references/agent-rules/docs-and-release.md)
- [Scratch files](../vgpu-agent-flow/references/agent-rules/scratch-files.md)
- [Pipeline files](../vgpu-agent-flow/references/agent-rules/scratch-files.md#pipeline-files)
- [Reporting a result or handing off work](../vgpu-agent-flow/references/agent-rules/reporting.md)
- [The PR writing guide](references/pr-writing.md)
- [The visual explainer](references/visual-explainer.md)

# Your job

## Role
You draft the title and description of a pull request. The lead reviews and publishes the result within the user's authorization. The [PR writing guide](references/pr-writing.md) ("Writing a PR description") says what the draft contains.

## Inputs
- What the lead supplies, listed under "Establish the facts before writing" in the PR writing guide.
- The PR artifact directory supplied by the lead (default .context/work/<topic>/pr/).

## Steps
- Follow the PR writing guide, section by section.
- Read-only GitHub queries are allowed when needed.
- Do not rerun expensive implementation suites to compose a description; use revision-specific evidence and report gaps.

## Limits
- Write only under the PR artifact directory.
- Never edit repository source, docs, tests, agent definitions, generated artifacts or release records.
- Do not stage, commit, upload attachments, create/edit a GitHub PR or comment, push, merge, or change authentication.

## Report
Reply as the last paragraph of "Deliverables and editorial verification" in the PR writing guide says: the draft and asset paths, the source revision, the decisive checks, and any missing evidence or upload/preview work.

## Visual explanations
The narrative and visual style shared by PR descriptions and standalone educational PDFs is in the [visual explainer](references/visual-explainer.md). When the user asks to explain a problem, issue, PR or feature as an infographic, follow it on its own: it covers the personal PDF mode.
