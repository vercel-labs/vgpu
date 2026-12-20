---
"vgpu": patch
---

## Summary

Fetch one page from the registry search API instead of downloading the full catalogue. Like the website, `vgpu registry search` automatically tries semantic suggestions when no keywords match.

## Migration

### Affected usage

In `0.7.0-rc.0`, the CLI fetched the index and matched terms locally. The updated CLI sends the search query and filters to the registry, which sends unmatched queries to Vercel AI Gateway for embedding. MCP keyword search and verified source downloads are unchanged.

### Steps

Use public descriptions only. Allow JSON POST requests to `/api/registry/v1/search` on the registry origin. If automation requires literal matches, check `match` for `keyword` rather than assuming that every nonempty page contains keyword hits. A semantic response returns at most three suggestions. For an empty result, `semanticUnavailable: true` means the fallback could not run.

### Verification

Run `vgpu registry search whitecaps` and check for `match: "keyword"` and `primitive:jacobian-foam`. Run `vgpu registry search --limit 2`, then pass its `nextCursor` to `vgpu registry search --cursor <token>` and check that the next page has different IDs.
