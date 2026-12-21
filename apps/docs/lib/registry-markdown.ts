import { applyMarkdownHeaders, createNotFoundResponse } from "@vercel/agent-readability";
import { readRegistryArtifact } from "./registry-api/store";
import { localizedSitePath, localizedSiteUrl, siteUrl } from "./site";

type Kind = "example" | "primitive";
type Entry = {
  kind: Kind;
  slug: string;
  id: string;
  title: string;
  uses: string[];
  exports: string[];
  canPull: boolean;
  blockedReason?: string;
};
type Manifest = {
  description: string;
  inputs: string[];
  integration: string[];
  packages: string[];
  notices: string[];
  files: { path: string }[];
};

// Use the same allowlisted artifacts as the public API; never read an arbitrary
// path from a route parameter or infer download eligibility from a licence.
async function entries(): Promise<Entry[]> {
  return JSON.parse(new TextDecoder().decode(await readRegistryArtifact("index.json"))).items;
}

function markdown(path: string, lang: string, body: string) {
  const headers = applyMarkdownHeaders(
    new Headers({
      "Cache-Control": "public, max-age=300, must-revalidate",
      "Content-Type": "text/markdown; charset=utf-8",
    }),
    { canonicalUrl: localizedSiteUrl(path, lang) },
  );
  return new Response(body, { headers });
}

function itemLink(item: Entry, lang: string) {
  return `[${item.title}](${localizedSiteUrl(`/${item.kind}s/${item.slug}.md`, lang)})`;
}

function listing(items: Entry[], lang: string) {
  return items
    .map((item) => `- ${itemLink(item, lang)} — \`${item.id}\`${item.canPull ? "" : " (inspect only)"}`)
    .join("\n");
}

export async function registrySitemap(lang: string) {
  const items = await entries();
  return [
    "## Registry",
    `[Search and browse](${localizedSiteUrl("/registry.md", lang)})`,
    ...(["example", "primitive"] as const).map((kind) => {
      const title = kind === "example" ? "Examples" : "Primitives";
      return `### [${title}](${localizedSiteUrl(`/${kind}s.md`, lang)})\n\n${listing(
        items.filter((i) => i.kind === kind),
        lang,
      )}`;
    }),
  ].join("\n\n");
}

export async function registryIndex(lang: string, kind?: Kind) {
  const path = kind ? `/${kind}s` : "/registry";
  const title = kind === "example" ? "Examples" : kind === "primitive" ? "Primitives" : "Registry";
  const items = (await entries()).filter((item) => !kind || item.kind === kind);
  const examples = localizedSiteUrl("/examples.md", lang);
  const primitives = localizedSiteUrl("/primitives.md", lang);
  const links = kind
    ? `[Registry](${localizedSiteUrl("/registry.md", lang)})`
    : `[Examples](${examples}) · [Primitives](${primitives})`;
  const search = siteUrl("/api/registry/v1/search");
  const body = `# ${title}

${links}

Primitives are reusable techniques. Examples are complete scenes. Follow an item link for inputs, dependencies and pull restrictions.

If your installed CLI lists \`registry\`, run \`npx vgpu registry search whitecaps\`.
Or POST JSON such as \`{"query":"whitecaps"}\` to \`${search}\`.
Use public terms only: unmatched descriptions can go to AI Gateway. See [OpenAPI](${siteUrl("/openapi.json")}).

${listing(items, lang)}
`;
  return markdown(path, lang, body);
}

export async function registryDetail(lang: string, kind: Kind, slug: string, readme?: (canPull: boolean) => string) {
  const path = `/${kind}s/${slug}`;
  const items = await entries();
  const item = items.find((i) => i.kind === kind && i.slug === slug);
  if (!item)
    return createNotFoundResponse(localizedSitePath(`${path}.md`, lang), {
      sitemapUrl: localizedSitePath("/sitemap.md", lang),
      indexUrl: localizedSitePath("/llms.txt", lang),
      fullContentUrl: localizedSitePath("/llms-full.txt", lang),
      exampleUrl: localizedSitePath(
        kind === "example" ? "/examples/gradient.md" : "/primitives.md",
        lang,
      ),
    });
  const base = `${kind}/${slug}`;
  const manifest: Manifest = JSON.parse(
    new TextDecoder().decode(await readRegistryArtifact(`${base}/manifest.json`)),
  );
  const dependencies = items.filter((i) => item.uses.includes(i.id));
  const consumers = items.filter((i) => i.uses.includes(item.id));
  const sections = [
    readme?.(item.canPull).trimEnd() ?? `# ${item.title}\n\n${manifest.description}`,
    `## Registry: \`${item.id}\``,
    `[View in browser](${localizedSiteUrl(path, lang)}) · [Manifest](${siteUrl(
      `/api/registry/v1/${base}/manifest.json`,
    )}) · [Registry](${localizedSiteUrl("/registry.md", lang)})`,
    item.canPull
      ? "Preview the files in a new directory before pulling. Remove `--dry-run` to copy them. Packages are not installed."
      : `**Inspect only.** ${item.blockedReason}`,
    `\`\`\`sh\nnpx vgpu registry show ${item.id}${
      item.canPull ? `\nnpx vgpu registry pull ${item.id} --out ./${slug} --dry-run` : ""
    }\n\`\`\``,
    `### Inputs\n\n${
      manifest.inputs.length
        ? manifest.inputs.map((input) => `- ${input}`).join("\n")
        : "No inputs documented. Check the source before integrating."
    }`,
    `### Dependencies\n\nPackages: ${
      manifest.packages.map((name) => `\`${name}\``).join(", ") || "none listed"
    }.\n\n${listing(dependencies, lang) || "No direct registry dependencies."}`,
  ];
  if (item.exports.length)
    sections.push(`### Exports\n\n${item.exports.map((name) => `\`${name}\``).join(", ")}`);
  if (manifest.integration.length)
    sections.push(`### Integration\n\n${manifest.integration.map((step) => `- ${step}`).join("\n")}`);
  if (consumers.length) sections.push(`### Used by\n\n${listing(consumers, lang)}`);
  if (!readme)
    sections.push(`### Files\n\n${manifest.files.map((file) => `- \`${file.path}\``).join("\n")}`);
  if (manifest.notices.length)
    sections.push(`### Notices\n\n${manifest.notices.map((note) => `- ${note}`).join("\n")}`);
  return markdown(path, lang, `${sections.join("\n\n")}\n`);
}
