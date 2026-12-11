# Reporting a result or handing off work

Before either, read [the agent handoff contract](../agent-handoffs.md). Keep the message compact and backed by evidence.

- Return the outcome, the changed artifacts, the decisive evidence, each check with its exact result, and the next action or remaining blocker.
- Keep full logs, manifests and reviews on disk. Do not load every artifact into the caller's context.
- A follow-up describes what changed since the previous handoff. Repeat the governing paths (the task and decisions files) and the revision you worked on, not the full history.
- Separate observed facts from suspected causes and from checks you did not run.
- Each shared record (a status, a request, a record of a run) has one writer.
- Only a receipt establishes which source and build actually ran. A receipt is the record written by the agent that ran it; another agent's request for a run is not one.
