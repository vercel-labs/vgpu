// Command-line entry to the preview capture: see a docs example running in headless Chrome with real
// WebGPU, drive it with scripted steps, and get screenshots. Used by the vgpu-example-builder and
// vgpu-example-reviewer skills, leads and humans.
//
//   node scripts/agent-tools/preview/cli.ts <slug> [--steps '<json array>' | --steps @steps.json]
//     [--width 1280] [--height 720] [--dpr 1] [--touch] [--settle 2500] [--path /examples/<slug>]
//     [--wait-for canvas] [--reduced-motion]
//   node scripts/agent-tools/preview/cli.ts --stop-server
//
// Prints the capture summary as JSON; PNGs land in .context/shots/<slug>/ (each shot's `file`).
// Steps are validated against schema.ts; at most 8 screenshot/burst steps per call.
import { readFile } from "node:fs/promises";
import { capturePreview, type CaptureStep } from "./capture.ts";
import { stopDocsServer } from "./docs-server.ts";
import { captureInputSchema, maxImages } from "./schema.ts";
import { imageSteps } from "./steps.ts";

const booleanFlags = new Set(["reduced-motion", "touch"]);
const args = process.argv.slice(2);
if (args[0] === "--stop-server") {
  if (args.length !== 1) {
    console.error("usage: node scripts/agent-tools/preview/cli.ts --stop-server");
    process.exit(2);
  }
  await stopDocsServer(process.cwd());
  console.log(JSON.stringify({ stopped: true }));
  process.exit(0);
}
const [slug, ...rest] = args;
if (!slug || slug.startsWith("--")) {
  console.error("usage: node scripts/agent-tools/preview/cli.ts <slug> [--steps <json|@file>] [--width n] [--height n] [--dpr n] [--touch] [--settle ms] [--path p] [--wait-for sel] [--reduced-motion] | --stop-server");
  process.exit(2);
}
const flags = new Map<string, string>();
for (let index = 0; index < rest.length; index++) {
  const name = rest[index].replace(/^--/, "");
  if (booleanFlags.has(name)) flags.set(name, "true");
  else flags.set(name, rest[++index] ?? "");
}
const stepsFlag = flags.get("steps");
const number = (name: string) => (flags.has(name) ? Number(flags.get(name)) : undefined);
const parsed = captureInputSchema.safeParse({
  slug,
  path: flags.get("path"),
  width: number("width"),
  height: number("height"),
  dpr: number("dpr"),
  touch: flags.has("touch") || undefined,
  settleMs: number("settle"),
  waitFor: flags.get("wait-for"),
  reducedMotion: flags.has("reduced-motion") || undefined,
  steps: stepsFlag ? JSON.parse(stepsFlag.startsWith("@") ? await readFile(stepsFlag.slice(1), "utf8") : stepsFlag) : undefined,
});
if (!parsed.success) {
  console.error(JSON.stringify({ status: "failed", error: "invalid input", issues: parsed.error.issues }, null, 2));
  process.exit(2);
}
const input = parsed.data;
const steps = (input.steps ?? []) as CaptureStep[];
if (imageSteps(steps) > maxImages) {
  console.error(`At most ${maxImages} screenshot/burst steps per call; got ${imageSteps(steps)}.`);
  process.exit(2);
}

const result = await capturePreview({
  root: process.cwd(),
  slug: input.slug,
  path: input.path,
  width: input.width ?? 1280,
  height: input.height ?? 720,
  dpr: input.dpr ?? 1,
  touch: input.touch ?? false,
  settleMs: input.settleMs ?? 2500,
  waitFor: input.waitFor ?? "canvas",
  reducedMotion: input.reducedMotion ?? false,
  steps,
});
console.log(JSON.stringify({ ...result, shots: result.shots.map(({ png: _png, ...shot }) => shot) }, null, 2));
