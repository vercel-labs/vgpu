// Keep this runner in the workflow sync lane. Both branches already use the same
// catalogue and reverse import graph for thumbnail comparisons.
import { execFileSync } from "node:child_process";
import { mkdirSync, writeFileSync } from "node:fs";
import { pathToFileURL } from "node:url";
import { affectedPreviews, loadItems } from "../../scripts/check-registry.mjs";

export function registryCommands(lane, items, scope) {
  const selected = new Set(scope && scope !== "all" ? affectedPreviews(items, JSON.parse(scope)) : items);
  if (lane === "proofs") {
    const render = ["--filter", "docs", "render:proof"];
    const downloads = items.filter((item) => item.apiOrder !== undefined);
    const proofs = downloads.filter((item) => selected.has(item));
    if (proofs.length === downloads.length) return [render];
    return proofs.map(({ slug }) => [...render, "--", "--only", slug]);
  }
  if (lane !== "workspace" && lane !== "registry") throw new Error(`Unknown test lane: ${lane}`);
  // Exclude only known, unaffected folders. Shared tests (e.g. page-support),
  // uncatalogued files and all non-registry workspace tests keep running.
  // catalogue.test.ts can assert reverse links from any other item (usedBy).
  const args = ["exec", "vitest", "run"];
  if (lane === "registry") args.push("apps/docs/registry");
  for (const item of items) {
    if (!selected.has(item)) args.push(`--exclude=apps/docs/${item.folder}/**/!(catalogue).test.ts`);
  }
  return [args];
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const lane = process.argv[2];
  const scope = process.env.VGPU_REGISTRY_CHANGED;
  const items = scope && scope !== "all" ? await loadItems() : [];
  const commands = registryCommands(lane, items, scope);
  if (lane === "proofs" && !commands.length) {
    // Keep the required artifact and its missing-file check for actual renders.
    const message = "No downloadable examples affected; no proofs to render.";
    console.log(message);
    mkdirSync("artifacts/example-renders", { recursive: true });
    writeFileSync("artifacts/example-renders/skipped.txt", `${message}\n`);
  }
  for (const args of commands) {
    const exclusions = args.filter((arg) => arg.startsWith("--exclude="));
    if (exclusions.length) {
      console.log(`${lane}: testing ${items.length - exclusions.length}/${items.length} registry items plus shared tests.`);
    } else {
      console.log(`pnpm ${args.join(" ")}`);
    }
    execFileSync("pnpm", args, { stdio: "inherit" });
  }
}
