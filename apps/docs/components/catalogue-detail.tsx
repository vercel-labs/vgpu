import type { ReactNode } from "react";
import Image from "next/image";
import Link from "next/link";
import { Carousel } from "@/components/catalogue-carousel";
import { CatalogueKindIcon } from "@/components/catalogue-kind-icon";
import { CatalogueSection, CatalogueSources } from "@/components/catalogue-item-sections";
import { CatalogueReadme } from "@/components/catalogue-readme";
import { ExamplePreview } from "@/components/example-preview";
import { ExampleSourceViewer, type SourceFile } from "@/components/example-source-viewer";
import type { CatalogueItem } from "@/lib/catalogue";
import {
  catalogueItemHref,
  isRegistryCatalogueItem,
  moreItems,
  pageCopy,
  readCatalogueReadme,
  readRegistrySources,
  resolveCatalogueRefs,
} from "@/lib/catalogue-pages";

function Cards({
  items,
  title,
  compact = false,
}: {
  items: readonly CatalogueItem[];
  title: string;
  compact?: boolean;
}) {
  const cards = items
    .map((item) => {
      const href = catalogueItemHref(item);
      if (!href) return null;
      return (
        <li
          key={href}
          className={`shrink-0 snap-start ${compact ? "w-[calc((100%-1rem)/2)] sm:w-[calc((100%-2rem)/3)]" : "w-[calc((100%-1rem)/2)] sm:w-[calc((100%-3rem)/4)] lg:w-[calc((100%-5rem)/6)]"}`}
        >
          <Link
            href={href}
            prefetch={false}
            className="group block rounded-lg focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <div className="relative aspect-video overflow-hidden rounded-lg border border-gray-200 bg-gray-100 group-hover:border-gray-600">
              {item.preview.card ? (
                <Image
                  alt=""
                  src={item.preview.card}
                  fill
                  sizes={compact ? "(max-width: 1023px) 32vw, 200px" : "(max-width: 639px) 50vw, (max-width: 1023px) 25vw, 204px"}
                  className="object-cover"
                />
              ) : null}
            </div>
            <span className="mt-2 flex items-center gap-1.5 text-copy-13 text-gray-900 group-hover:text-gray-1000">
              <CatalogueKindIcon kind={item.kind} />
              <span className="truncate" title={item.title}>
                {item.title}
              </span>
            </span>
          </Link>
        </li>
      );
    })
    .filter(Boolean);
  return cards.length ? (
    <Carousel title={title} compact={compact}>
      {cards}
    </Carousel>
  ) : null;
}

export async function CatalogueDetail({
  item,
  files,
  children,
}: {
  item: CatalogueItem;
  files?: readonly SourceFile[];
  children?: ReactNode;
}) {
  const [readme, sources] = await Promise.all([
    readCatalogueReadme(item),
    files ?? (isRegistryCatalogueItem(item) ? readRegistrySources(item) : []),
  ]);
  const { title, markdown } = pageCopy(item, readme);
  const primitive = item.kind === "primitive";
  const uses = resolveCatalogueRefs(item.uses.map((slug) => ({ kind: "primitive", slug })));
  const related = primitive ? resolveCatalogueRefs(item.usedBy) : uses;
  const papers = item.meta.sources;

  return (
    <main className="mx-auto max-w-[1360px] px-4 pt-6 pb-24 sm:px-8 lg:pt-8">
      <div className="grid grid-cols-1 items-start gap-10 lg:grid-cols-2 xl:gap-16">
        <aside
          className={`min-w-0 lg:sticky lg:top-24 lg:col-start-2 lg:row-start-1 ${
            related.length ? "[--preview-height:calc(100svh-20rem)]" : "[--preview-height:calc(100svh-7rem)]"
          }`}
        >
          <ExamplePreview
            slug={item.slug}
            title={item.title}
            src={
              primitive
                ? `/preview/primitives/${item.slug}`
                : item.kind === "example" && item.meta.apiOrder === undefined
                  ? `/preview/examples/${item.slug}`
                  : `/preview/${item.slug}`
            }
          />
          <Cards compact items={related} title={primitive ? "Used by" : "Primitives on this example"} />
        </aside>
        <article className="min-w-0 lg:col-start-1 lg:row-start-1">
          <Link
            href={primitive ? "/primitives" : "/examples"}
            className="mb-4 inline-flex items-center gap-1.5 rounded-full border border-gray-alpha-400 px-3 py-1 text-copy-13 text-gray-900 transition-colors hover:border-gray-alpha-600 hover:text-gray-1000 focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <CatalogueKindIcon decorative kind={item.kind} className="text-current" />
            {primitive ? "Primitives" : "Examples"}
          </Link>
          <h1 className="mb-4 text-heading-32 sm:text-heading-40 tracking-tighter text-gray-1000 [overflow-wrap:anywhere]">
            {title}
          </h1>
          {markdown ? (
            <CatalogueReadme markdown={markdown} />
          ) : (
            <p className="text-copy-16 text-gray-900">{item.description}</p>
          )}
          {papers?.length ? (
            <div className="mt-10">
              <CatalogueSection title="Sources">
                <CatalogueSources sources={papers} />
              </CatalogueSection>
            </div>
          ) : null}
          {primitive ? <Cards compact items={uses} title="Uses" /> : null}
          {children}
          <details className="mt-4">
            <summary className="cursor-pointer py-3 text-label-14 text-gray-900">Source</summary>
            <div className="pb-4">
              <ExampleSourceViewer files={sources} />
            </div>
          </details>
        </article>
      </div>
      <Cards items={moreItems(item)} title={primitive ? "More primitives" : "More examples"} />
    </main>
  );
}
