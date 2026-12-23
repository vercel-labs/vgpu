import Image from "next/image";
import type { CatalogueKind } from "@/lib/catalogue";
import { Badge } from "@vercel/geistdocs/components/badge";
import { CatalogueKindIcon } from "@/components/catalogue-kind-icon";
import { CatalogueLink } from "@/components/catalogue-link";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@vercel/geistdocs/components/card";

/**
 * A card for any catalogue item, example or primitive: committed preview, title, two lines of
 * description, then the kind icon, badges (category, the first tags) and the primitives the item uses. Plain
 * props so the gallery's client list renders it too; it never runs a shader.
 */
export interface CatalogueCardItem {
  readonly kind: CatalogueKind;
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  readonly category?: string;
  /** Public path of the committed card picture. */
  readonly preview?: string;
  /** The item's page; the card is not a link while the item has none. */
  readonly href?: string;
  /** Words of the examples API's vocabulary; the first ones are shown after the kind and category. */
  readonly tags?: readonly string[];
  /** Titles of the primitives the item uses. */
  readonly uses?: readonly string[];
}

interface CatalogueCardProps {
  item: CatalogueCardItem;
  /** Set for cards in the first visible row so they are not lazy-loaded. */
  eager?: boolean;
  /** Width the card renders at, for `next/image`. */
  sizes?: string;
}

const MAX_VISIBLE_TAGS = 2;
const MAX_VISIBLE_USES = 3;

const DEFAULT_SIZES = "(min-width: 1200px) 371px, (min-width: 700px) 50vw, 100vw";

export function CatalogueCard({ item, eager = false, sizes = DEFAULT_SIZES }: CatalogueCardProps) {
  const card = (
    <Card className="group h-full gap-0 overflow-hidden p-0 transition-colors hover:border-gray-alpha-600">
      <div className="relative aspect-video w-full overflow-hidden bg-gray-1000">
        {item.preview ? (
          <Image
            alt={item.title}
            className="object-cover"
            fetchPriority={eager ? undefined : "low"}
            fill
            loading={eager ? "eager" : "lazy"}
            sizes={sizes}
            src={item.preview}
          />
        ) : (
          <div className="absolute inset-0 bg-gradient-to-br from-blue-700/40 via-purple-700/20 to-gray-1000" />
        )}
      </div>
      <CardHeader className="px-4 pt-4">
        <CardTitle className="text-[16px] leading-tight group-hover:text-blue-700">
          {item.title}
        </CardTitle>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3 px-4 pb-4">
        <p className="line-clamp-2 text-copy-14 text-gray-900">{item.description}</p>
        <ul className="flex flex-wrap items-center gap-1.5" aria-label="Kind, category and tags">
          <li className="mr-0.5 flex">
            <CatalogueKindIcon kind={item.kind} />
          </li>
          {item.category ? (
            <li>
              <Badge variant="secondary">{item.category}</Badge>
            </li>
          ) : null}
          {(item.tags ?? []).filter((tag) => tag !== item.category).slice(0, MAX_VISIBLE_TAGS).map((tag) => (
            <li key={tag}>
              <Badge variant="secondary">{tag}</Badge>
            </li>
          ))}
        </ul>
        {item.uses && item.uses.length > 0 ? (
          <p className="text-copy-13 text-gray-900">
            <span className="text-gray-1000">Uses </span>
            {item.uses.slice(0, MAX_VISIBLE_USES).join(", ")}
            {item.uses.length > MAX_VISIBLE_USES ? ` and ${item.uses.length - MAX_VISIBLE_USES} more` : ""}
          </p>
        ) : null}
      </CardContent>
    </Card>
  );

  if (!item.href) return <div className="block">{card}</div>;
  return (
    <CatalogueLink className="block no-underline" href={item.href}>
      {card}
    </CatalogueLink>
  );
}
