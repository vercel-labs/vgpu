// Command-line entry to the docs-example tools used by the vgpu-example-builder skill.
//
//   node scripts/agent-tools/example/cli.ts thumbnail <slug> [--repeat 2]
//   node scripts/agent-tools/example/cli.ts verify <slug> [--no-typecheck]
//   node scripts/agent-tools/example/cli.ts bundle [<slug>] [--no-ci]
//
// Prints a JSON report. Rendered thumbnails land in .context/thumbs/<slug>/metal-<n>/; read the PNG
// paths in the report to look at them.
import path from "node:path";
import { bundleReport } from "./bundle.ts";
import { renderThumbnailPreview } from "./thumbnail.ts";
import { verifyExample } from "./verify.ts";

const usage = "usage: node scripts/agent-tools/example/cli.ts thumbnail <slug> [--repeat 2] | verify <slug> [--no-typecheck] | bundle [<slug>] [--no-ci]";
const [command, ...rest] = process.argv.slice(2);
const flags = new Set(rest.filter((arg) => arg.startsWith("--")));
const positional = rest.filter((arg, index) => !arg.startsWith("--") && rest[index - 1] !== "--repeat");
const slug = positional[0];
const root = process.cwd();

function fail(message: string): never {
  console.error(message);
  process.exit(2);
}
if (slug !== undefined && !/^[a-z0-9-]+$/.test(slug)) fail(`invalid slug "${slug}"\n${usage}`);

let result: unknown;
let ok = true;
if (command === "thumbnail") {
  if (!slug) fail(usage);
  const repeatIndex = rest.indexOf("--repeat");
  const repeat = repeatIndex === -1 ? 1 : Number(rest[repeatIndex + 1]);
  if (repeat !== 1 && repeat !== 2) fail("--repeat must be 1 or 2");
  const { report } = await renderThumbnailPreview(root, slug, repeat);
  const dir = path.join(".context/thumbs", slug, "metal-1");
  result = { ...report, files: { card: path.join(dir, `${slug}.card.png`), hero: path.join(dir, `${slug}.hero.png`) } };
} else if (command === "verify") {
  if (!slug) fail(usage);
  const report = await verifyExample(root, slug, { typecheck: !flags.has("--no-typecheck") });
  ok = report.ok;
  result = report;
} else if (command === "bundle") {
  const report = await bundleReport(root, { slug, ci: !flags.has("--no-ci") }) as { ok?: boolean };
  ok = report.ok !== false;
  result = report;
} else {
  fail(usage);
}
console.log(JSON.stringify(result, null, 2));
if (!ok) process.exitCode = 1;
