"use client";

import { createContext, useContext, useEffect, useRef, useState, type KeyboardEvent, type ReactNode } from "react";
import { cn } from "@/lib/utils";

interface ItemTab {
  readonly id: string;
  readonly label: string;
  readonly content: ReactNode;
}

const Wanted = createContext(false);

/** True inside a tab that is open or about to be, for content that loads only when someone wants it. */
export function useTabWanted(): boolean {
  return useContext(Wanted);
}

const hashOf = () => decodeURIComponent(window.location.hash.slice(1));

/**
 * The tabs of an item's page. Every panel is in the page from the start, so switching never waits. The
 * open tab is in the address (`#api`), and so is a file of the source (`#source/passes/light.wgsl`), so
 * both can be linked. A link to an element inside a closed tab opens that tab first.
 */
export function ItemTabs({ tabs }: { tabs: readonly ItemTab[] }) {
  const first = tabs[0]!.id;
  const [open, setOpen] = useState(first);
  const [wanted, setWanted] = useState<ReadonlySet<string>>(() => new Set([first]));
  const root = useRef<HTMLDivElement>(null);

  const want = (id: string) => setWanted((current) => (current.has(id) ? current : new Set(current).add(id)));

  useEffect(() => {
    function follow() {
      const hash = hashOf();
      const target = hash ? document.getElementById(hash) : null;
      const panel = target?.closest<HTMLElement>("[data-tab]");
      const id = panel && root.current?.contains(panel) ? panel.dataset.tab! : hash.split("/")[0]!;
      if (!tabs.some((tab) => tab.id === id)) return;
      want(id);
      setOpen(id);
      // The panel is laid out only once it is open.
      if (panel) requestAnimationFrame(() => target!.scrollIntoView());
    }
    follow();
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, [tabs]);

  function select(id: string) {
    want(id);
    setOpen(id);
    window.history.replaceState(null, "", id === first ? window.location.pathname + window.location.search : `#${id}`);
    // Deep in a long tab, the next one should start at its top and not somewhere in its middle.
    const node = root.current!;
    if (node.getBoundingClientRect().top < 0) node.scrollIntoView({ behavior: "instant" });
  }

  function onKeyDown(event: KeyboardEvent<HTMLDivElement>) {
    const index = tabs.findIndex(({ id }) => id === open);
    const next = { ArrowLeft: index - 1, ArrowRight: index + 1, Home: 0, End: tabs.length - 1 }[event.key];
    if (next === undefined) return;
    event.preventDefault();
    const { id } = tabs[(next + tabs.length) % tabs.length]!;
    select(id);
    document.getElementById(`tab-${id}`)?.focus();
  }

  return (
    <div className="mt-6 scroll-mt-16" ref={root}>
      <div
        aria-label="Sections"
        className="sticky top-16 z-10 flex gap-6 border-b border-gray-200 bg-background-200 text-label-14"
        onKeyDown={onKeyDown}
        role="tablist"
      >
        {tabs.map(({ id, label }) => (
          <button
            aria-controls={`panel-${id}`}
            aria-selected={id === open}
            className={cn(
              "-mb-px h-11 cursor-pointer border-b-2 transition-colors focus-visible:outline-2 focus-visible:-outline-offset-2",
              id === open ? "border-gray-1000 text-gray-1000" : "border-transparent text-gray-900 hover:text-gray-1000",
            )}
            id={`tab-${id}`}
            key={id}
            onClick={() => select(id)}
            onFocus={() => want(id)}
            onPointerEnter={() => want(id)}
            role="tab"
            tabIndex={id === open ? 0 : -1}
            type="button"
          >
            {label}
          </button>
        ))}
      </div>
      {tabs.map(({ id, content }) => (
        <div
          aria-labelledby={`tab-${id}`}
          className="flex flex-col gap-12 pt-7"
          data-tab={id}
          hidden={id !== open}
          id={`panel-${id}`}
          key={id}
          role="tabpanel"
        >
          <Wanted value={wanted.has(id)}>{content}</Wanted>
        </div>
      ))}
    </div>
  );
}
