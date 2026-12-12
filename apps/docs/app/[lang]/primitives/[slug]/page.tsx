import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { Button } from "@vercel/geistdocs/components/button";
import Link from "next/link";
import { CatalogueCard } from "@/components/catalogue-card";
import { CatalogueReadme } from "@/components/catalogue-readme";
import { ExamplePreview } from "@/components/example-preview";
import { ExampleSourceViewer } from "@/components/example-source-viewer";
import { translations } from "@/geistdocs";
import { catalogueItemsOf, getCatalogueItem, type CatalogueItem } from "@/lib/catalogue";
import {
  catalogueItemHref,
  readCatalogueReadme,
  readPrimitiveSources,
  resolveCatalogueRefs,
} from "@/lib/catalogue-pages";
import type { ItemSource } from "@/lib/item-meta";
import { SITE_OG_IMAGE_PATH, siteUrl } from "@/lib/site";

// The page of a registry primitive, laid out like `/examples/<slug>`: the primitive's raw output live
// in one canvas (the page `/preview/primitives/<slug>` mounts, with no controls), its README, the files
// it installs, the papers it follows, and the items that use it.
interface PrimitivePageProps {
  params: Promise<{ lang: string; slug: string }>;
}

export const dynamicParams = false;

export function generateStaticParams() {
  return Object.keys(translations).flatMap((lang) =>
    catalogueItemsOf("primitive").map((item) => ({ lang, slug: item.slug })),
  );
}

export async function generateMetadata({ params }: PrimitivePageProps): Promise<Metadata> {
  const { slug } = await params;
  const item = getCatalogueItem("primitive", slug);
  if (!item) return {};
  return {
    title: item.title,
    description: item.description,
    alternates: { canonical: siteUrl(`/primitives/${item.slug}`) },
    openGraph: {
      type: "article",
      title: item.title,
      description: item.description,
      url: siteUrl(`/primitives/${item.slug}`),
      images: [siteUrl(item.preview.card ?? SITE_OG_IMAGE_PATH)],
    },
  };
}

function cardOf(item: CatalogueItem) {
  return {
    kind: item.kind,
    slug: item.slug,
    title: item.title,
    description: item.description,
    category: item.category,
    preview: item.preview.card,
    href: catalogueItemHref(item),
  };
}

// The cards of "Used by" and "Uses" sit in the 880px column, two per row.
const COLUMN_CARD_SIZES = "(min-width: 880px) 420px, (min-width: 700px) 50vw, 100vw";

function ItemCards({ items }: { items: readonly CatalogueItem[] }) {
  return (
    <div className="grid gap-5 min-[700px]:grid-cols-2">
      {items.map((item) => (
        <CatalogueCard item={cardOf(item)} key={`${item.kind}/${item.slug}`} sizes={COLUMN_CARD_SIZES} />
      ))}
    </div>
  );
}

function SourceEntry({ source }: { source: ItemSource }) {
  const href = source.url ?? (source.doi ? `https://doi.org/${source.doi}` : undefined);
  return (
    <li className="text-copy-14 text-gray-900">
      {source.term ? <span className="text-gray-1000">{source.term}: </span> : null}
      {href ? (
        <a className="text-gray-1000 underline underline-offset-4" href={href} rel="noreferrer" target="_blank">
          {source.title}
        </a>
      ) : (
        <span className="text-gray-1000">{source.title}</span>
      )}
      {`, ${source.authors.join(", ")} (${source.year})`}
      {source.venue ? `. ${source.venue}.` : "."}
    </li>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="flex flex-col gap-4">
      <h2 className="font-medium text-heading-24 text-gray-1000 tracking-tight">{title}</h2>
      {children}
    </section>
  );
}

const PrimitivePage = async ({ params }: PrimitivePageProps) => {
  const { slug } = await params;
  const item = getCatalogueItem("primitive", slug);
  if (!item) notFound();

  const [readme, sources] = await Promise.all([readCatalogueReadme(item), readPrimitiveSources(item)]);
  const usedBy = resolveCatalogueRefs(item.usedBy);
  const uses = resolveCatalogueRefs(item.uses.map((used) => ({ kind: "primitive", slug: used })));

  return (
    <main className="mx-auto w-full max-w-[880px] px-4 pt-12 pb-32 sm:px-6">
      <div className="mb-6">
        <div className="flex flex-col gap-4 md:flex-row md:items-end md:justify-between">
          <h1 className="font-medium! text-heading-32 text-gray-1000 tracking-tighter sm:text-heading-40">
            {item.title}
          </h1>
          <div className="flex flex-wrap items-center gap-2 md:shrink-0">
            <Button asChild size="sm" variant="outline">
              <Link href={`/preview/primitives/${item.slug}`}>Open fullscreen</Link>
            </Button>
          </div>
        </div>
        <p className="mt-3 text-copy-14 text-gray-900">
          <span className="text-gray-1000">Primitive</span>
          {` · ${item.category}`}
        </p>
        <p className="mt-3 max-w-2xl text-copy-16 text-gray-900">{item.description}</p>
      </div>

      <div className="flex flex-col gap-12">
        <ExamplePreview slug={item.slug} src={`/preview/primitives/${item.slug}`} title={item.title} />

        {usedBy.length > 0 ? (
          <Section title="Used by">
            <ItemCards items={usedBy} />
          </Section>
        ) : null}

        {readme ? <CatalogueReadme markdown={readme} /> : null}

        <Section title="Source">
          <ExampleSourceViewer files={sources} />
        </Section>

        {item.meta.sources.length > 0 ? (
          <Section title="Sources">
            <ul className="flex list-disc flex-col gap-2 pl-5">
              {item.meta.sources.map((source) => (
                <SourceEntry key={`${source.term ?? ""}${source.title}`} source={source} />
              ))}
            </ul>
          </Section>
        ) : null}

        {uses.length > 0 ? (
          <Section title="Uses">
            <ItemCards items={uses} />
          </Section>
        ) : null}
      </div>
    </main>
  );
};

export default PrimitivePage;
