// The repository skill is deliberately version-neutral. API and workflow documentation ships in
// the public `vgpu` package, so the skill only routes agents to the CLI from the version installed
// in the project. Authored, version-neutral scene and asset guidance lives alongside this router. This keeps
// `npx skills add vercel-labs/vgpu` safe even while the default branch contains unreleased work.

const SKILL = `---
name: vgpu
description: >-
  Build, debug, test, and optimize WebGPU projects using vgpu, its CLI, or @vgpu packages.
  Use for vgpu API questions, WGSL workflows, browser or Node rendering, integrations,
  testing, performance work, and Blender asset modeling, baking, and runtime integration.
---

# vgpu

Treat the documentation bundled with the target project's installed \`vgpu\` package as the
authority for that project. This skill is intentionally version-neutral: do not infer API shapes
from the skill's Git revision, remembered APIs, the repository default branch, hosted docs, or a
hosted MCP server when local package docs are available.

The public skill install command has no branch pin:

\`\`\`sh
npx skills add vercel-labs/vgpu
\`\`\`

## 3D scenes

If you need to work with 3D scenes, read [Scene composition](./scene.md) before implementing
scene hierarchies, transforms, instances, cameras, or animation and physics integration.

## Blender assets

For Blender modeling, high/low-poly workflows, normal or ambient occlusion baking, LODs, and
asset validation, read [Blender assets](blender/index.md). That guide links to focused references
for shape and assembly or baking diagnostics; load them when the task needs them. Its authoring
guidance is independent of the vgpu version. For runtime API work, use the package docs below.

## Select the package version

Run the project-local \`vgpu\` executable from the workspace that owns the dependency. First check
the relevant package manifest and lockfile, then confirm which local CLI you resolved without
allowing the package manager to download a missing command:

\`\`\`sh
pnpm exec vgpu --version
npm exec --no -- vgpu --version
\`\`\`

Use a local-only equivalent for other package managers, such as \`yarn exec vgpu --version\` or an
already resolved \`node_modules/.bin/vgpu\`. Commands such as bare \`npx vgpu\` or \`bunx vgpu\`
may download a missing package, so do not use them for local version discovery. npm's \`--offline\`
is also insufficient because it can install a missing package from cache. Do not replace an
installed version merely to read newer documentation.

If a package manifest or lockfile selects \`vgpu\` but the local binary is unavailable, treat the
dependency tree as incomplete rather than unversioned. Restore the project's locked dependencies
when installation is within scope. For read-only access, the exact selected version can be invoked
explicitly instead:

\`\`\`sh
npx -y vgpu@<selected-version> docs cat getting-started.md
\`\`\`

Do not substitute \`@latest\` for a selected stable, RC, or other prerelease. Only when neither the
project nor the user has selected a vgpu version, default to the explicit stable tag:

\`\`\`sh
npx -y vgpu@latest docs cat getting-started.md
\`\`\`

When adding a previously unselected dependency is part of the requested work, install
\`vgpu@latest\` with the project's package manager. Use \`vgpu@next\`, an RC, or any other
prerelease only when the user or the existing project explicitly selected that prerelease;
preserve an exact requested version.

## Route through the bundled docs

Ask the resolved local CLI what documentation its version supports, then load only the pages
needed for the task:

\`\`\`sh
pnpm exec vgpu docs --help
pnpm exec vgpu docs ls
pnpm exec vgpu docs cat getting-started.md
pnpm exec vgpu docs find "<topic, symbol, or error code>"
pnpm exec vgpu docs grep -i "<term>"
pnpm exec vgpu docs cat "<path or symbol>"
\`\`\`

Adapt \`pnpm exec\` to a no-install command for the project's package manager, but keep using its
local binary; with npm, retain \`npm exec --no -- vgpu\` for every docs command. Start with getting
started for unfamiliar projects, use \`find\` for task or symbol discovery, use \`grep\` for details
mentioned inside pages, and \`cat\` every relevant guide and API page before changing code. Let
\`docs --help\` from that installed version define the available commands.

When upgrading a project, record its previous version before changing dependencies. After selecting
the authorized target version, run \`docs ls /migrations\` through that version's local CLI and read
the intervening version guides in order. Each guide identifies affected usage and verification steps;
skip changes already applied, including when moving between RCs of the same release. Older packages
may not bundle migration guides: report that absence and consult the exact release's notes instead
of silently substituting the current hosted docs.

For MCP-based lookup, start \`vgpu mcp\` through the same project-local executable so it serves the
same bundled corpus. A hosted MCP server is a convenience for current stable documentation, not
the authority for a project pinned to another version.

If the installed docs do not contain a proposed API or workflow, do not invent it or silently
switch versions. Report the mismatch and change versions only when the user's task authorizes it.

## Reuse a technique or a scene

Check the project-local \`vgpu --help\`. If it lists \`registry\`, read \`vgpu registry --help\`.
Search for the effect, not just an API name. Prefer a primitive for an existing renderer and
an example for a complete scene. Keep the qualified ID from the result: the same slug can name both.

\`\`\`sh
pnpm exec vgpu registry search "<effect>"  # both kinds; optionally --examples or --primitives
pnpm exec vgpu registry show <id>
pnpm exec vgpu registry cat <id> <path>
pnpm exec vgpu registry pull <id> --out <new-directory> --dry-run
\`\`\`

Check required inputs, packages, notices and file conflicts. Inspect only the source you need.
When authorized, pull without \`--dry-run\` into a new directory, compare the written paths with
the preview, then verify imports and render in the target project. Never overwrite existing work.
If the installed CLI lacks \`registry\`, browse https://vgpu.sh/registry instead.
Do not upgrade the project just to access the registry.
`;

// These skill resources are authored in place, not generated from the versioned CLI corpus.
// Share the ownership boundary between regeneration and drift checking.
export function isAuthoredSkillPath(relativePath) {
  return relativePath === "scene.md" || relativePath === "blender" || relativePath.startsWith("blender/");
}

/** @returns {Map<string, string>} relative skill path to file content */
export function buildSkill() {
  return new Map([["SKILL.md", SKILL]]);
}
