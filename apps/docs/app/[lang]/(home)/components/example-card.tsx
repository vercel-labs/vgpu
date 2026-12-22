import Image from "next/image";
import DynamicLink from "fumadocs-core/dynamic-link";
import type { ExampleCatalogueItem } from "@/lib/catalogue";
import { cn } from "@/lib/utils";

interface ExampleCardProps {
  example: ExampleCatalogueItem;
}

/**
 * Landing-only example card. Same visual contract as the old
 * `apps/docs/components/example-card.tsx` (thumbnail, title, description,
 * gradient placeholder while no thumbnail exists) but rebuilt as a landing
 * component rather than trasplanted: the gallery (`/examples`, TGEIST-09) owns
 * its own card.
 */
export function ExampleCard({ example }: ExampleCardProps) {
  return (
    <DynamicLink
      href={`/[lang]/examples/${example.slug}`}
      className={cn("interactive-card block overflow-hidden")}
      prefetch={false}
    >
      <div className="relative aspect-video bg-black">
        {example.preview.card ? (
          <Image
            src={example.preview.card}
            alt={example.title}
            fill
            className="object-cover"
            // Two columns below `lg` (961px), four inside the 1152px container above it.
            sizes="(min-width: 961px) 252px, 50vw"
            fetchPriority="low"
            loading="lazy"
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-blue-9/30 via-purple-9/20 to-black" />
        )}
      </div>
      <div className="p-4">
        <h3 className="mb-2 text-pretty text-lg font-semibold text-gray-1000">
          {example.title}
        </h3>
        <p className="line-clamp-2 text-pretty text-sm leading-relaxed text-gray-900">
          {example.description}
        </p>
      </div>
    </DynamicLink>
  );
}
