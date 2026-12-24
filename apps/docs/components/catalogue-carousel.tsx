"use client";

import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { useDeferredValue, useEffect, useRef, useState } from "react";
import { CataloguePreviewCard, type CataloguePreviewCardItem } from "@/components/catalogue-preview-card";

/** Where the row is: across a page, in the reading column of an item, or under its scene. */
export type CarouselPlace = "page" | "column" | "scene";

const PLACES: Record<CarouselPlace, { section: string; header: string; title: string; card: string }> = {
  page: {
    section: "mt-14",
    header: "mb-1",
    title: "text-heading-20 tracking-tight",
    card: "w-[calc((100%-1rem)/2)] min-[640px]:w-[calc((100%-3rem)/4)] min-[1024px]:w-[calc((100%-5rem)/6)]",
  },
  column: { section: "", header: "mb-3", title: "text-heading-20 tracking-tight", card: "w-[calc((100%-1rem)/2)]" },
  scene: {
    section: "shrink-0",
    header: "",
    title: "text-label-14 text-gray-900",
    card: "w-[calc((100%-1rem)/2)] min-[640px]:w-[calc((100%-2rem)/3)] min-[1280px]:w-[calc((100%-4rem)/5)] min-[1800px]:w-[calc((100%-6rem)/7)]",
  },
};

/** Two screens of cards, at most six to a screen. */
const FIRST_CARDS = 12;

/**
 * Takes the cards as plain data: rendered on the server, a row of ninety would be most of its page's
 * size. The ones past the first screens follow right after, so a page opens without waiting for them.
 */
export function Carousel({
  title,
  browseHref,
  place,
  items,
}: {
  title: string;
  browseHref?: string;
  place: CarouselPlace;
  items: readonly CataloguePreviewCardItem[];
}) {
  const styles = PLACES[place];
  const list = useRef<HTMLUListElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });
  const shown = useDeferredValue(items, items.slice(0, FIRST_CARDS));

  useEffect(() => {
    const node = list.current!;
    function update() {
      setEdges({
        start: node.scrollLeft < 1,
        end: node.scrollLeft + node.clientWidth >= node.scrollWidth - 1,
      });
    }
    const observer = new ResizeObserver(update);
    observer.observe(node);
    node.addEventListener("scroll", update);
    return () => {
      observer.disconnect();
      node.removeEventListener("scroll", update);
    };
  }, [shown]);

  return (
    <section aria-label={title} className={styles.section}>
      <div className={`flex h-8 items-center justify-between ${styles.header}`}>
        <h2 className={styles.title}>{title}</h2>
        {browseHref ? (
          <Link
            href={browseHref}
            aria-label={`View all ${browseHref.slice(1)}`}
            className="ml-auto mr-4 text-copy-14 text-gray-900 hover:underline"
          >
            View all
          </Link>
        ) : null}
        {edges.start && edges.end ? null : (
          <div className="-mr-2 flex text-gray-900">
            {([-1, 1] as const).map((direction) => (
              <button
                key={direction}
                type="button"
                aria-label={`${direction < 0 ? "Previous" : "Next"}: ${title}`}
                disabled={direction < 0 ? edges.start : edges.end}
                className="grid size-8 cursor-pointer place-items-center rounded-md hover:bg-gray-100 focus-visible:outline-2 disabled:cursor-default disabled:text-gray-500"
                onClick={() => {
                  const node = list.current!;
                  node.scrollBy({ left: direction * node.clientWidth });
                }}
              >
                {direction < 0 ? <ChevronLeft size={15} /> : <ChevronRight size={15} />}
              </button>
            ))}
          </div>
        )}
      </div>
      <ul
        ref={list}
        className="-mx-1 flex snap-x snap-mandatory scroll-px-1 gap-4 overflow-x-auto p-1 motion-safe:scroll-smooth [scrollbar-width:none]"
      >
        {shown.map((item) => (
          <li
            key={item.href}
            className={`shrink-0 snap-start ${styles.card}`}
          >
            <CataloguePreviewCard {...item} place={place} />
          </li>
        ))}
      </ul>
    </section>
  );
}
