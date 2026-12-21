"use client";

import Link from "next/link";
import { ChevronLeft, ChevronRight } from "lucide-react";
import { type ReactNode, useEffect, useRef, useState } from "react";

export function Carousel({
  title,
  browseHref,
  compact,
  children,
}: {
  title: string;
  browseHref?: string;
  compact: boolean;
  children: ReactNode;
}) {
  const list = useRef<HTMLUListElement>(null);
  const [edges, setEdges] = useState({ start: true, end: true });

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
  }, [children]);

  return (
    <section aria-label={title} className={compact ? "mt-4" : "mt-14"}>
      <div className="mb-1 flex h-8 items-center justify-between">
        <h2 className={compact ? "text-label-13 text-gray-900" : "text-heading-20 tracking-tight"}>
          {title}
        </h2>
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
        {children}
      </ul>
    </section>
  );
}
