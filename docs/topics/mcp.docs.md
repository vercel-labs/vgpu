---
title: MCP
summary: Set up VGPU MCP in coding agents to search documentation, inspect verified examples and registry source, and opt into scoped local downloads.
websitePath: /mcp
relatedSymbols:
---
# MCP

Connect coding agents directly to VGPU documentation, verified examples, and the registry of primitives and example scenes through the [Model Context Protocol](https://modelcontextprotocol.io). Start with the hosted HTTP server for a read-only setup that requires no authentication or installation. Use local stdio when an agent needs package-versioned docs, an offline examples cache, or explicitly scoped downloads.

## Quick setup

Use `add-mcp` to detect installed MCP clients and add the hosted VGPU server globally:

```terminal
npx -y add-mcp https://vgpu.sh/api/mcp -g
```

Remove `-g` to configure clients for the current project instead. The installer lets you review its detected clients before writing their configuration. No VGPU account or authorization flow is required.

## What is VGPU MCP?

VGPU MCP is the official agent interface for the same documentation, verified example source, and registry exposed by the VGPU website and CLI. It gives an agent typed tools to:

- Search documentation by concept and read the matching guide or API reference.
- Resolve API symbols without guessing their package or documentation path.
- Find examples by topic, inspect their manifests, and read individual source files.
- Find a registry primitive or example scene by the effect it produces, check what it requires, and read only the source needed.
- Download a verified example or registry source only when a local server has been given an explicit output boundary.

VGPU offers two transports. Hosted HTTP is public, stateless, and read-only. Local stdio runs from the `vgpu` npm package and can additionally use the verified local cache or enable confined filesystem writes.

## Hosted HTTP

The recommended server for searching and reading content is:

```text
https://vgpu.sh/api/mcp
```

This hosted endpoint follows the latest stable release published on vgpu.sh. It is not version-matched to a project's dependency; use local stdio when the documentation must match an installed package or prerelease.

| Setting | Value |
| --- | --- |
| Name | `vgpu` |
| Transport | Streamable HTTP |
| Authentication | None |
| Access | Read-only |
| Protocol | Modern MCP `2026-07-28` |
| Discovery | `https://vgpu.sh/.well-known/mcp.json` |

Use automatic protocol negotiation when the client offers it. The endpoint is stateless and intentionally rejects legacy session-based HTTP because requests may be served by different deployment instances.

Hosted HTTP never writes to disk and does not expose the local-only `download` operation, the `offline` input, or a `destination` for `registry` `plan`.

## Connect manually

Use the hosted URL in any client that supports modern Streamable HTTP. These are common configurations.

### Claude Code

```terminal
claude mcp add --transport http vgpu https://vgpu.sh/api/mcp
```

Start a new Claude Code session or run `/mcp` to confirm that the `vgpu` server and its tools are available.

### Codex CLI

```terminal
codex mcp add vgpu --url https://vgpu.sh/api/mcp
codex mcp list
```

### Cursor

Add the server to a project-specific `.cursor/mcp.json` or your global Cursor MCP configuration:

```json
{
  "mcpServers": {
    "vgpu": {
      "url": "https://vgpu.sh/api/mcp"
    }
  }
}
```

### Other clients

In clients that provide an **Add MCP server** or **Add custom connector** form, use:

| Field | Value |
| --- | --- |
| Name | `vgpu` |
| URL | `https://vgpu.sh/api/mcp` |
| Transport | Streamable HTTP |
| Authentication | None |

Client commands and settings screens can change. If a client asks for a protocol version, choose automatic negotiation or modern MCP rather than legacy session-based HTTP.

## Try it

After connecting, ask the agent naturally. For example:

- “Search the VGPU docs for render pipelines and summarize the setup.”
- “Resolve the API reference for the texture type used by VGPU.”
- “Find examples related to gradients and show me the files in the best match.”
- “Read the main source file from the `gradient` example and explain how it works.”
- “Search the registry for whitecaps and tell me what the foam primitive needs from my renderer.”

The agent can compose operations. A typical documentation flow is `search` or `resolve`, followed by `read`. A typical example flow is `search`, `show` to inspect the manifest, and then `read` for selected files. A typical registry flow is `search` by effect, `show` for the integration brief, `read` for the call site, and `plan` to preview a pull.

## Tools

### `docs`

Search and navigate the canonical VGPU documentation corpus.

| Operation | Purpose | Main input |
| --- | --- | --- |
| `search` | Find relevant documents by concept | `query` |
| `resolve` | Resolve a symbol or documentation target | `target` |
| `list` | Browse packages and virtual documentation paths | `path`, default `/` |
| `grep` | Find an exact pattern with optional package and case filters | `pattern` |
| `symbols` | Search or list indexed API symbols | optional `query` and `package` |
| `read` | Read a resolved guide or API document | `target` |

### `examples`

Search and inspect canonical examples without executing their code.

| Operation | Purpose | Main input |
| --- | --- | --- |
| `search` | Find examples by topic | `query` |
| `show` | Inspect an example manifest and its file list | `id` |
| `read` | Read one verified file from an example | `id` and `path` |
| `download` | Publish a verified example beneath an approved local boundary | `id` and relative `destination`; scoped local stdio only |

Example operations can pin an immutable lowercase SHA-256 `revision`. On local stdio, `search`, `show`, and `read` also accept `offline: true` to prohibit network access and use only previously verified cache entries.

The `docs` and `examples` `read` operations accept an optional UTF-16 `offset` and `limit`; `limit` defaults to and cannot exceed 65,536 code units. When more content remains, the structured result includes `truncated: true` and `nextOffset`. Pass that value as the next `offset` to continue reading.

### `registry`

Search and reuse registry primitives and example scenes without executing their code. See the corresponding [`vgpu registry` commands](cli.docs.md#registry). MCP search matches keywords in the catalogue without sending queries to AI Gateway.

| Operation | Purpose | Main input | CLI equivalent |
| --- | --- | --- | --- |
| `search` | Find items by effect, technique, export, or scene; omit `query` to browse | optional `query`, `kind`, `category`, `uses`, `limit`, `cursor` | `registry search` |
| `show` | Read one integration brief: exports, inputs, call order, `uses`, `usedBy`, packages, and files | `id`, optional `full` | `registry show` |
| `read` | Read one verified file, a line range, or literal matches | `id` and `path`, optional `lines` or `match` | `registry cat` |
| `plan` | Preview what a pull would include without writing | `ids`; relative `destination` on scoped local stdio only | `registry pull --dry-run` |
| `download` | Write the planned tree into a new directory beneath an approved local boundary | `ids` and relative `destination`; scoped local stdio only | `registry pull` |

An `id` is `kind:slug`, such as `primitive:jacobian-foam`; use the one `search` returns. A bare slug works only when it is unique. `lines` is a 1-based inclusive range such as `1:20`, and `match` is literal text, never a pattern. A `read` larger than 65,536 code units ends on a line boundary with `truncated: true` and `returnedLines`; continue with `lines`.

Registry operations always use the current published catalogue and take no `revision` or `offline` input. On hosted HTTP and bare stdio, `plan` reports the files, packages, and notices of a pull with `destinationChecked: false`, because a remote server cannot inspect your project. `download` never installs packages, edits `package.json`, or replaces an existing directory.

The server lists `registry` only when its version provides it. A local stdio server started from an older `vgpu` package offers `docs` and `examples`; use those instead of upgrading a project only to get the tool.

Tool failures return bounded structured errors with stable VGPU error codes. Example and registry manifests and files retain the same compatibility and SHA-256 integrity verification used by the human CLI.

## Local stdio

Run the read-only local server from the public `vgpu` package:

```terminal
npx -y vgpu mcp
```

For Claude Code, Cursor, and clients that use the common JSON shape, configure the command instead of a URL:

```json
{
  "mcpServers": {
    "vgpu": {
      "command": "npx",
      "args": ["-y", "vgpu", "mcp"]
    }
  }
}
```

Codex uses TOML:

```toml
[mcp_servers.vgpu]
command = "npx"
args = ["-y", "vgpu", "mcp"]
```

Bare stdio does not advertise `download` for `examples` or `registry`. It serves documentation bundled with that installed VGPU package and, unlike hosted HTTP, can read from the verified examples cache with `offline: true`.

## Enable local downloads

Filesystem writes are opt-in and supported only on Linux and macOS. Select one output boundary when starting the server:

```terminal
# The MCP host launches the process from the active project
npx -y vgpu mcp --project-from-cwd

# A fixed project
npx -y vgpu mcp --output-dir /absolute/path/to/project

# A host-managed environment
VGPU_MCP_OUTPUT_DIR=/absolute/path/to/project npx -y vgpu mcp
```

`--output-dir` and `VGPU_MCP_OUTPUT_DIR` must name an existing absolute directory. VGPU resolves symlinks and canonicalizes that boundary before starting. An explicit CLI selector overrides the environment variable, and `--output-dir` cannot be combined with `--project-from-cwd`.

The agent supplies a normalized relative destination beneath the selected boundary:

```json
{
  "operation": "download",
  "id": "gradient",
  "destination": "examples/gradient"
}
```

VGPU returns the canonical absolute destination after publication. It rejects absolute or encoded agent paths, dot segments, backslashes, control characters, symlink ancestors, the boundary itself, and existing destinations before repository access. MCP never exposes the human CLI's `--force` behavior.

The same boundary enables `registry` `download` and lets `registry` `plan` check a destination. Run `plan` first, review its `files`, `packages`, and `conflicts`, and download only when `canApply` is `true`:

```json
{
  "operation": "plan",
  "ids": ["primitive:jacobian-foam"],
  "destination": "src/foam"
}
```

Repeat the call with `"operation": "download"` to write the tree. A plan is a preview, not a reservation: the download resolves the catalogue and checks the destination again.

Use `--project-from-cwd` only when the MCP host launches the command from the active project directory. For a global configuration, prefer a fixed `--output-dir` or `VGPU_MCP_OUTPUT_DIR`. Codex configurations should omit `cwd` when they are meant to inherit the active workspace. Conductor inherits the selected host's Claude Code, Codex, or Cursor MCP configuration; it does not define another MCP format. MCP does not provide a portable workspace-root authorization boundary, so VGPU never infers one.

On Windows, local stdio remains read-only even when an output boundary is configured. This allows one shared cross-platform configuration without advertising a filesystem operation the CLI cannot publish with the same guarantees.

## Security

- Verify that remote configurations use the official `https://vgpu.sh/api/mcp` endpoint. No token or authentication header is required.
- Hosted HTTP is read-only. It cannot execute example or registry source, access your filesystem, or publish directories.
- Local stdio does not publish into a project unless its user-controlled startup command selects an output boundary. The agent can choose only a new relative descendant within that boundary.
- Keep human confirmation enabled for filesystem tool calls when your MCP client supports it, and review generated code before running it.
- Example and registry downloads verify their manifest and file hashes, coordinate cooperating writers with a lock, and clean up failed or cancelled staging directories.
- Treat downloaded source as data to review. VGPU never runs it and never installs the packages it imports.

Node.js does not expose a portable atomic no-replace rename for directories. Do not let another process concurrently claim the exact same destination during the final publication step.

## Troubleshooting

| Symptom | What to check |
| --- | --- |
| The client cannot connect to hosted HTTP | Confirm the exact URL and select automatic or modern protocol negotiation; legacy session-based HTTP is rejected. |
| The server is connected but tools are missing | Reload or restart the client, then confirm `docs` and `examples` appear in its MCP tool list. `registry` appears only when the server's version provides it. |
| `download` is missing | Use local stdio on Linux or macOS and configure `--project-from-cwd`, `--output-dir`, or `VGPU_MCP_OUTPUT_DIR`. Hosted HTTP, bare stdio, and Windows are read-only. |
| `offline` is rejected | Use local stdio. Hosted HTTP reads deployed artifacts and intentionally omits the local-cache option. |
| A read result is truncated | Call the same `read` operation again with the returned `nextOffset`. |
| A destination is rejected | Choose a new normalized relative directory without `.`, `..`, backslashes, encoded separators, or an existing path. |

## Choose a transport

| Need | Recommended setup |
| --- | --- |
| Search and read docs, examples, or registry source | Hosted HTTP at `https://vgpu.sh/api/mcp` |
| Use VGPU docs matching an installed package | Bare local stdio |
| Work from a previously verified examples cache | Bare local stdio with `offline: true` |
| Download into the active project | Local stdio with `--project-from-cwd` |
| Download into a fixed project | Local stdio with `--output-dir /absolute/path` |

See the [CLI reference](/docs/cli#mcp) for the complete command syntax.
