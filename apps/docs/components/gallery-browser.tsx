"use client";

import { useEffect, useMemo, useState } from "react";
import { CatalogueCard } from "@/components/catalogue-card";
import type { GalleryItem } from "@/lib/gallery-items";
import { cn } from "@/lib/utils";

// A gallery's search and filters: a text search over title, description, category and tags, and a
// filter by category. `/examples` and `/primitives` each pass their own list of one kind; it filters
// that static list, the pictures are the committed previews and no shader runs. The state is kept in
// the address (`?q=`, `?category=`) so a filtered gallery can be shared.

// The first row is above the fold at every breakpoint, so it loads eagerly.
const FIRST_ROW_CARDS = 3;

function words(value: string): string[] {
  return value.toLowerCase().split(/\s+/u).filter(Boolean);
}

function haystackOf(item: GalleryItem): string {
  return [item.title, item.description, item.category ?? "", ...item.tags].join(" ").toLowerCase();
}

function FilterButton({ active, children, onClick }: { active: boolean; children: React.ReactNode; onClick: () => void }) {
  return (
    <button
      aria-pressed={active}
      className={cn(
        "inline-flex items-center gap-1.5 rounded-full border px-3 py-1 text-copy-13 transition-colors",
        active
          ? "border-gray-1000 bg-gray-1000 text-background-100"
          : "border-gray-alpha-400 text-gray-900 hover:border-gray-alpha-600 hover:text-gray-1000",
      )}
      onClick={onClick}
      type="button"
    >
      {children}
    </button>
  );
}

export function GalleryBrowser({ items }: { items: readonly GalleryItem[] }) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string | null>(null);
  // Set once the address has been read, so the first write cannot erase it before then.
  const [loaded, setLoaded] = useState(false);

  const categories = useMemo(
    () => [...new Set(items.flatMap((item) => (item.category ? [item.category] : [])))].sort(),
    [items],
  );
  const haystacks = useMemo(() => new Map(items.map((item) => [item, haystackOf(item)])), [items]);

  // Read the address once on mount (the page is static), then keep it in step.
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    setQuery(params.get("q") ?? "");
    setCategory(params.get("category"));
    setLoaded(true);
  }, []);
  useEffect(() => {
    if (!loaded) return;
    const params = new URLSearchParams(window.location.search);
    const assign = (name: string, value: string | null) => (value ? params.set(name, value) : params.delete(name));
    assign("q", query.trim() || null);
    assign("category", category);
    const search = params.toString();
    const next = `${window.location.pathname}${search ? `?${search}` : ""}${window.location.hash}`;
    if (next !== `${window.location.pathname}${window.location.search}${window.location.hash}`) {
      window.history.replaceState(window.history.state, "", next);
    }
  }, [loaded, query, category]);

  const terms = words(query);
  const shown = items.filter(
    (item) =>
      (category === null || item.category === category) &&
      terms.every((term) => haystacks.get(item)?.includes(term)),
  );

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-col gap-3">
        <input
          aria-label="Search the gallery"
          className="h-10 w-full max-w-md rounded-md border border-gray-alpha-400 bg-background-100 px-3 text-copy-14 text-gray-1000 placeholder:text-gray-700 focus:border-gray-alpha-600 focus:outline-none"
          onChange={(event) => setQuery(event.target.value)}
          placeholder="Search by name, description, category or tag"
          type="search"
          value={query}
        />
        <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Category">
          <FilterButton active={category === null} onClick={() => setCategory(null)}>
            Any category
          </FilterButton>
          {categories.map((value) => (
            <FilterButton
              active={category === value}
              key={value}
              onClick={() => setCategory(category === value ? null : value)}
            >
              {value}
            </FilterButton>
          ))}
        </div>
        <p aria-live="polite" className="text-copy-13 text-gray-900">
          {shown.length === items.length ? `${items.length} items` : `${shown.length} of ${items.length} items`}
        </p>
      </div>

      {shown.length > 0 ? (
        // geistdocs' theme lowers Tailwind's `sm` to 401px, where two card columns don't fit; use an
        // explicit 700px breakpoint instead.
        <div className="grid gap-5 min-[700px]:grid-cols-2 xl:grid-cols-3">
          {shown.map((item, index) => (
            <CatalogueCard eager={index < FIRST_ROW_CARDS} item={item} key={`${item.kind}/${item.slug}`} />
          ))}
        </div>
      ) : (
        <p className="rounded-lg border border-dashed border-gray-alpha-400 p-6 text-copy-14 text-gray-900">
          Nothing matches. Clear the search or pick another filter.
        </p>
      )}
    </div>
  );
}
