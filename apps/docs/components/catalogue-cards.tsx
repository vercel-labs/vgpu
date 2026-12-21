import { CataloguePreviewCard } from "@/components/catalogue-preview-card";
import { Carousel } from "@/components/catalogue-carousel";
import type { CatalogueItem } from "@/lib/catalogue";
import { catalogueItemHref } from "@/lib/catalogue-pages";

export function CatalogueCards({
  items,
  title,
  browseHref,
  compact = false,
}: {
  items: readonly CatalogueItem[];
  title: string;
  browseHref?: string;
  compact?: boolean;
}) {
  const cards = items
    .map((item) => {
      const href = catalogueItemHref(item);
      if (!href) return null;
      return (
        <li
          key={href}
          className={`shrink-0 snap-start ${compact ? "w-[calc((100%-1rem)/2)] sm:w-[calc((100%-2rem)/3)]" : "w-[calc((100%-1rem)/2)] min-[640px]:w-[calc((100%-3rem)/4)] min-[1024px]:w-[calc((100%-5rem)/6)]"}`}
        >
          <CataloguePreviewCard href={href} title={item.title} kind={item.kind} image={item.preview.card} compact={compact} />
        </li>
      );
    })
    .filter(Boolean);
  return cards.length ? (
    <Carousel title={title} browseHref={browseHref} compact={compact}>
      {cards}
    </Carousel>
  ) : null;
}
