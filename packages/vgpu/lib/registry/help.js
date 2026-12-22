export const registryHelp = `vgpu registry — find and reuse verified primitives and example scenes (never executes code)

Registry origin: https://vgpu.sh (stable) or https://canary.vgpu.sh (release candidates)

Usage:
  vgpu registry search [query] [--examples | --primitives] [--category <name>]
                       [--uses <primitive-id>] [--limit <n>] [--cursor <token>] [--pretty]
  vgpu registry show <id> [--full] [--pretty]
  vgpu registry cat <id> <path> [--lines <start:end> | --match <literal>] [--json] [--pretty]
  vgpu registry pull <id>... --out <new-directory> [--dry-run] [--pretty]

Commands:
  search   Sends public search terms to the registry. Unmatched queries go to AI Gateway.
           Returns both kinds by default. Filter with --examples or --primitives.
           --kind example and --kind primitive are also accepted.
           Ranked summaries. Without a query it browses. 8 results by default, 1-50 per page;
           pass the returned nextCursor to --cursor for the next page.
  show     One integration brief: exports, inputs, call order, uses, usedBy, packages and files.
           --full adds the complete manifest.
  cat      Verified UTF-8 source or README. --lines is 1-based and inclusive, such as 1:20.
           --match treats its value as literal text, never as a pattern, and returns
           line-numbered excerpts with context.
  pull     Write one deduplicated source tree for every id and what it uses into a new
           directory. --dry-run returns the same plan without writing anything.

IDs are kind:slug, such as primitive:jacobian-foam or example:realistic-ocean. A bare slug is
accepted only when it is unique. Use the id that search returns.

Output is compact JSON on stdout (--pretty indents it) and typed JSON errors on stderr.
cat prints the raw text unless --json or --match is given.
pull never installs packages, edits package.json, overwrites an existing directory, or runs
downloaded code. Preview with --dry-run first.

Example: add whitecaps to an existing ocean
  npx vgpu registry search whitecaps --primitives
  npx vgpu registry show primitive:jacobian-foam
  npx vgpu registry cat example:realistic-ocean realistic-ocean.ts --match 'foam.encode'
  npx vgpu registry pull primitive:jacobian-foam --out ./src/foam --dry-run
  npx vgpu registry pull primitive:jacobian-foam --out ./src/foam

To read the package API instead, use: npx vgpu docs find "<symbol>"

Exit codes: 2 invalid arguments or ambiguous id, 3 missing item or file, 4 transport,
5 incompatible or unverified content, 6 output conflict, 7 filesystem.
`;
