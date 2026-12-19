---
"vgpu": minor
---

## Summary

Use `vgpu registry search`, `show`, `cat` and `pull` to find shader techniques and scenes, inspect source, and copy a verified tree including its primitive dependencies. The `registry` MCP tool supports the same workflow, with downloads limited to explicitly configured local sessions.

## Migration

None: the registry is an additional command and MCP tool. Existing `vgpu examples` commands, examples API contracts and project source trees are unchanged. A registry pull requires a new output directory and does not install packages.
