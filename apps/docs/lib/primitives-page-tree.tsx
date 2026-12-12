import type * as PageTree from "fumadocs-core/page-tree";
import Image from "next/image";
import { catalogueItemsOf } from "@/lib/catalogue";

// The sidebar of `/primitives`, built like `examples-page-tree.tsx`: a flat list of every registry
// primitive with its committed card picture at icon size, in catalogue order.
function PrimitiveSidebarThumb({ preview }: { preview?: string }) {
  if (preview) {
    return (
      <Image
        alt=""
        className="size-5 shrink-0 rounded-sm object-cover"
        fetchPriority="low"
        height={20}
        loading="lazy"
        src={preview}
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

export function buildPrimitivesPageTree(): PageTree.Root {
  return {
    name: "Primitives",
    children: catalogueItemsOf("primitive").map((item) => ({
      type: "page",
      name: item.title,
      url: `/primitives/${item.slug}`,
      icon: <PrimitiveSidebarThumb preview={item.preview.card} />,
    })),
  };
}
