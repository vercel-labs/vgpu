import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@vercel/geistdocs/components/button";
import {
  CatalogueItemCards,
  CatalogueSection,
  CatalogueSources,
} from "@/components/catalogue-item-sections";
import { CatalogueReadme } from "@/components/catalogue-readme";
import { ExamplePreview } from "@/components/example-preview";
import { ExampleSourceViewer } from "@/components/example-source-viewer";
import { translations } from "@/geistdocs";
import { catalogueItemsOf, getCatalogueItem } from "@/lib/catalogue";
import { readCatalogueReadme, readRegistrySources, resolveCatalogueRefs } from "@/lib/catalogue-pages";
import { SITE_OG_IMAGE_PATH, siteUrl } from "@/lib/site";

// The page of a registry primitive, laid out like `/examples/<slug>`: the primitive's raw output live
// in one canvas (the page `/preview/primitives/<slug>` mounts, with no controls), the items that use
// it, its README, the files it installs and the papers it follows.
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

const PrimitivePage = async ({ params }: PrimitivePageProps) => {
  const { slug } = await params;
  const item = getCatalogueItem("primitive", slug);
  if (!item) notFound();

  const [readme, sources] = await Promise.all([readCatalogueReadme(item), readRegistrySources(item)]);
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
          <CatalogueSection title="Used by">
            <CatalogueItemCards items={usedBy} />
          </CatalogueSection>
        ) : null}

        {readme ? <CatalogueReadme markdown={readme} /> : null}

        <CatalogueSection title="Source">
          <ExampleSourceViewer files={sources} />
        </CatalogueSection>

        {item.meta.sources.length > 0 ? (
          <CatalogueSection title="Sources">
            <CatalogueSources sources={item.meta.sources} />
          </CatalogueSection>
        ) : null}

        {uses.length > 0 ? (
          <CatalogueSection title="Uses">
            <CatalogueItemCards items={uses} />
          </CatalogueSection>
        ) : null}
      </div>
    </main>
  );
};

export default PrimitivePage;
