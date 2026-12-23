import { applyMarkdownHeaders, createNotFoundResponse } from "@vercel/agent-readability";
import { apiMarkdown } from "./api-markdown";
import { getCatalogueItem } from "./catalogue";
import { pageCopy, readCatalogueReadme } from "./catalogue-pages";
import { splitReadme } from "./item-readme";
import { readRegistryArtifact } from "./registry-api/store";
import { readApiReference } from "./registry-site";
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

/**
 * An item for an agent: what its page shows a person, in one document. It gives everything needed to
 * call the item without opening its source. `sourceFiles` are the files of a downloadable example.
 */
export async function registryDetail(
  lang: string,
  kind: Kind,
  slug: string,
  sourceFiles?: readonly string[],
) {
  const path = `/${kind}s/${slug}`;
  const items = await entries();
  const item = items.find((i) => i.kind === kind && i.slug === slug);
  const page = getCatalogueItem(kind, slug);
  if (!item || !page)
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
  const copy = pageCopy(page, await readCatalogueReadme(page));
  const readme = splitReadme(copy.markdown ?? "");
  const api = await readApiReference(kind, slug);
  const dependencies = items.filter((i) => item.uses.includes(i.id));
  const consumers = items.filter((i) => i.uses.includes(item.id));
  const files = sourceFiles ?? manifest.files.map((file) => file.path);

  // Links inside the README point at pages; an agent wants the Markdown of the same item.
  const linked = (text: string) =>
    text.replace(/\]\((\/primitives\/[a-z0-9-]+)\)/gu, (_, target: string) => `](${localizedSiteUrl(`${target}.md`, lang)})`);
  const section = (title: string, body: string | undefined) => (body ? [`## ${title}\n\n${linked(body)}`] : []);

  const pull = item.canPull
    ? "Preview the files in a new directory, then remove `--dry-run` to copy them. Packages are not installed."
    : `**Inspect only.** ${item.blockedReason}`;
  const commands = `\`\`\`sh\nnpx vgpu registry show ${item.id}${
    item.canPull ? `\nnpx vgpu registry pull ${item.id} --out ./${slug} --dry-run` : ""
  }\n\`\`\``;
  const setup = [
    ...(manifest.packages.length ? [`Packages: ${manifest.packages.map((name) => `\`${name}\``).join(", ")}.`] : []),
    ...manifest.inputs,
    ...manifest.integration,
  ];

  const sections = [
    `# ${page.title}\n\n${manifest.description ?? page.description}`,
    ...(readme.lead ? [linked(readme.lead)] : []),
    `\`${item.id}\` · [View in browser](${localizedSiteUrl(path, lang)}) · [Fullscreen preview](${siteUrl(
      page.kind === "primitive" ? `/preview/primitives/${slug}` : sourceFiles ? `/preview/${slug}` : `/preview/examples/${slug}`,
    )}) · [Manifest](${siteUrl(`/api/registry/v1/${base}/manifest.json`)}) · [Registry](${localizedSiteUrl("/registry.md", lang)})`,
    ...section("Quick start", [pull, commands, readme.use].filter(Boolean).join("\n\n")),
    ...section("Setup", setup.map((line) => `- ${line}`).join("\n")),
    ...section(kind === "primitive" ? "Options" : "Controls", readme.options),
    ...section("API", api && apiMarkdown(api)),
    ...section("Resize and cleanup", readme.cleanup),
    ...section("Keep in mind", readme.notes),
    ...section("How it works", readme.howItWorks),
    ...section("Uses", listing(dependencies, lang)),
    ...section("Used by", listing(consumers, lang)),
    ...section(
      "Source",
      `[Every file in one document](${siteUrl(sourceFiles ? `/examples/${slug}/source.md` : `/api/source/${base}/markdown`)})\n\n${files
        .map((file) => `- \`${file}\``)
        .join("\n")}`,
    ),
    ...section("Notices", manifest.notices.map((note) => `- ${note}`).join("\n")),
  ];
  return markdown(path, lang, `${sections.join("\n\n")}\n`);
}
