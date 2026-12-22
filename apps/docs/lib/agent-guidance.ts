export const AGENT_USE_CASES = [
  "Render to a canvas in the browser or headless through Dawn in Node.js",
  "Import and compose .wgsl shader modules like TypeScript",
  "Discover and reuse verified vgpu examples through the CLI or read-only examples API",
  "Find a rendering technique by the effect it produces and reuse verified registry primitives or example scenes",
  "Give coding agents direct MCP tools for vgpu documentation, verified examples, and the registry",
] as const;

export const AGENT_INSTRUCTIONS = [
  "Use `vgpu docs cat getting-started.md` for setup and `vgpu docs find <symbol>` for API questions.",
  "If the project-local `vgpu --help` lists `registry`, use `vgpu registry search` to find a technique or scene. Use public terms only; search both kinds by default or filter with `--examples` or `--primitives`. If the command is unavailable, browse https://vgpu.sh/registry without upgrading the project.",
  "Before copying registry source, read its required inputs with `vgpu registry show <id>` and preview with `vgpu registry pull <id> --out <new-directory> --dry-run`; pull only into a new directory, then install the listed packages yourself and verify by rendering.",
  "Use the examples API without authentication; verify the published SHA-256 values before using artifacts.",
  "Use the public MCP server with automatic or modern protocol negotiation for current stable documentation, example discovery, and read-only registry lookup.",
  "Use the project-local vgpu CLI or MCP server when documentation must match an installed package or prerelease.",
  "Use `npx vgpu mcp --project-from-cwd` for an active project workspace or `npx vgpu mcp --output-dir /absolute/path` for a fixed project when a local agent needs downloads.",
  "When download is enabled, pass a relative `destination` beneath the configured output directory.",
] as const;
