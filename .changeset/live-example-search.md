---
"vgpu": patch
---

## Summary

Use one CLI command for discovery: `vgpu registry search ocean` returns both example scenes and primitives. Filter with `--examples` or `--primitives`. The separate `vgpu examples` command has been removed.

## Migration

### Affected usage

Scripts using `vgpu examples` in 0.7.0 and earlier must switch to `vgpu registry`. The v1 examples HTTP API and `examples` MCP tool are unchanged. Existing registry scripts can keep `--kind example` and `--kind primitive`.

### Steps

- Replace `vgpu examples search ocean` with `vgpu registry search ocean --examples`. Use public terms only: queries are sent to the registry and unmatched descriptions may go to Vercel AI Gateway. Results use qualified IDs and `nextCursor`, not v1 revision metadata. The default page has eight results, with a maximum of 50. Search terms separately instead of using `--any`.
- Use `vgpu registry show example:gradient` and `vgpu registry cat example:gradient index.tsx`. Check `canPull`, then preview `vgpu registry pull example:gradient --out ./scene --dry-run`. Remove `--dry-run` to copy into a new directory. Look under `scene/examples/gradient/` for scene files; keep the dependency directories alongside `examples/`.
- There is no CLI cache, `--offline`, `--revision` or `--force` equivalent. Keep a local copy for offline use, use the versioned examples HTTP API for pinned artifacts, and choose a new output directory rather than overwriting files.

### Verification

Run `vgpu registry search water` and check for both ID prefixes. Repeat with `--examples` and `--primitives` separately and verify only the requested kind is returned. `vgpu registry search "realistic ocean" --examples` should include `example:realistic-ocean`.
