import type { ReactNode } from "react";
import type { ItemSource } from "@/lib/item-meta";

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
