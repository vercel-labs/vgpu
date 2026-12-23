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
  if (items.length === 0) return null;
  const cards = items.map((item) => ({
    href: catalogueItemHref(item),
    title: item.title,
    kind: item.kind,
    image: item.preview.card,
  }));
  return <Carousel title={title} browseHref={browseHref} compact={compact} items={cards} />;
}
