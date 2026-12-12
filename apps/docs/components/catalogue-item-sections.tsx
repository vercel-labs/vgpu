import type { ReactNode } from "react";
import { CatalogueCard } from "@/components/catalogue-card";
import type { CatalogueItem } from "@/lib/catalogue";
import { catalogueItemHref } from "@/lib/catalogue-pages";
import type { ItemSource } from "@/lib/item-meta";

// Parts of an item page built from the catalogue, shared by `/primitives/<slug>` and the page of a
// registry example at `/examples/<slug>`.

export function catalogueCardOf(item: CatalogueItem) {
  return {
    kind: item.kind,
    slug: item.slug,
    title: item.title,
    description: item.description,
    category: item.category,
    preview: item.preview.card,
    href: catalogueItemHref(item),
  };
}

// The cards sit in the 880px column of an item page, two per row.
const COLUMN_CARD_SIZES = "(min-width: 880px) 420px, (min-width: 700px) 50vw, 100vw";

export function CatalogueItemCards({ items }: { items: readonly CatalogueItem[] }) {
  return (
    <div className="grid gap-5 min-[700px]:grid-cols-2">
      {items.map((item) => (
        <CatalogueCard item={catalogueCardOf(item)} key={`${item.kind}/${item.slug}`} sizes={COLUMN_CARD_SIZES} />
      ))}
    </div>
  );
}

export function CatalogueSection({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <h2 className="font-medium text-heading-24 text-gray-1000 tracking-tight">{title}</h2>
      {children}
    </section>
  );
}

function SourceEntry({ source }: { source: ItemSource }) {
  const href = source.url ?? (source.doi ? `https://doi.org/${source.doi}` : undefined);
  return (
    <li className="text-copy-14 text-gray-900">
      {source.term ? <span className="text-gray-1000">{source.term}: </span> : null}
      {href ? (
        <a className="text-gray-1000 underline underline-offset-4" href={href} rel="noreferrer" target="_blank">
          {source.title}
        </a>
      ) : (
        <span className="text-gray-1000">{source.title}</span>
      )}
      {`, ${source.authors.join(", ")} (${source.year})`}
      {source.venue ? `. ${source.venue}.` : "."}
    </li>
  );
}

export function CatalogueSources({ sources }: { sources: readonly ItemSource[] }) {
  return (
    <ul className="flex list-disc flex-col gap-2 pl-5">
      {sources.map((source) => (
        <SourceEntry key={`${source.term ?? ""}${source.title}`} source={source} />
      ))}
    </ul>
  );
}
