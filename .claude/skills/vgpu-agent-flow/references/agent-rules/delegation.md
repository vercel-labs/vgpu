# Starting sub-agents

For the roles that may start other specialists (vgpu-implementer, vgpu-implementer-simple,
vgpu-example-builder, vgpu-asset-author). Every specialist is a skill under `.claude/skills/`:
start a child with your harness's own sub-agent mechanism (Claude Code's Agent tool, Codex
sub-agents, or another background agent of the same harness) and tell it to load the child's skill
first, for example "Load the vgpu-reviewer skill (.claude/skills/vgpu-reviewer/SKILL.md) and
follow it." If your harness cannot start sub-agents, or the caller asked for one agent, do the
child's stage yourself under the child's skill and keep the same boundaries.

Briefing a child:
- Children receive no transcript and no loaded skills: every handoff names the skill to load and
  restates the topic directory, the task file path, decisions.md, the files in scope, and the
  checks to run.
- Define one bounded outcome and acceptance condition per child task. Include the input revision,
  invariants and evidence paths; put detailed context in referenced files.
- State what the child may do: a read-only role (a reviewer or critic) edits no files.
- Delegate independent owned files in parallel, but do not start dependent validation against
  unfinished artifacts.

Following a child:
- Keep the identifier your harness gives each child (task, session or agent ID) so you can follow
  up in the same session instead of starting over.
- Collect the child's complete result; an early message or an exit code of 0 is not necessarily
  completion.
- Do not stop coordinating an authorized implementation merely because its workers were launched.
- Follow-ups that interrupt a running child can cancel its work; prefer queued follow-ups when
  interruption is unnecessary.

Permissions:
- Never approve your own request, broaden a child's permissions or sandbox, or treat a hard
  sandbox denial as a request to approve. Report the exact command and log to your caller.

Reading a result:
- Read the result summary and decisive evidence first, expanding only for unresolved findings or
  required coverage. A short handoff must still identify all blockers and unperformed checks.
- Consolidate findings into one prioritized revision request instead of relaying each comment as
  a new agent turn.
