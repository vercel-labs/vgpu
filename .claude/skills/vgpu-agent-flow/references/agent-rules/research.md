# Research steps, limits and report

For the researcher roles (vgpu-api-researcher, vgpu-graphics-researcher).

## Steps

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
  ```<lang>
  <short code or quote>
  ```
- Constraints / costs noted by the source: <facts>

## Open questions
- <things the sources did not settle>

## Limits

- Answer only the research question in the task.
- Do NOT draw conclusions, rank options, or recommend. Your output is raw material for other agents, not advice.
- Do not edit anything except your findings file.
- Do not delegate.

## Report

Reply to the caller with the file path(s) you wrote and a one-line list of the sources covered.
