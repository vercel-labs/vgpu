import Image from "next/image";
import { CatalogueKindIcon, catalogueKindLabel } from "@/components/catalogue-kind-icon";
import { CatalogueLink } from "@/components/catalogue-link";
import type { CarouselPlace } from "@/components/catalogue-carousel";
import type { CatalogueKind } from "@/lib/catalogue";

export interface CataloguePreviewCardItem {
  readonly href: string;
  readonly title: string;
  readonly kind: CatalogueKind;
  readonly image?: string;
}

/** The width of a card in each place, for the browser to pick a picture. */
const SIZES: Record<CarouselPlace, string> = {
  page: "(max-width: 639px) 50vw, (max-width: 1023px) 25vw, 17vw",
  column: "(max-width: 1023px) 50vw, (max-width: 1279px) 168px, 212px",
  scene: "(max-width: 639px) 50vw, (max-width: 1023px) 33vw, (max-width: 1279px) calc((100vw - 30rem) / 3), (max-width: 1799px) calc((100vw - 37rem) / 5), calc((100vw - 39rem) / 7)",
};

export function CataloguePreviewCard({
  href,
  title,
  kind,
  image,
  place = "page",
}: CataloguePreviewCardItem & { place?: CarouselPlace }) {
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
            sizes={SIZES[place]}
            className="object-cover"
          />
        ) : null}
      </div>
      {place === "column" ? (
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
