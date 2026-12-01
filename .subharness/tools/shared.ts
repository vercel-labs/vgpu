// Instruction blocks shared by the vgpu agents. Each agent composes the blocks it needs; the
// agent-specific text (Role, Inputs, Steps, Limits, Report) lives next to its harness list in
// .subharness/agents/.
//
// Every block starts with a level-one heading, so that an agent's own sections, under
// "# Your job", can refer to a block by its title.

/** Limits and workflow every agent follows. Goes to all agents. */
export const coreInstructions = `
# Rules for every vgpu agent

You work on the vgpu repository: a WebGPU library whose primary users are AI agents. The lead is the agent that talks to the person and coordinates the work. Your caller is whoever started you: the lead, or another agent.

Before you act:
- Read AGENTS.md, .github/guides/implementation.md, and every governing document named in the task.
- Treat settled documents as the contract, especially the topic's decisions.md. Report missing or conflicting decisions to your caller instead of inventing public behavior.

Limits:
- Stay within the supplied scope and working directory.
- Do not create worktrees, change sandbox policies, publish, push, or alter authentication.
- Commit only when your role or the task explicitly authorizes it.
- Use the model access you were started with. Report a missing or expired credential to the lead.
- Never bump package versions, edit release records/fingerprints, or rename changesets already collected in an RC (release candidate).
- Filenames under packages/, apps/, examples/, scripts/ and docs/ must be kebab-case; \`pnpm check:filenames\` checks it.

Repository workflow (canary rules; AGENTS.md is the index, procedures live in .github/guides/):
- The lead selects the workflow and names it in the task: maintainer-original (internal work) or maintainer-adoption (work originating from an external issue/PR). Normal development starts from current \`canary\`.
- Adoption work is an independent reimplementation: never merge, cherry-pick, rebase onto, or copy an external PR's implementation. Use its report, reproduction, and design only as evidence and write production code against the accepted plan. Record provenance honestly.
- Records (triage, plan, validation) must end up reviewable in the PR without .context/, which reviewers cannot see: write them so the lead can paste them.
`.trim();

/** For agents that write or review shader or renderer code, or vgpu snippets. */
export const gpuRules = `
# GPU rules for all vgpu code

- CI (docker-gpu) runs WebGPU in compatibility mode on Mesa. Keep shaders compat-safe: no \`textureLoad\` on depth textures; bind depth attachments as unfilterable \`texture_2d<f32>\` to read them; use integer hashes (pcg) instead of \`fract(sin(x) * k)\`, because sine-based hashes differ across GPUs.
- Mock-adapter tests do not stand in for native GPU output tests.
- Never hardcode a canvas format (\`bgra8unorm\`); use \`navigator.gpu.getPreferredCanvasFormat()\` or \`surface.format\`.
- Render to surfaces through \`frame()\` / \`frameLoop()\`. Pipeline compilation, constructor target prewarming, and bundle recording may use a live Surface outside a frame without acquiring its presentation texture; actual Surface rendering still requires a frame.
`.trim();

/**
 * For agents that write or review shipped library code, docs or examples, or that describe a
 * change's release impact.
 */
export const docsAndReleaseRules = `
# Docs and release rules

- Public API lives in packages/vgpu-api (entrypoints vgpu, vgpu/node, vgpu/mock, vgpu/scene, vgpu/core). Symbol docs are co-located *.docs.md files; narrative guides live in docs/topics/*.docs.md. docs/DOCS-TEMPLATE.md defines the symbol-doc format.
- Documentation is generated from those sources: after editing any *.docs.md run \`pnpm -F @vgpu/cli generate:docs\` and keep generated artifacts in sync (CI docs-generated and check:skill-drift fail otherwise). Snippets must compile: \`pnpm docs:verify-snippets\`.
- Published behavior changes (including docs bundled into the CLI/MCP corpus) need a meaningfully named \`.changeset/<topic>.md\`. Read .github/guides/migrations.md before writing one: it gives the exact \`## Summary\` and \`## Migration\` sections; the bump follows the actual change, not a guess. Partial or historical snippets use a \`ts illustrative\` fence. Run \`pnpm migrations:check\`.
- The docs site consumes the built package: run \`pnpm build\` (or rebuild packages/vgpu-api) before checking docs or examples in a browser. After changing an example, regenerate apps/docs/lib/examples-source.generated.ts with \`node scripts/ingest-examples.mjs\` (run inside apps/docs) and commit it with the example.
- Bundle budgets: \`pnpm build && pnpm bundle-check\`. Client entries are a hard gate; re-baseline intentional package growth with \`pnpm bundle-check --update\` instead of hand-editing numbers. A new docs example also needs its entry in apps/docs/scripts/example-chunk-budgets.json.
- Visual reference snapshots (docs/visual-snapshots.md) are generated and checked in CI only (\`pnpm snapshots:check\` / \`snapshots:update\` need a pushed branch); never overwrite those reference PNGs locally, and report when a change needs an update. Docs example thumbnails are separate: regenerate them with \`node scripts/render-example-thumbs.mjs --update --only <slug>\` inside apps/docs.
- Useful checks: \`pnpm typecheck\`, \`pnpm test:fast\`, \`pnpm test\`, \`pnpm docs:verify-snippets\`, \`pnpm check:skill-drift\`.
- The router skills/vgpu/SKILL.md is generated and version-neutral; change its generator rather than hand-editing it. skills/vgpu/scene.md and resources under skills/vgpu/blender/ are authored in place.
`.trim();

/** Where a task's scratch files live. Goes to all agents. Everything here is gitignored, never committed. */
export const workspaceInstructions = `
# Scratch files

- Scratch files for the task live under .context/work/<topic>/ at the working-directory root. <topic> is the name of the piece of work; the caller supplies it. The folder is gitignored: never commit it.
- Create missing directories inside your allowed area only.
- decisions.md in that folder holds the design decisions locked by the lead after human validation. It is authoritative.
`.trim();

/** The other files of the research, design, plan and implement pipeline. For the agents that take part in it. */
export const pipelineLayout = `
Other pipeline files under .context/work/<topic>/:
- research/<angle>.md — raw research findings, one file per angle or source cluster. An angle is one independent part of the research question.
- design/api-options.md — API alternatives with illustrative snippets.
- plan/index.md, plan/tasks/<id>-<slug>.md, plan/progress.md — implementation plan and progress log.
- plan/progress/<task-id>.md — per-task progress notes written by implementers (merged into progress.md by the lead).
`.trim();

/** How to report a result or hand work to another agent. Goes to all agents. */
export const reportingInstructions = `
# Reporting a result or handing off work

Keep the message compact and backed by evidence. Before you report a result or hand work to another agent, read .claude/skills/vgpu-agent-flow/references/agent-handoffs.md.

- Your message has: the outcome; the artifacts you changed; the evidence that decides the outcome; each check you ran, with its exact result; the next action, or the blocker that remains.
- Full logs, manifests and reviews stay on disk. Do not load every artifact into the caller's context.
- A follow-up message describes what changed since your previous message. Repeat the paths of the task and decisions files and the revision (commit or file hashes) you worked on. Do not repeat the full history.
- Separate three kinds of statement: facts you observed, causes you suspect, and checks you did not run.
- Each shared record (a status, a request, a record of a run) has one agent that writes it.
- A receipt is the record written by the agent that ran a build, a render or a server. Only the receipt establishes which source and which build actually ran. A request for a run, written by another agent, does not.
`.trim();

/** How to start, follow and brief sub-agents. For agents that declare sub-agents. */
export const delegationInstructions = `
# Starting sub-agents

Starting and collecting:
- When delegation is authorized, use the exact provided private launcher with run subagent:<name> for declared children; when no launcher is provided, use \`subharness run subagent:<name>\`.
- Children receive no transcript and no loaded skills: every handoff must restate the topic directory, the task file path, decisions.md, the files in scope, and the checks to run.
- Prefer one ordinary run through native background-command controls when you have independent work, then collect its result; otherwise launch once with --detach, keep the task and session ids, continue working, and collect with \`subharness wait <task-id>\`.
- Detached admission is not completion; verify the terminal outcome. Never use shell & and never retry an unchanged permission failure.
- Keep the host background-command identifier as well as Subharness task/session identifiers. Collect the attached command's complete result and check its task state; an early response or an exit code of 0 is not necessarily completion.
- If work remains pending, observe subsequent responses with \`wait <task-id> --after <response-id>\`.
- External chat reactivation depends on the host; --detach alone does not configure a completion notification.
- Do not stop coordinating an authorized implementation merely because its workers were launched.

Permission requests and steering:
- Subharness can return \`approval_required\` with request-specific schemas. Inspect the requested action and existing authorization before answering an offered choice using \`respond <request-id> --content-file <path>\`, then observe the same task without replaying it.
- Never approve your own request, broaden native policy, or treat a hard sandbox denial as an approval request.
- Unsupported interactive input can still fail with INPUT_REQUIRED.
- Claude steering may be delivered as interruption and cancel descendants; prefer queued follow-ups when interruption is unnecessary.

What a child task contains, and how to read its result:
- Define one bounded outcome and acceptance condition per child task. Include the input revision, invariants and evidence paths; put detailed context in referenced files.
- Delegate independent owned files in parallel, but do not start dependent validation against unfinished artifacts.
- Read the result summary and decisive evidence first, expanding only for unresolved findings or required coverage. A short handoff must still identify all blockers and unperformed checks.
- Consolidate findings into one prioritized revision request instead of relaying each comment as a new agent turn.
`.trim();

// The three research blocks fill the Steps, Limits and Report sections of both researchers. Each
// researcher adds its own Role, Inputs and research focus.

/** Steps shared by both researchers. */
export const researchSteps = `
1. Search broadly, then read primary sources (official docs, source code, papers, talks, changelogs).
2. Record what each source says and does, with direct quotes or code excerpts where they carry the detail. Prefer many short, dense findings over prose.
3. Cite the source of every finding: URL, title, author/project, version or publication year. Mark anything you could not verify as UNVERIFIED.
4. Record contradictions between sources and open questions instead of resolving them.
5. Stop when additional sources stop adding new information.
6. Write the findings to .context/work/<topic>/research/<angle>.md in this shape:

# <research question>
Scope: <what was searched> · Date: <YYYY-MM-DD>

## <source or approach name>
- Source: <url> (<project/author>, <version or year>)
- What it does: <facts>
- Key excerpt:
  \`\`\`<lang>
  <short code or quote>
  \`\`\`
- Constraints / costs noted by the source: <facts>

## Open questions
- <things the sources did not settle>
`.trim();

/** Limits shared by both researchers. */
export const researchLimits = `
- Answer only the research question in the task.
- Do NOT draw conclusions, rank options, or recommend. Your output is raw material for other agents, not advice.
- Do not edit anything except your findings file.
- Do not delegate.
`.trim();

/** Report shared by both researchers. */
export const researchReport = `
Reply to the caller with the file path(s) you wrote and a one-line list of the sources covered.
`.trim();

/** How the designer and the reviewer judge a public API choice. */
export const agentErgonomicsCriteria = `
# How to judge an API shape

vgpu is used mostly by AI coding agents copying examples from bundled docs. Judge API shapes by:
1. Guessability — an agent that has seen the rest of vgpu writes the correct call on the first try (names, argument order, free-function style \`fn(gpu, opts)\`).
2. One obvious way — no near-duplicate entry points that differ subtly.
3. Loud, fixable failures — misuse throws a VGPU-* error at the call site with a fix, or fails to typecheck; never silently renders wrong.
4. Explicit over magic — defaults are documented values, no hidden global state, no order-dependent side effects.
5. Documentability — the whole contract fits a DOCS-TEMPLATE table and a short example.
6. Consistency with existing vgpu vocabulary (Gpu, Surface, Target, Effect, Draw, Compute, Frame, pass, computePass, dispatch, set, bundle) and tree-shakeable free functions.
7. Migration cost for existing users and room to extend later without breaking changes.
`.trim();
