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
- Filenames under packages/, apps/, examples/, scripts/ and docs/ must be kebab-case; `pnpm check:filenames` checks it.

Repository workflow (canary rules; AGENTS.md is the index, procedures live in .github/guides/):
- The lead selects the workflow and names it in the task: maintainer-original (internal work) or maintainer-adoption (work originating from an external issue/PR). Normal development starts from current `canary`.
- Adoption work is an independent reimplementation: never merge, cherry-pick, rebase onto, or copy an external PR's implementation. Use its report, reproduction, and design only as evidence and write production code against the accepted plan. Record provenance honestly.
- Records (triage, plan, validation) must end up reviewable in the PR without .context/, which reviewers cannot see: write them so the lead can paste them.
