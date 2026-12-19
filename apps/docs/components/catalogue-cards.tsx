import Image from "next/image";
import Link from "next/link";
import { Carousel } from "@/components/catalogue-carousel";
import { CatalogueKindIcon } from "@/components/catalogue-kind-icon";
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
          <Link
            href={href}
            prefetch={false}
            className="group block rounded-(--card-radius) focus-visible:outline-2 focus-visible:outline-offset-2"
          >
            <div className="relative aspect-video overflow-hidden rounded-(--card-radius) border border-gray-200 bg-gray-100 group-hover:border-gray-600">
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
    <Carousel title={title} browseHref={browseHref} compact={compact}>
      {cards}
    </Carousel>
  ) : null;
}
