// Keep this beside ci.yml so a workflow-only sync to main can bring both files.
import { execFileSync } from "node:child_process";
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
// the preview job, after dependencies are installed. Unknown inputs stay full.
export function previewScope(event, paths) {
  if (ciScope(event, paths) !== "render") return "all";
  const changed = new Set();
  for (const path of paths) {
    if (["metadata", "site"].includes(pathScope(path))) continue;
    if (/^apps\/docs\/lib\/registry-(index|metas|example-pages)\.generated\.ts$/.test(path)) continue;
    const match = /^apps\/docs\/registry\/([a-z0-9-]+)\//.exec(path) ??
      /^apps\/docs\/public\/registry\/([a-z0-9-]+)\.(card|hero)\.png$/.exec(path);
    if (!match || match[1] === "thumbnail-support") return "all";
    changed.add(match[1]);
  }
  return changed.size ? JSON.stringify([...changed].sort()) : "all";
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const { GITHUB_EVENT_NAME: event, BASE_SHA: base } = process.env;
  let paths = [];
  if (event === "pull_request") {
    // Compare the tested merge tree to its base, not the last PR commit. Disable
    // rename detection so moving a package file into docs still selects full CI.
    if (!/^[a-f0-9]{40}$/.test(base)) throw new Error("Missing PR base SHA");
    paths = execFileSync("git", ["diff", "--no-renames", "--name-only", "-z", base, "HEAD", "--"], {
      encoding: "utf8", maxBuffer: 32 * 1024 * 1024,
    }).split("\0").filter(Boolean);
  }
  console.log(`previews=${previewScope(event, paths)}`);
  console.log(`scope=${ciScope(event, paths)}`);
}
