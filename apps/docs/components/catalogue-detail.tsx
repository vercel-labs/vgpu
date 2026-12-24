import type { ReactNode } from "react";
import Link from "next/link";
import { CatalogueCards } from "@/components/catalogue-cards";
import { CatalogueKindIcon, catalogueKindLabel } from "@/components/catalogue-kind-icon";
import { CatalogueSection, CatalogueSources } from "@/components/catalogue-item-sections";
import { CatalogueReadme } from "@/components/catalogue-readme";
import { CopyButton } from "@/components/copy-button";
import { ExampleActions } from "@/components/example-actions";
import { ExamplePreview } from "@/components/example-preview";
import { ItemApi } from "@/components/item-api";
import { ItemSource } from "@/components/item-source";
import { ItemTabs } from "@/components/item-tabs";
import { isExampleSlug } from "@/lib/example-slugs";
import { buildItemPrompt, buildV0OpenUrl } from "@/lib/example-actions";
import type { CatalogueItem } from "@/lib/catalogue";
import {
  catalogueItemHref,
  moreItems,
  pageCopy,
  readCatalogueReadme,
  resolveCatalogueRefs,
} from "@/lib/catalogue-pages";
import { readItemSources, readPageFiles, registryEntry } from "@/lib/item-files";
import { splitReadme } from "@/lib/item-readme";
import { readApiReference } from "@/lib/registry-site";

/** Three screens of the row; "View all" has the rest. Every card on the site loads this page ahead. */
const MORE_CARDS = 18;

function PullCommand({ command }: { command: string }) {
  return (
    <div className="flex items-start justify-between gap-2 rounded-lg bg-gray-100 py-3 pr-2 pl-5">
      <pre className="min-w-0 overflow-x-auto py-1 font-mono text-[0.8125rem] leading-[1.6875] text-gray-1000 [scrollbar-width:none]">
        {command}
      </pre>
      <CopyButton code={command.replace(/ \\\n\s*/gu, " ")} />
    </div>
  );
}

/** Where the ZIP and the v0 files of an item are, when it has them. */
async function downloadsOf({ kind, slug, title }: CatalogueItem, canPull: boolean) {
  if (kind === "example" && isExampleSlug(slug)) {
    return {
      downloadUrl: `/examples/${slug}/download`,
      v0Url: buildV0OpenUrl({ title, path: `/examples/${slug}/v0.json` }),
    };
  }
  const page = kind === "example" ? await readPageFiles(slug) : undefined;
  return {
    downloadUrl: canPull ? `/api/download/${kind}/${slug}` : undefined,
    v0Url: page ? buildV0OpenUrl({ title, path: `/api/v0/${slug}` }) : undefined,
  };
}

/**
 * The page of an item: its live scene fills the screen beside a reading column. The column opens on what
 * helps someone decide and start; the API and the source wait in their own tabs. `guide` is a link to a
 * documentation page about the item.
 */
export async function CatalogueDetail({ item, guide }: { item: CatalogueItem; guide?: ReactNode }) {
  const { kind, slug } = item;
  const { title, markdown } = pageCopy(item, await readCatalogueReadme(item));
  const readme = splitReadme(markdown ?? "");
  const [api, sources, { canPull }] = await Promise.all([
    readApiReference(kind, slug),
    readItemSources(item),
    registryEntry(kind, slug),
  ]);
  const href = catalogueItemHref(item);
  const primitive = kind === "primitive";
  const uses = resolveCatalogueRefs(item.uses.map((used) => ({ kind: "primitive", slug: used })));
  const usedBy = resolveCatalogueRefs(item.usedBy);
  const examples = usedBy.filter((user) => user.kind === "example");
  const papers = item.meta.sources;
  const files = sources.map(({ name }) => name);
  // A camera scene opens on its own controls and draws once the reader allows it: no picture over them.
  const waitsForReader = "capabilities" in item.meta && item.meta.capabilities?.includes("camera-input");
  const command = canPull
    ? `npx vgpu registry pull \\\n  ${kind}:${slug} \\\n  --out ./${slug}`
    : `npx vgpu registry show ${kind}:${slug}`;

  const notes = [
    readme.cleanup ? (
      <CatalogueSection key="cleanup" title="Resize and cleanup">
        <CatalogueReadme markdown={readme.cleanup} />
      </CatalogueSection>
    ) : null,
    readme.notes ? (
      <CatalogueSection key="notes" title="Keep in mind">
        <CatalogueReadme files={files} markdown={readme.notes} />
      </CatalogueSection>
    ) : null,
    papers?.length ? (
      <CatalogueSection key="papers" title="Based on">
        <CatalogueSources sources={papers} />
      </CatalogueSection>
    ) : null,
  ];

  const overview = (
    <>
      <CatalogueSection title="Quick start">
        <PullCommand command={command} />
        {canPull ? null : (
          <p className="text-copy-14 text-gray-900">
            This one is to read, not to pull: it needs the site’s own build. Its files are in the Source tab.
          </p>
        )}
        {readme.use ? <CatalogueReadme markdown={readme.use} /> : null}
      </CatalogueSection>
      {readme.options ? (
        <CatalogueSection title={primitive ? "Options" : "Controls"}>
          <CatalogueReadme markdown={readme.options} table={primitive ? "options" : "controls"} />
        </CatalogueSection>
      ) : null}
      {primitive ? <CatalogueCards items={uses} place="column" title="Uses" /> : null}
      <CatalogueCards items={usedBy.filter((user) => user.kind === "primitive")} place="column" title="Used by" />
      {api ? null : notes}
    </>
  );

  return (
    <main className="px-4 pb-24 sm:px-6" data-wide-page>
      <div className="grid grid-cols-1 items-start gap-8 lg:grid-cols-[minmax(0,1fr)_22rem] lg:gap-10 xl:grid-cols-[minmax(0,1fr)_27.5rem]">
        <div className="flex min-w-0 flex-col gap-3 lg:sticky lg:top-16 lg:h-[calc(100svh-5.5rem)] lg:min-h-[28rem]">
          <ExamplePreview
            key={href}
            slug={slug}
            title={item.title}
            href={href}
            picture={waitsForReader ? undefined : (item.preview.hero ?? item.preview.card)}
            src={
              primitive
                ? `/preview/primitives/${slug}`
                : item.meta.apiOrder === undefined
                  ? `/preview/examples/${slug}`
                  : `/preview/${slug}`
            }
          />
          <CatalogueCards
            items={primitive ? examples : uses}
            place="scene"
            title={primitive ? "Examples that use it" : "Primitives used"}
          />
        </div>
        <article className="min-w-0">
          <Link
            href={primitive ? "/primitives" : "/examples"}
            title={primitive ? "All primitives" : "All examples"}
            className="mb-3 inline-flex h-7 items-center gap-1.5 rounded-full border border-gray-alpha-400 pr-3 pl-2.5 text-copy-13 text-gray-900 transition-colors hover:border-gray-alpha-600 hover:text-gray-1000 focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <CatalogueKindIcon decorative kind={kind} className="text-current" />
            {catalogueKindLabel(kind)}
          </Link>
          <h1 className="mb-3 text-heading-32 tracking-tighter text-gray-1000 [overflow-wrap:anywhere]">{title}</h1>
          <CatalogueReadme lead markdown={readme.lead || item.description} />
          <div className="mt-5 flex flex-wrap items-center gap-2">
            {guide}
            <ExampleActions
              {...(await downloadsOf(item, canPull))}
              kind={kind}
              prompt={buildItemPrompt({ kind, slug, title })}
              sourceUrl={`/api/source/${kind}/${slug}/markdown`}
            />
          </div>
          <ItemTabs
            key={href}
            tabs={[
              { id: "overview", label: "Overview", content: overview },
              ...(api
                ? [
                    {
                      id: "api",
                      label: "API",
                      content: (
                        <>
                          <ItemApi api={api} />
                          {notes}
                        </>
                      ),
                    },
                  ]
                : []),
              {
                id: "source",
                label: "Source",
                content: (
                  <>
                    {readme.howItWorks ? (
                      <CatalogueSection title="How it works">
                        <CatalogueReadme files={files} markdown={readme.howItWorks} />
                      </CatalogueSection>
                    ) : null}
                    <CatalogueSection title="Files">
                      <ItemSource markdownUrl={`/api/source/${kind}/${slug}/markdown`} url={`/api/source/${kind}/${slug}`} />
                    </CatalogueSection>
                  </>
                ),
              },
            ]}
          />
        </article>
      </div>
      <CatalogueCards browseHref={`/${kind}s`} items={moreItems(item).slice(0, MORE_CARDS)} title={`More ${kind}s`} />
      <CatalogueCards
        browseHref={primitive ? "/examples" : "/primitives"}
        items={moreItems(item, primitive ? "example" : "primitive").slice(0, MORE_CARDS)}
        title={primitive ? "More examples" : "More primitives"}
      />
    </main>
  );
}
