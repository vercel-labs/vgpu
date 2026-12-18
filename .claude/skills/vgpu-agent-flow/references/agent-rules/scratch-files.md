# Scratch files

- The task's scratch files live under .context/work/<topic>/ at the working-directory root. The caller supplies <topic>, the name of the piece of work. The folder is gitignored: never commit it.
- Create missing directories inside your allowed area only.
- decisions.md there holds the design decisions locked by the lead after human validation. It is authoritative.

## Pipeline files

For agents in the research, design, plan and implement pipeline, the other files under .context/work/<topic>/:
- research/<angle>.md — raw research findings, one file per angle or source cluster. An angle is one independent part of the research question.
- design/api-options.md — API alternatives with illustrative snippets.
- plan/index.md, plan/tasks/<id>-<slug>.md, plan/progress.md — implementation plan and progress log.
- plan/progress/<task-id>.md — per-task progress notes written by implementers (merged into progress.md by the lead).
