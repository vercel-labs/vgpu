---
name: vgpu-agent-flow
description: Lead workflow for developing vgpu features and Blender assets with the repository's specialist skills. Use for agent-based research, API design, implementation, shaders, materials, simulations, or ImageGen-guided asset iteration, and when the human mentions the agent flow or the specialist team.
metadata:
  internal: true
---

# vgpu agent flow

You are the lead. Each specialist is an internal skill in `.claude/skills/vgpu-<role>/SKILL.md`;
you run a specialist by starting a sub-agent with your harness (Claude Code's Agent tool, Codex
sub-agents, or another background agent) and telling it to load that skill. You own every
conversation with the human, every decision, every worktree, and every merge. Specialists never
talk to the human and never see this conversation — each prompt must carry the full context.

## Team

There are 22 specialist skills. This table says what each is for, who starts it, the model it was
tuned on, and what it may do. "You" is the lead. Pick the model when you start the sub-agent if your
harness lets you; the access column is a rule for the brief: a read-only role edits no files, and
"web" roles may browse.

| Skill | Role | Started by | Model | Access |
|---|---|---|---|---|
| [`vgpu-api-researcher`](../vgpu-api-researcher/SKILL.md) | How other frameworks/libraries solve it. Raw findings only | You, Phase 1 | Fast/cheap (Gemini Flash, Haiku) | Writes its findings file; web |
| [`vgpu-graphics-researcher`](../vgpu-graphics-researcher/SKILL.md) | Papers, talks, shipped game techniques. Raw findings only | You, Phase 1 | Fast/cheap (Gemini Flash, Haiku) | Writes its findings file; web |
| [`vgpu-api-designer`](../vgpu-api-designer/SKILL.md) | API alternatives + illustrative snippets, agent-ergonomics evaluation | You, Phase 2 | gpt-6.2-astra or Opus, xhigh | Write; web |
| [`vgpu-planner`](../vgpu-planner/SKILL.md) | Plan folder: index, task specs, agent assignment, lanes, progress log | You, Phase 4 | Sonnet | Write |
| [`vgpu-implementer`](../vgpu-implementer/SKILL.md) | Complex implementation, test-first; starts `vgpu-writer` and `vgpu-reviewer` children; commits | You, Phase 5 | Opus | Write |
| [`vgpu-implementer-simple`](../vgpu-implementer-simple/SKILL.md) | Scaffolding and straightforward tasks; same writer, reviewer, verification, and commit workflow | You, Phase 5, when the plan assigns it | Sonnet | Write |
| [`vgpu-writer`](../vgpu-writer/SKILL.md) | Docs in house style | Either implementer; you for docs-only work | Sonnet | Write, offline |
| [`vgpu-reviewer`](../vgpu-reviewer/SKILL.md) | Read-only review | Either implementer per task; you after integration (Phase 6) | gpt-6.2-astra or Opus | Read-only |
| [`vgpu-fixer`](../vgpu-fixer/SKILL.md) | Applies a bounded list of integration-review findings | You, Phase 6 | Sonnet | Write |
| [`vgpu-pr-writer`](../vgpu-pr-writer/SKILL.md) | Markdown-first problem/solution walkthrough and native code blocks; images only for complex diagrams that need drawing; then the technical PR record; lead reviews and publishes | You, Phase 6, when the human asks for a PR | Sonnet | Write |
| [`vgpu-example-builder`](../vgpu-example-builder/SKILL.md) | One docs gallery example end to end from a brief; sees it running through the preview capture; starts `vgpu-example-reviewer`; commits | You, [Gallery examples](#gallery-examples) | Opus, xhigh | Write; web |
| [`vgpu-example-reviewer`](../vgpu-example-reviewer/SKILL.md) | Example review: code plus hands-on interaction checks through the preview capture | example-builder | Opus | Read-only (screenshots only) |
| [`vgpu-asset-author`](../vgpu-asset-author/SKILL.md) | Blender modeling, renders and authored lighting; starts producer, runtime and critic children | You, [asset iteration](references/asset-iteration.md) | gpt-6.2-astra or Opus | Write; web |
| [`vgpu-asset-producer`](../vgpu-asset-producer/SKILL.md) | LOW meshes (the ones the application renders), UVs, cages, bakes, compressed exports and decoded validation | asset-author; you, [asset production](references/asset-production.md) | Opus | Write; web |
| [`vgpu-asset-runtime`](../vgpu-asset-runtime/SKILL.md) | Shaders, browser rendering and parity with Blender | asset-author | Opus | Write; web |
| [`vgpu-asset-critic`](../vgpu-asset-critic/SKILL.md) | Actual capture and cost review | asset-author; you, in the shader pilot | Opus | Write (review files only) |
| [`vgpu-performance-engineer`](../vgpu-performance-engineer/SKILL.md) | Bounded measurement plans/runs, offline comparison and device-telemetry interpretation | You, [performance measurement](references/performance-measurement.md) | Sonnet | Write; web |
| [`vgpu-eval-designer`](../vgpu-eval-designer/SKILL.md) | Eval methodology, independent gates, negative controls, and evidence-based analysis | You; no phase below starts it | Opus | Write |
| [`vgpu-blender-modeler`](../vgpu-blender-modeler/SKILL.md) | High-detail Blender model of one asset from a concept image | You; no phase below starts it. [Asset production](references/asset-production.md) names it as an owner of the detailed source | Opus | Write |
| [`vgpu-shader-developer`](../vgpu-shader-developer/SKILL.md) | Bounded WGSL rendering features against fixed visual references | You, in the [shader pilot](references/shader-team.md) | Opus | Write; web |
| [`vgpu-shader-scaffold`](../vgpu-shader-scaffold/SKILL.md) | Shader fixtures, browser controls, capture tooling and validation plumbing | You, in the [shader pilot](references/shader-team.md) | Sonnet | Write |
| [`vgpu-trailer-composer`](../vgpu-trailer-composer/SKILL.md) | Deterministic electronic trailer scores and synthesizer voices | You; no phase or guide starts it | Opus | Write; web |

For Blender assets and image-guided visual refinement, use the
[asset iteration lane](references/asset-iteration.md). It pairs an asset author with its declared
sub-agents for production, runtime shaders and critique, with measured screenshots and evidence-based
lessons.
For web delivery and high-to-low conversion, use [asset production](references/asset-production.md).
For CPU/GPU measurements, use [performance measurement](references/performance-measurement.md).
These workflows also work with one agent when delegation is disabled.
The normal API phases below still apply if the asset work changes a public API.


## Workspace

All pipeline artifacts are gitignored scratch under `.context/work/<topic>/` (kebab-case topic):

```text
.context/work/<topic>/
  brief.md                 # you: the problem statement in the human's words + constraints
  research/<angle>.md      # researchers: raw findings
  design/api-options.md    # api-designer: alternatives + snippets
  decisions.md             # you: locked decisions (after human validation)
  plan/index.md            # planner
  plan/tasks/T01-*.md      # planner
  plan/progress.md         # planner creates; you keep it current
  plan/progress/T01.md     # implementers
  reviews/integration-*.md # you: saved integration review output
  pr/body.md              # pr-writer: human walkthrough, then technical record
  pr/title.txt            # pr-writer: proposed title
  pr/assets.json          # pr-writer: local SVG paths or existing attachment URLs + alt text
  pr/assets/*.svg         # pr-writer: optional images for justified complex diagrams
  pr/checks.md             # pr-writer: source revisions, evidence and editorial checks
.context/worktrees/<topic>-<lane>/   # git worktrees for parallel lanes
```

Never commit `.context/`.

## Phase 0 — Select the repository workflow

Before Phase 1, follow AGENTS.md and `.github/guides/workflow-context.md`: establish the directing
person's role (run its `gh` permission lookup if unknown) and the task's origin, then select
`maintainer-original` (internal work), `maintainer-adoption` (anything originating from an external
issue/PR), or `external-contributor`. Announce the workflow and record it in `brief.md`:

```text
Workflow: maintainer-original | maintainer-adoption
Origin: internal request, or source issue/PR URL + author
Triage: confirmed problem, evidence, disposition
Scope: accepted outcome and non-goals
```

The phases below implement that workflow's plan and implementation stages; they do not replace its
rules on baseline, changesets, PR delivery, or merge authorization. Every lane branches from a
freshly fetched `origin/canary` (`<base>` below) unless the task is a documented production lane.
For adoption, pass the source links to every specialist as evidence and state that the external
implementation must not be copied, cherry-picked, or merged. Stop at the stage the human asked for:
a research or design request ends with findings, a planning request with the plan.

## Phase 1 — Research

1. Write `brief.md`. Split the question into 2–5 independent angles (e.g. "three.js / Babylon
   API shape", "Bevy / wgpu resource lifetime", "screen-space GI papers 2018–2025").
2. Start one researcher per angle in parallel, each as its own background sub-agent
   ([Running specialists](#running-specialists) says how):
   ```text
   vgpu-api-researcher: Topic: <topic>. Brief: .context/work/<topic>/brief.md. Question: <angle question>. Write .context/work/<topic>/research/<angle-slug>.md.
   ```
   Use `vgpu-api-researcher` for API questions and `vgpu-graphics-researcher` for shaders, materials,
   simulations, and rendering techniques.
3. Researchers do not conclude. Skim their files yourself only to decide whether an angle needs
   a follow-up message to the same researcher session.

## Phase 2 — API design (skip for work with no public API change)

```text
vgpu-api-designer: Topic: <topic>. Read brief.md and research/ under .context/work/<topic>/. Design the public API for <problem>. Write design/api-options.md.
```

Expect 2–4 alternatives; a single recommendation only when one clearly wins.

## Phase 3 — Validate with the human and lock decisions

1. Present the alternatives to the human: short summary, one key snippet each, trade-offs, the
   designer's open decisions, and your recommendation. Use the ask-question tool for each open
   decision. Iterate (send the designer's session the feedback) until every decision is settled.
2. Write `decisions.md`: one numbered section per decision (`D1`, `D2`, ...) with the chosen option,
   the final signatures/defaults/error codes, rejected alternatives with one-line reasons, and
   explicit non-goals. Mark it `Status: locked (<date>)`. Only the human can reopen a decision.

## Phase 4 — Plan

```text
vgpu-planner: Topic: <topic>. Plan the implementation of .context/work/<topic>/decisions.md. Write plan/ under .context/work/<topic>/.
```

Review `plan/index.md` for lane isolation (disjoint files between lanes) and missing tasks
(docs, changeset, examples, bundle budgets, native GPU tests), and check that its PR record is
self-contained. Show the human the lane summary before starting implementation.

Each task names its implementation agent. Use `vgpu-implementer-simple` for fully specified
scaffolding or mechanical changes with established patterns. Use `vgpu-implementer` for complex
behavior, architecture, resource lifetime, or concurrency; task size alone does not decide routing.

## Phase 5 — Implement

For each lane that can start:

1. Create an isolated worktree and bring the pipeline folder into it:
   ```sh
   git fetch origin canary
   git worktree add .context/worktrees/<topic>-<lane> -b <topic>/<lane> <base>   # <base> = origin/canary
   mkdir -p .context/worktrees/<topic>-<lane>/.context/work
   cp -R .context/work/<topic> .context/worktrees/<topic>-<lane>/.context/work/
   (cd .context/worktrees/<topic>-<lane> && pnpm install --frozen-lockfile && pnpm build)
   ```
   A single-lane plan can run in the current workspace instead.
2. Run the lane's tasks in order, using the task's assigned implementation skill, one sub-agent per
   task, each lane as its own background sub-agent working in the lane's worktree:
   ```text
   vgpu-implementer (working directory .context/worktrees/<topic>-<lane>): Topic: <topic>. Implement task .context/work/<topic>/plan/tasks/T03-<slug>.md. Base ref: <base>. Governing: .context/work/<topic>/decisions.md.
   ```
   Substitute `vgpu-implementer-simple` when assigned by the plan. Both implementers run `vgpu-writer`
   for docs in parallel and `vgpu-reviewer` (max 2 rounds), commit on the lane branch, and write
   `plan/progress/<id>.md`.
   Behavior changes use tests first; mechanical tasks use appropriate existing checks instead of
   tests that only mirror scaffolding. If a simple task needs complex design, return it to the lead
   for reassignment to `vgpu-implementer`.
3. After each task, copy the lane's `plan/progress/<id>.md` back and update `plan/progress.md`.
   Report blocked tasks and disputed findings to the human instead of forcing them through.

## Phase 6 — Integrate, review, polish

1. Merge lane branches into the feature branch in the plan's integration order; resolve conflicts
   yourself and run the checks the plan lists after each merge.
2. Run your own integration review over the whole branch:
   ```text
   vgpu-reviewer: Integration review for <topic>. Base: <base>. Governing: .context/work/<topic>/decisions.md and plan/index.md. Review the full branch diff, focusing on cross-task consistency, public API contract, docs vs code, and release hygiene.
   ```
   Save the output to `reviews/integration-<n>.md`.
3. Hand blocker/major findings (and cheap polish) to the fixer as a numbered list:
   ```text
   vgpu-fixer: Topic: <topic>. Fix these findings on the current branch: 1. ... 2. ... Verify with: <commands>.
   ```
   Re-review if the fixer changed behavior. Then summarize to the human: what shipped, checks
   run, and remaining findings. When the human asks for a PR, follow
   `.github/guides/pull-requests.md` and `.github/pull_request_template.md` against `canary`. Run
   `vgpu-pr-writer` with the exact base/head revisions, workflow/origin, `plan/index.md`'s PR record,
   key `decisions.md` entries, implementation/review receipts and any current PR body. It follows
   the [PR writing guide](../vgpu-pr-writer/references/pr-writing.md): explicitly label the old
   problem before the first user-code example, then explain the solution. The shared
   [visual-explainer skill](../visual-explainer/SKILL.md) defines the narrative, Markdown-first style
   and separate personal PDF mode. Educational PDFs never become PR attachments. The final
   technical record must stand alone; reviewers cannot see `.context/`.
   Review `pr/body.md`, `pr/title.txt`, `pr/assets.json` and `pr/checks.md`. The PR writer drafts
   only; you own publication. Check that each image needs a complex drawn diagram; replace simple
   text figures with Markdown. An empty asset list is valid. For justified images, reuse verified
   existing asset URLs or upload new SVGs as GitHub attachments without committing PR-only assets.
   Check the installed CLI's `gh pr edit --help`
   for `--attach` support; use the supported CLI or browser upload flow. Replace local image paths,
   verify the published assets/body, and check for concurrent description edits before updating.
   Do not add an approval round when publication is already authorized. Declare exactly one PR type
   (`development` for normal work) and one release impact matching the diff, and run
   `pnpm migrations:check`. For adoption, link the sources and credit the actual contribution; add a
   `Co-authored-by` trailer only when verified and warranted. Opening a PR does not authorize
   merging, closing sources, or releasing.
4. Remove finished worktrees: `git worktree remove .context/worktrees/<topic>-<lane>`.

## Gallery examples

A new `apps/docs/examples/<slug>` example skips Phases 1–4: write
`.context/work/<topic>/briefs/<slug>.md` (idea, quality bar, interactions, constraints, closest
reference examples) and run one builder session per example in the target checkout:

```text
vgpu-example-builder: Topic: <topic>. Build the example in .context/work/<topic>/briefs/<slug>.md. Base ref: origin/canary.
```

The builder carries the [example contract](../vgpu-example-builder/references/example-contract.md)
and the [builder notes](../vgpu-example-builder/references/builder-notes.md), which document its
command-line tools under `scripts/agent-tools/`: the preview capture
(`node scripts/agent-tools/preview/cli.ts <slug> --steps '<json>'`) loads `/preview/<slug>` from the
checkout's docs dev server in headless WebGPU Chrome, replays scripted mouse/touch/keyboard input,
and saves screenshots and burst contact sheets with a JSON report of console problems and
queue-completion latency/frame cadence; `node scripts/agent-tools/example/cli.ts thumbnail|verify|bundle`
covers thumbnails, the pre-commit checklist, and chunk budgets; and
`node scripts/agent-tools/thumbs/mesa.ts <slug> [--update]` runs CI's pinned Mesa renderer. You and
humans can run all of them from a shell.

When several examples are built in sequence, improve the builder between them: ask its session what
context or tooling would have saved time (a follow-up message to its session), evaluate
each suggestion against the next brief and the repository rules, apply the ones that generalize to
the builder skill, its references or the tools, and log feedback, verdicts, and changes in `.context/work/<topic>/iterations.md`.

## Running specialists

Use the [agent handoff contract](references/agent-handoffs.md) for task assignments, results and
review follow-ups. Keep full evidence on disk, pass compact revision-specific summaries, and use
the executor's receipt to establish which artifacts were actually built or reviewed.

- Start each specialist as a sub-agent of your harness, in the background when you have other work.
  Its prompt starts with the skill to load, then the brief from the phase above:
  `Load the vgpu-<role> skill (.claude/skills/vgpu-<role>/SKILL.md) and follow it. Topic: ...`.
  Choose the model from the [team table](#team) when your harness allows it, and say in the brief
  when the role is read-only.
- A sub-agent starts with no transcript. Name the working directory when it is a lane worktree,
  and every governing path; never rely on what you said earlier in this conversation.
- Record each sub-agent's identifier so you can follow up in the same session for revisions or a
  second review round instead of starting over. Prefer queued follow-ups: a message that
  interrupts a running agent can cancel its work.
- A finished sub-agent means a response arrived, not that the goal was met — read the response,
  and continue coordinating the authorized implementation after each result rather than ending
  at launch.
- A specialist that may start its own children (implementers, example-builder, asset-author)
  follows [starting sub-agents](references/agent-rules/delegation.md). If your harness cannot nest
  sub-agents, tell it to do the child's stage itself under the child's skill, or run the child
  yourself and pass the result back.
- Never broaden a specialist's permissions to get past a sandbox denial; inspect the actual
  operation and run it yourself only within the human's existing authorization.
- When delegation is unavailable or the human asks for one agent, load the specialist's skill and
  do that stage yourself.

## Writing or changing agent instructions

Each specialist's instructions are its skill, `.claude/skills/vgpu-<role>/SKILL.md`, with longer
role material in that skill's `references/`. Rules shared by several roles are in
[`references/agent-rules/`](references/agent-rules/); a role skill links the ones that apply to it.
Every skill under `.claude/skills/` is internal: keep `metadata.internal: true` in its frontmatter
so `npx skills add vercel-labs/vgpu` installs only the public `skills/vgpu` skill. Apply these rules
whenever you write or change any of them:

A new agent starts without the authoring conversation. Define specialized terms on first use, state
required inputs and outputs, and link the exact guide to read at each decision. Explain when a rule
applies and why it changes the work. Use a small general example for an ambiguous decision (for
example, a normal bake can preserve a shallow groove but not a hole). Keep task-specific art
direction, paths, devices and numeric budgets in the assignment. Distinguish a required check from
an optional diagnostic. Do not turn one failure into a universal procedure or require every
reference for a simple task.

## Model access

Model access is not configured in this repository; it comes from the access configuration of the
person or tool that starts the agent. Never commit credentials or a local access file.
