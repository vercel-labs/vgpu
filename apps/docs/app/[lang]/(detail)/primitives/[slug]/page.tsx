import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@vercel/geistdocs/components/button";
import { CatalogueDetail } from "@/components/catalogue-detail";
import { translations } from "@/geistdocs";
import { catalogueItemsOf, getCatalogueItem } from "@/lib/catalogue";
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

  return (
    <CatalogueDetail item={item}>
      <Button asChild size="sm" variant="outline">
        <Link href={`/preview/primitives/${slug}`}>Open fullscreen</Link>
      </Button>
    </CatalogueDetail>
  );
};

export default PrimitivePage;
