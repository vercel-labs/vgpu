import Image from "next/image";
import { CatalogueKindIcon, catalogueKindLabel } from "@/components/catalogue-kind-icon";
import { CatalogueLink } from "@/components/catalogue-link";
import type { CatalogueKind } from "@/lib/catalogue";

export interface CataloguePreviewCardItem {
  readonly href: string;
  readonly title: string;
  readonly kind: CatalogueKind;
  readonly image?: string;
}

export function CataloguePreviewCard({
  href,
  title,
  kind,
  image,
  compact = false,
}: CataloguePreviewCardItem & { compact?: boolean }) {
  return (
    <CatalogueLink
      href={href}
      className="group block rounded-(--card-radius) focus-visible:outline-2 focus-visible:outline-offset-2"
    >
      <div className="relative aspect-video overflow-hidden rounded-(--card-radius) border border-gray-200 bg-gray-100 group-hover:border-gray-600">
        {image ? (
          <Image
            alt=""
            src={image}
            fill
            sizes={
              compact
                ? "(max-width: 1023px) 50vw, (max-width: 1279px) 168px, 212px"
                : "(max-width: 639px) 50vw, (max-width: 1023px) 25vw, 17vw"
            }
            className="object-cover"
          />
        ) : null}
      </div>
      {compact ? (
        <span className="mt-2 flex flex-col text-copy-14">
          <span className="truncate text-gray-1000" title={title}>
            {title}
          </span>
          <span className="flex items-center gap-1.5 text-gray-900">
            <CatalogueKindIcon decorative kind={kind} />
            {catalogueKindLabel(kind)}
          </span>
        </span>
      ) : (
        <span className="mt-2 flex items-center gap-1.5 text-copy-13 text-gray-900 group-hover:text-gray-1000">
          <CatalogueKindIcon kind={kind} />
          <span className="truncate" title={title}>
            {title}
          </span>
        </span>
      )}
    </CatalogueLink>
  );
}
