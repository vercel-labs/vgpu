// Keep this beside ci.yml so a workflow-only sync to main can bring both files.
import { execFileSync } from "node:child_process";
import { existsSync } from "node:fs";
import { pathToFileURL } from "node:url";

function pathScope(path) {
  if (["README.md", "AGENTS.md", "CONTRIBUTING.md", "LICENSE"].includes(path) ||
      (path.startsWith(".github/guides/") && path.endsWith(".md"))) return "metadata";
  if (path.endsWith("/package.json")) return "full";
  if (path.startsWith("apps/factory/")) return "factory";
  if (path === "scripts/check-registry.mjs" || path === "scripts/check-registry.test.ts") return "render";
  if (path.startsWith("docs/")) return "site";
  if (path.startsWith("apps/docs/")) {
    // Docker tests the home prism, registry and example proofs. Treat shared
    // helpers, assets and new app directories as render inputs by default.
    if (path.endsWith(".md")) return "site";
    if (path.includes("/prism-background/") || /\.(wgsl|otf|ttf|png)$/.test(path)) return "render";
    return /^apps\/docs\/(app|components|content)\//.test(path) ? "site" : "render";
  }
  if (path.startsWith("examples/") && !path.startsWith("examples/next-wgsl/")) return "render";
  return "full";
}

export function ciScope(event, paths) {
  if (event !== "pull_request" || !paths.length) return "full";
  const scopes = new Set(paths.map(pathScope));
  if (scopes.size > 1) scopes.delete("metadata");
  if (scopes.has("render")) scopes.delete("site");
  return scopes.size === 1 ? [...scopes][0] : "full";
}

// Only pass validated folder names through Actions. Resolve the import graph in
// the test and render jobs, after dependencies are installed. Unknown inputs stay full.
export function previewScope(event, paths) {
  if (ciScope(event, paths) !== "render") return "all";
  const changed = new Set();
  for (const path of paths) {
    if (["metadata", "site"].includes(pathScope(path))) continue;
    if (/^apps\/docs\/lib\/(registry-(index|metas|slugs|example-pages)|example-thumbs|examples-source)\.generated\.ts$/.test(path)) continue;
    if (["apps/docs/lib/example-slugs.ts", "apps/docs/lib/example-components.ts"].includes(path)) continue;
    const source = /^apps\/docs\/(registry\/(?:examples\/)?[a-z0-9-]+)\//.exec(path);
    if (source) {
      if (["registry/examples", "registry/thumbnail-support"].includes(source[1])) return "all";
      changed.add(source[1]);
      continue;
    }
    const baseline = /^apps\/docs\/public\/(examples|registry)\/([a-z0-9-]+)\.(card|hero)\.png$/.exec(path);
    if (!baseline) return "all";
    // Registry cards cover both primitives and non-downloadable examples. A
    // primitive sharing a download's slug owns the public/registry card.
    const [, collection, slug] = baseline;
    const hasMeta = (folder) => existsSync(new URL(`../../apps/docs/${folder}/meta.ts`, import.meta.url));
    const example = `registry/examples/${slug}`;
    const primitive = `registry/${slug}`;
    changed.add(collection === "examples" || (!hasMeta(primitive) && hasMeta(example)) ? example : primitive);
  }
  return changed.size ? JSON.stringify([...changed].sort()) : "all";
}

// GitHub can rebuild the merge ref on a newer base than the event reports.
// Only narrow coverage for the exact merge of the expected PR head.
export function testedBase(revision, mergeSha, prHead) {
  const [commit, base, head, extra] = revision.trim().split(" ");
  return commit === mergeSha && head && head === prHead && !extra ? base : undefined;
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { GITHUB_EVENT_NAME: event, GITHUB_SHA: mergeSha, PR_HEAD_SHA: prHead } = process.env;
  let paths = [];
  if (event === "pull_request") {
    const revision = execFileSync("git", ["rev-list", "--parents", "-1", "HEAD"], { encoding: "utf8" });
    const base = testedBase(revision, mergeSha, prHead);
    if (base) {
      // A move from a package into docs still needs full CI.
      paths = execFileSync("git", ["diff", "--no-renames", "--name-only", "-z", base, "HEAD", "--"], {
        encoding: "utf8", maxBuffer: 32 * 1024 * 1024,
      }).split("\0").filter(Boolean);
    } else {
      console.warn("Cannot verify the tested PR merge; running full CI.");
    }
  }
  console.log(`previews=${previewScope(event, paths)}`);
  console.log(`scope=${ciScope(event, paths)}`);
}
