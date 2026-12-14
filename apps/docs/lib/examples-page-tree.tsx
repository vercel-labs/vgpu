import type * as PageTree from "fumadocs-core/page-tree";
import Image from "next/image";
// TGEIST-09b: verbatim data source (TGEIST-07), unmodified -- this file only
// projects it into a synthetic fumadocs page tree so `/examples` can reuse
// the same `DocsLayout`/sidebar chrome as `/docs`, replicating the old
// app's `ExamplesSidebar` (flat list, thumbnail + title, active state)
// within what the geistdocs sidebar component actually supports:
// per-item `icon` (rendered at icon size, not a big aspect-video thumb) and
// URL-based active-state highlighting. There is no grouping here because
// the old `ExamplesSidebar` had none either (plain flat list). It lists the
// newest example first, like the gallery page.
import { catalogueItemsOf, type ExampleCatalogueItem } from "@/lib/catalogue";
import { examplesNewestFirst } from "@/lib/examples-metadata";

/** The examples of `apps/docs/registry/` that have a live page, listed first in the gallery and its sidebar. */
export function registryExamplesWithPages(): ExampleCatalogueItem[] {
  return catalogueItemsOf("example").filter((item) => item.folder.startsWith("registry/") && item.loadPage);
}

function ExampleSidebarThumb({ thumbnail }: { thumbnail?: string }) {
  if (thumbnail) {
    // The thumbnail is the full 1280x720 card PNG (up to ~1.3 MB each), shown
    // here at 20px. next/image serves a 32/48px AVIF instead (well under 1 KB),
    // so the sidebar no longer competes with the card grid for bandwidth.
    return (
      <Image
        alt=""
        className="size-5 shrink-0 rounded-sm object-cover"
        fetchPriority="low"
        height={20}
        loading="lazy"
        src={thumbnail}
        width={20}
      />
    );
  }
  return (
    <span
      aria-hidden
      className="block size-5 shrink-0 rounded-sm bg-gradient-to-br from-blue-700/50 via-purple-700/30 to-black"
    />
  );
}

export function buildExamplesPageTree(): PageTree.Root {
  return {
    name: "Examples",
    children: [
      ...registryExamplesWithPages().map((item) => ({
        type: "page" as const,
        name: item.title,
        url: `/examples/${item.slug}`,
        icon: <ExampleSidebarThumb thumbnail={item.preview.card} />,
      })),
      ...examplesNewestFirst.map((example) => ({
        type: "page" as const,
        name: example.title,
        url: `/examples/${example.slug}`,
        icon: <ExampleSidebarThumb thumbnail={example.thumbnail} />,
      })),
    ],
  };
}
