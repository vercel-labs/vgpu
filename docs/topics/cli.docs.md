---
title: CLI
summary: vgpu CLI commands, arguments, flags, and exit codes.
websitePath: /cli
relatedSymbols:
---
# CLI

The vgpu CLI provides command-line tooling for working with vgpu. Use it to validate WGSL shaders, query the vgpu documentation, inspect canonical example source, find and reuse registry primitives and example scenes, serve those same docs, examples, and registry items over MCP, diagnose your local GPU environment, and set up the native runtime for Node.js workflows.

## Installation and usage

The CLI ships with the `vgpu` package, so no separate installation is required. Run any command with `npx vgpu`:

```terminal
npx vgpu <command> [args] [flags]
npx vgpu --help
npx vgpu --version
```

The `examples` and `registry` commands never execute fetched code.

To read the package API, use `docs`. To reuse a rendering technique or a working scene, use `registry`.

## Command inventory

| Command | Dispatcher description |
| --- | --- |
| `check` | Validate and reflect a WGSL file as JSON |
| `docs` | Explore bundled VGPU documentation |
| `examples` | Inspect canonical gallery source (never executes code) |
| `registry` | Find and reuse verified primitives and example scenes (never executes code) |
| `mcp` | Serve documentation, examples, and the registry as MCP tools over stdio |
| `snapshot` | Compare the representative GPU pixel snapshot |
| `install-dawn` | Download and verify the portable Node Dawn prebuild |
| `install-software-renderer` | Download and verify the portable CPU renderer |
| `doctor` | Verify this machine can render headless (JSON verdict + fixes) |
| `native` | Show native Metal tooling help and dispatch to the optional companion |

## native

Native tooling compiles WGSL for application-owned Metal code. Its command dispatcher loads the
optional `@vgpu/native` companion only for native operations; other vgpu commands and native help
do not load the compiler.

> Warning: Native tooling is under development. The dispatcher, help, `native doctor`,
> `native check`, `native build`, and `native verify` are tested using real local tarballs installed offline with
> dependency install scripts disabled; build coverage publishes to an initially absent destination.
> An external Swift consumer executes the published compute and render programs on this host.
> Install the optional `@vgpu/native` beta at the same exact RC version as `vgpu`.
> Pin versions and validate your build environment; a broad release compatibility matrix is not qualified.

```terminal
npx vgpu native --help
npx vgpu native check --help
```

The command surface is `doctor`, `check`, `build`, and `verify`. Project commands accept
`--config <file>` and default to `./vgpu.native.json` without searching parent directories. Native
execution uses Node.js 22. An absent or incompatible companion fails with a diagnostic, not a
successful no-op.

See [Build and verify a Metal package](/native/macos/metal/tooling/build) for the command contract,
exit codes, and current implementation boundaries. `vgpu native doctor` checks the Metal build
toolchain; it is separate from the headless Node.js rendering checks performed by `vgpu doctor`.

## check

The `vgpu check` command validates a WGSL file without running it. On success it prints the shader's reflection data as JSON; on failure it reports the validation errors and exits non-zero. Use it to catch shader problems early, in your editor, pre-commit hooks, or CI.

```text
Usage: vgpu check <file.wgsl> [--require-validation]
```

| Flag | Argument |
| --- | --- |
| `--require-validation` | none |

Device-backed WGSL validation runs in `resolveShader`'s default `"auto"` mode: when this machine has a WebGPU device, invalid WGSL fails the command; when it does not, `check` warns once on stderr and still reports reflection. Pass `--require-validation` (or set `VGPU_VALIDATE=require`) to fail instead of degrading — useful in CI, where a missing device would otherwise silently reduce `check` to a parse-and-reflect pass. The JSON payload includes a `validation` object (`{ mode, attempted, ok, skipped? }`) describing exactly what ran, and error payloads carry `fix`/`where` when the underlying error provides them.

A failing device check never costs you the rest of the document: when validation rejects the shader (or, under `--require-validation`, when no device could be acquired), `check` still prints the full payload — `diagnostics`, `reflection` and `wgsl` — and reports the failure as `validation.error` (`{ code, message, fix?, where?, ... }`) with `ok: false`, exiting 1. So the JSON contract is the same whether or not the machine running `check` has a WebGPU device; only `validation` differs. Resolution failures (a missing import, a module that declares bindings, an invalid `VGPU_VALIDATE`) remain hard errors: they print a single error object on stderr with no payload.

```terminal
npx vgpu check ./shaders/main.wgsl
npx vgpu check ./shaders/main.wgsl --require-validation
VGPU_VALIDATE=require npx vgpu check ./shaders/main.wgsl
```

## docs

The `vgpu docs` commands let you explore the vgpu documentation from the terminal. The full corpus — API reference and guides — ships inside the package, so every query runs locally and works offline. Use `ls` to browse the documentation tree, `cat` to print a page or symbol, `grep` to search across content, and `find` to look up the page to read next by name, keyword, or phrase.

```text
Usage: vgpu docs <command> [args] [flags]

Start here: vgpu docs cat getting-started.md   (the guide for using the latest API correctly)

Commands:
  ls [path]                  List packages or docs under a virtual path
  cat <path|symbol>          Print docs by virtual path or unique symbol
  grep [-i] [--package <pkg>] <pattern>
                             Search docs content; case-sensitive unless -i is used
  find <query>               Find symbols and docs paths by substring
  path <symbol|path>         Resolve a symbol or virtual path for shell usage
  symbols                    List indexed symbols
  help                       Show this help

Examples:
  vgpu docs cat getting-started.md
  vgpu docs ls /guides
  vgpu docs ls
  vgpu docs cat /@vgpu/core/Buffer.docs.md
  vgpu docs grep -i --package @vgpu/wgsl minify
  vgpu docs path Buffer
```

### docs cat

```terminal
npx vgpu docs cat <path|symbol>
npx vgpu docs cat /@vgpu/core/Buffer.docs.md
```

### docs find

```terminal
npx vgpu docs find <query>
npx vgpu docs find buffer
npx vgpu docs find "wgsl loader"
```

Every whitespace-separated word in the query must match, so multi-word phrases
narrow the result instead of returning nothing. `find` looks at symbol names,
doc paths, page titles, and the search keywords a page declares; only when that
finds nothing does it fall back to searching page bodies, which is what makes
prose (`"typescript wgsl import"`) and error codes
(`VGPU-WGSL-PKG-NOTFOUND`) resolve to a page. Use `grep` when you want every
content match with its line, and `find` when you want the page to read next.
Results are ranked best-match-first and capped at 20; a truncated response ends
with a line telling you how many matches were hidden so you can add a word.

### docs grep

```terminal
npx vgpu docs grep [-i] [--package <pkg>] <pattern>
npx vgpu docs grep -i --package @vgpu/wgsl minify
```

| Flag | Argument |
| --- | --- |
| `-i` | none |
| `--package` | `<pkg>` |

### docs help

```terminal
npx vgpu docs help
npx vgpu docs --help
```

### docs ls

```terminal
npx vgpu docs ls [path]
npx vgpu docs ls /guides
```

### docs path

```terminal
npx vgpu docs path <symbol|path>
npx vgpu docs path Buffer
```

### docs symbols

```terminal
npx vgpu docs symbols
```

## doctor

The `vgpu doctor` command verifies that the current machine can render headless with vgpu. It runs its checks end to end — including a real render unless you pass `--no-render` — and prints a JSON verdict with suggested fixes. The command exits `0` when the environment is healthy and non-zero when it is not.

```text
Usage: vgpu doctor [--no-render] [--pretty]

Diagnose whether this machine can render headless with vgpu/node. JSON is written by default.
```

| Flag | Argument |
| --- | --- |
| `--no-render` | none |
| `--pretty` | none |

```terminal
npx vgpu doctor
npx vgpu doctor --no-render
npx vgpu doctor --pretty
```

## examples

The `vgpu examples` commands let you search and inspect the source code of the vgpu example gallery without cloning the repository. Use `search` to find examples, `show` to list an example's files and metadata, `cat` to print a single file, and `pull` to copy an example's complete source into a local directory.

```text
vgpu examples — inspect canonical gallery source (never executes code)

Official origin: https://vgpu.sh

Usage:
  vgpu examples search <query> [--any] [--limit <n>] [--revision <sha256>] [--offline] [--pretty]
  vgpu examples show <id> [--revision <sha256>] [--offline] [--pretty]
  vgpu examples cat <id> <path> [--revision <sha256>] [--offline] [--json]
  vgpu examples pull <id> --out <directory> [--revision <sha256>] [--offline] [--force] [--pretty]
  vgpu examples cache path
  vgpu examples cache clear

Canonical agent invocation: npx vgpu examples ...
```

### examples search

```terminal
npx vgpu examples search <query>
npx vgpu examples search "raymarching hdr" --any --limit 10 --pretty
```

| Flag | Argument or range |
| --- | --- |
| `--any` | none |
| `--limit` | integer `<n>` from `1` to `100`; default `20` |
| `--revision` | lowercase `<sha256>` |
| `--offline` | none |
| `--pretty` | none |

### examples show

```terminal
npx vgpu examples show <id>
npx vgpu examples show raymarched-fractal --pretty
```

| Flag | Argument |
| --- | --- |
| `--revision` | lowercase `<sha256>` |
| `--offline` | none |
| `--pretty` | none |

### examples cat

```terminal
npx vgpu examples cat <id> <path>
npx vgpu examples cat raymarched-fractal renderer.ts
npx vgpu examples cat raymarched-fractal renderer.ts --json
```

| Flag | Argument |
| --- | --- |
| `--revision` | lowercase `<sha256>` |
| `--offline` | none |
| `--json` | none |

### examples pull

```terminal
npx vgpu examples pull <id> --out <directory>
npx vgpu examples pull raymarched-fractal --out ./fractal --pretty
```

| Flag | Argument |
| --- | --- |
| `--out` | required `<directory>` |
| `--revision` | lowercase `<sha256>` |
| `--offline` | none |
| `--force` | none |
| `--pretty` | none |

### examples cache

```terminal
npx vgpu examples cache path
npx vgpu examples cache clear
```

### Revision and offline fields

| Input or output | Value |
| --- | --- |
| `--revision` | Immutable lowercase SHA-256 revision |
| `--offline` | No network requests; requires previously verified cached data |
| `lastVerifiedAt` | Included in applicable structured offline results |

### Exit codes

| Code | Error class |
| --- | --- |
| `0` | success |
| `2` | `VGPU-EXAMPLES-USAGE` |
| `3` | `VGPU-EXAMPLES-NOT-FOUND` |
| `4` | `VGPU-EXAMPLES-NETWORK` |
| `5` | `VGPU-EXAMPLES-INTEGRITY` and incompatible API errors |
| `6` | `VGPU-EXAMPLES-DESTINATION-EXISTS` |
| `7` | `VGPU-EXAMPLES-FILESYSTEM` |

## registry

The `vgpu registry` commands find and reuse source from the [vgpu registry](https://vgpu.sh/registry): primitives, which are single rendering techniques, and examples, which are scenes built from them. Search by the effect you need, read what the host renderer must supply, and copy only the relevant source into a new directory. Prefer a primitive when extending an existing renderer and an example when starting a scene.

`registry` is separate from `examples`, whose commands and output are unchanged. A CLI that provides it lists `registry` in `vgpu --help`; with an older installed CLI, use `examples` instead of upgrading the project only to get this command.

```text
vgpu registry — find and reuse verified primitives and example scenes (never executes code)

Registry origin: https://vgpu.sh (stable) or https://canary.vgpu.sh (release candidates)

Usage:
  vgpu registry search [query] [--kind primitive|example] [--category <name>]
                       [--uses <primitive-id>] [--limit <n>] [--cursor <token>] [--pretty]
  vgpu registry show <id> [--full] [--pretty]
  vgpu registry cat <id> <path> [--lines <start:end> | --match <literal>] [--json] [--pretty]
  vgpu registry pull <id>... --out <new-directory> [--dry-run] [--pretty]
```

### Add a technique to an existing renderer

To add whitecaps to an existing ocean, search for `whitecaps`. Read the foam primitive's inputs before copying it. Your existing ocean can provide the displacement texture, so you don't need a second ocean simulation.

```terminal
npx vgpu registry search whitecaps --kind primitive
npx vgpu registry show primitive:jacobian-foam
npx vgpu registry cat example:realistic-ocean realistic-ocean.ts --match 'foam.encode'
npx vgpu registry pull primitive:jacobian-foam --out ./src/foam --dry-run
npx vgpu registry pull primitive:jacobian-foam --out ./src/foam
```

The search matches the `whitecaps` alias of the foam primitive and suggests the next command in `next`:

```json
{
  "schemaVersion": 1,
  "operation": "search",
  "vgpuVersion": "0.6.0",
  "results": [
    {
      "id": "primitive:jacobian-foam",
      "kind": "primitive",
      "title": "Jacobian foam",
      "category": "water",
      "summary": "Foam that appears where waves break and stays for a few seconds while it fades.",
      "matchedOn": ["alias"],
      "canPull": true
    }
  ],
  "total": 1,
  "next": [["registry", "show", "primitive:jacobian-foam"]]
}
```

Use the ID that search returns. When you already know an ID, go straight to `pull --dry-run`; `search`, `show`, and `cat` are not prerequisites. Check the dry run's `files`, `packages`, and `conflicts`, then run the same command without `--dry-run`. The pull writes only the foam primitive, in a directory named after its slug:

```text
src/foam/
  jacobian-foam/
    LICENSE
    README.md
    jacobian-foam.ts
    jacobian-foam.wgsl
    passes/accumulate.wgsl
```

After the pull, install any listed packages yourself, import from the reported `entrypoints`, and verify the result by rendering in your project.

### Start from a scene

`show` on an example lists the primitives the scene imports directly in `uses`. A pull also includes what those primitives use, each item once.

```terminal
npx vgpu registry show example:realistic-ocean
npx vgpu registry pull example:realistic-ocean --out ./ocean --dry-run
```

`example:realistic-ocean` uses six primitives directly and its pull resolves to seven: `microfacet-water` uses `ggx-microfacet-brdf`, and `sky-view-lut` is included once although both the scene and `raymarched-cloud-layer` use it. Under `--out`, each primitive is written to `<slug>/` and each scene to `examples/<slug>/`, so the relative imports in the source keep working without rewriting:

```text
ocean/
  examples/realistic-ocean/
  fft-ocean/
  ggx-microfacet-brdf/
  jacobian-foam/
  microfacet-water/
  pyramid-bloom/
  raymarched-cloud-layer/
  sky-view-lut/
```

A scene is source to adapt, not a standalone application: the pull contains no site wrappers, demos, or tests.

### Item IDs

Results always name an item as `kind:slug`, such as `primitive:jacobian-foam` or `example:realistic-ocean`. A bare slug is accepted only when it is unique in the current catalogue. When a primitive and an example share a slug, the command fails with exit code `2` and lists both candidates.

### registry search

```terminal
npx vgpu registry search [query]
npx vgpu registry search whitecaps --kind primitive
npx vgpu registry search ocean --limit 20 --pretty
npx vgpu registry search --uses primitive:jacobian-foam
```

| Flag | Argument or range |
| --- | --- |
| `--kind` | `primitive` or `example` |
| `--category` | `<name>`, a `category` value from the results |
| `--uses` | `<primitive-id>`; only items that use this primitive directly |
| `--limit` | integer `<n>` from `1` to `50`; default `8` |
| `--cursor` | `<token>`, the `nextCursor` of the previous page |
| `--pretty` | none |

`search` posts the query and filters to the registry and fetches one page, not the full catalogue. Use public terms only: if no item matches every word, the registry automatically sends the query to Vercel AI Gateway for embedding. Without a query it browses without using embeddings.

`match` is `keyword`, `semantic` (up to three suggestions) or `none`. If embeddings are unavailable, `semanticUnavailable: true` accompanies an empty result. For keyword results, `matchedOn` lists matching fields; suggestions use `semantic`. An exact ID or slug ranks first, followed by matches in the slug, effect aliases such as `whitecaps`, exported names, title, tags, category, summary, and related primitives and scenes. Each row of `results` has `id`, `kind`, `title`, `category`, `summary`, `matchedOn`, `canPull`, and a `blockedReason` when the item cannot be pulled. The response also reports `total` and, when more results remain, `nextCursor`.

Pass `nextCursor` to `--cursor` with the same query and filters. A cursor stops working when the catalogue changes; restart the search without it. A search with no matches succeeds with an empty `results` array.

### registry show

```terminal
npx vgpu registry show <id>
npx vgpu registry show primitive:jacobian-foam --pretty
npx vgpu registry show example:realistic-ocean --full
```

| Flag | Argument |
| --- | --- |
| `--full` | none |
| `--pretty` | none |

`show` returns one integration brief instead of every source file: `exports`, the `inputs` the caller must provide, `integration` notes such as call order, `uses`, `usedBy`, the npm `packages` the source imports, `entrypoints`, `files` with their roles, licence `notices`, and an `estimatedPull` with the item, file, and byte counts of a pull. `uses` lists code imports, not related techniques. `usedBy` holds at most five consumers and `usedByCount` the total; list them all with `registry search --uses <id>`. `--full` adds the description, aliases, every consumer, and the size and SHA-256 of each file.

### registry cat

```terminal
npx vgpu registry cat <id> <path>
npx vgpu registry cat primitive:jacobian-foam README.md
npx vgpu registry cat example:realistic-ocean realistic-ocean.ts --lines 1:40
npx vgpu registry cat example:realistic-ocean realistic-ocean.ts --match 'foam.encode'
```

| Flag | Argument |
| --- | --- |
| `--lines` | `<start:end>`, 1-based and inclusive; cannot be combined with `--match` |
| `--match` | `<literal>`, one line of 1 to 200 characters |
| `--json` | none |
| `--pretty` | none; requires `--json` or `--match` |

`cat` prints one verified UTF-8 file listed by `show`. Without `--json` or `--match` it writes the raw text. `--match` treats its value as literal text, never as a pattern, and returns JSON whose `content` holds up to five matching lines, each with three lines of context and prefixed by its line number. JSON output has `id`, `path`, `sha256`, `content`, and `truncated`, which is `true` when part of the file or some matches were left out.

### registry pull

```terminal
npx vgpu registry pull <id>... --out <new-directory>
npx vgpu registry pull primitive:jacobian-foam --out ./src/foam --dry-run
npx vgpu registry pull primitive:jacobian-foam primitive:fft-ocean --out ./src/water
```

| Flag | Argument |
| --- | --- |
| `--out` | required `<new-directory>`, including with `--dry-run` |
| `--dry-run` | none |
| `--pretty` | none |

`pull` writes one deduplicated source tree for up to 50 IDs and everything they use into a directory that does not exist yet. It never installs packages, edits `package.json`, overwrites an existing directory, or runs downloaded code, and there is no `--force`. Every file is verified against its manifest before anything is written, and the directory is published in one step, so a failed pull leaves no partial tree. Writing is supported on Linux and macOS.

`--dry-run` performs the same resolution and checks without writing. Both forms return:

| Field | Value |
| --- | --- |
| `roots` | The requested items as `kind:slug` |
| `resolved` | The roots and everything they use, each once |
| `files` | `path` relative to `--out`, `role`, `size`, and `sha256` for each file |
| `packages` | npm packages the source imports; install them yourself |
| `requirements` | Inputs and integration notes by item, including runtime assets you must supply |
| `entrypoints` | WGSL and TypeScript files of the requested items |
| `notices` | Licence notices that apply to the source |
| `conflicts` | Reasons the pull cannot run, such as an existing destination or an item that cannot be pulled |
| `canApply` | `true` when `conflicts` is empty |
| `totals` | Item, file, and byte counts |
| `destination` | The absolute output directory |
| `written` | `false` for a dry run, `true` after a pull |

A dry run that can be applied also returns `applyArgs`, the arguments of the equivalent pull to pass after `vgpu`. A dry run that finds a conflict still exits `0`, with `canApply: false` and no `applyArgs`; the same pull without `--dry-run` fails. A dry run is a preview, not a reservation: the pull resolves the current catalogue again and rechecks the destination.

### Output and errors

Every command reads the current published catalogue; there are no revision, offline, or cache options. Results are compact JSON on stdout, or indented with `--pretty`, except for raw `cat` output. Each result has `schemaVersion`, `operation`, and `vgpuVersion`, the version the catalogue was built with. When that differs from the installed CLI, a `warning` asks you to check compatibility; nothing in your project is upgraded. Most results include `next`, a short list of suggested follow-up argument vectors.

Errors are a JSON object on stderr with a stable `VGPU-REGISTRY-*` code, a message, and optional `details`:

| Code | Error class |
| --- | --- |
| `0` | success |
| `2` | invalid arguments or an ambiguous ID: `VGPU-REGISTRY-USAGE`, `VGPU-REGISTRY-AMBIGUOUS-ID` |
| `3` | missing item or file: `VGPU-REGISTRY-NOT-FOUND` |
| `4` | transport failure or unavailable registry content |
| `5` | incompatible or unverified content, or an item that cannot be pulled: `VGPU-REGISTRY-INTEGRITY`, `VGPU-REGISTRY-BLOCKED` |
| `6` | the output directory already exists: `VGPU-REGISTRY-DESTINATION-EXISTS` |
| `7` | `VGPU-REGISTRY-FILESYSTEM` |

If a file changes in the catalogue during a pull, the command stops before writing; repeat it.

## mcp

VGPU exposes the docs, examples, and registry behavior as three typed MCP tools:

- `docs` supports `search`, `read`, `resolve`, `list`, `grep`, and `symbols` operations against the documentation bundled with the package.
- `examples` supports `search`, `show`, and `read`. On Linux and macOS, the local stdio transport also supports `download`.
- `registry` supports `search`, `show`, `read`, and `plan`, which correspond to `vgpu registry search`, `show`, `cat`, and `pull --dry-run`. On Linux and macOS, the local stdio transport also supports `download`. See the [MCP guide](mcp.docs.md) for its inputs.

The `docs` and `examples` `read` operations are paginated for transport-safe responses. They accept an optional UTF-16 `offset` and `limit`; `limit` defaults to and cannot exceed 65,536 code units. When more content remains, structured output includes `truncated: true` and the `nextOffset` to request.

Use the public, read-only Streamable HTTP endpoint when an agent only needs to inspect content:

```text
https://vgpu.sh/api/mcp
```

The hosted endpoint is stateless and implements the modern MCP 2026-07-28 transport. Configure clients for automatic or modern protocol negotiation; legacy session-based HTTP is intentionally rejected because a request may be served by any deployment instance. The endpoint is also advertised at `https://vgpu.sh/.well-known/mcp.json`.

Start the stdio server without filesystem writes when an agent is running locally:

```terminal
npx vgpu mcp
```

Bare stdio exposes the same read-only operations as HTTP. To enable `download` on Linux or macOS, explicitly select its output boundary in one of three ways:

```terminal
# Project-scoped clients that launch the server from the project directory
npx vgpu mcp --project-from-cwd

# A fixed project directory
npx vgpu mcp --output-dir /absolute/path/to/project

# A host-managed environment
VGPU_MCP_OUTPUT_DIR=/absolute/path/to/project npx vgpu mcp
```

`--output-dir` and `VGPU_MCP_OUTPUT_DIR` must name an existing absolute directory; VGPU canonicalizes it before serving. An explicit CLI selector overrides the environment variable, and `--output-dir` cannot be combined with `--project-from-cwd`. Without one of these configurations, `download` is omitted from the tool schema of both `examples` and `registry`, and `registry` `plan` accepts no `destination`.

The agent supplies a normalized relative destination beneath that boundary:

```json
{
  "operation": "download",
  "id": "gradient",
  "destination": "examples/gradient"
}
```

Absolute destinations, dot segments, encoded paths, backslashes, control characters, the boundary directory itself, and existing destinations are rejected. Successful structured output reports the canonical absolute `destination`. VGPU coordinates concurrent VGPU writers with a lock and never exposes the human-operated `vgpu examples pull --force` behavior through MCP. Node does not expose a portable atomic no-replace rename for directories, so another process with write access to the output directory must not concurrently claim the same destination during final publication.

Use project-scoped Claude Code (`.mcp.json`) or Cursor (`.cursor/mcp.json`) configuration with `--project-from-cwd` only when that client launches the command from the project directory:

```json
{
  "mcpServers": {
    "vgpu": {
      "command": "npx",
      "args": ["-y", "vgpu", "mcp", "--project-from-cwd"]
    }
  }
}
```

Codex can use the same project-scoped pattern in `.codex/config.toml` when Codex launches the MCP process from the active workspace; omitting `cwd` preserves that inherited working directory:

```toml
[mcp_servers.vgpu]
command = "npx"
args = ["-y", "vgpu", "mcp", "--project-from-cwd"]
```

For global MCP configuration, use a fixed `--output-dir` or set `VGPU_MCP_OUTPUT_DIR` in the server environment. Claude Code and Codex MCP configurations load inside Conductor. Cursor reads `.cursor/mcp.json` only after you open the Conductor workspace in Cursor. Conductor does not define a separate MCP format. There is no cross-editor MCP convention that safely grants a local server write access to whichever workspace is currently active, so VGPU does not infer one. On Windows, the stdio server remains read-only even when an output boundary is configured because the CLI cannot provide the same safe publication guarantees there.

## install-dawn

The `vgpu install-dawn` command downloads and verifies the portable Dawn prebuild, the native WebGPU implementation vgpu uses to render in Node.js. Run it when `vgpu doctor` reports a missing Dawn runtime.

```text
Usage: vgpu install-dawn

Download and verify the portable Dawn binary for this platform.
Honors GH_TOKEN/GITHUB_TOKEN and VGPU_CACHE_DIR.
```

```terminal
npx vgpu install-dawn
```

## install-software-renderer

The `vgpu install-software-renderer` command downloads and verifies a portable CPU renderer. Use it on machines without a usable GPU — such as CI runners or headless servers — so vgpu can still render.

```text
Usage: vgpu install-software-renderer

Download and sha256-verify the portable CPU software renderer for this platform.
Honors VGPU_CACHE_DIR.
```

```terminal
npx vgpu install-software-renderer
```

## snapshot

The `vgpu snapshot` command is an internal self-test used by vgpu's own CI: it renders a scene built into the CLI inside the Docker GPU harness (`VGPU_DOCKER_TEST=1`) and compares the pixels against a committed baseline to catch toolchain regressions. To verify that your machine is set up correctly, use `vgpu doctor` instead.

```text
Usage: vgpu snapshot [--ci] [--update] [--baseline <path>]
```

`VGPU_DOCKER_TEST=1` is required.

| Flag | Argument |
| --- | --- |
| `--ci` | none |
| `--update` | none |
| `--baseline` | `<path>` |

```terminal
VGPU_DOCKER_TEST=1 npx vgpu snapshot --ci
VGPU_DOCKER_TEST=1 npx vgpu snapshot --update
VGPU_DOCKER_TEST=1 npx vgpu snapshot --baseline <path>
```

## Global options

| Flag | Shorthand | Output |
| --- | --- | --- |
| `--help` | `-h` | CLI help |
| `--version` | `-v` | installed CLI version |

```terminal
npx vgpu --help
npx vgpu --version
```
