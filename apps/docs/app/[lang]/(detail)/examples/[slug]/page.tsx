import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@vercel/geistdocs/components/button";
import { CatalogueDetail } from "@/components/catalogue-detail";
import { translations } from "@/geistdocs";
import { catalogueItemsOf, getCatalogueItem } from "@/lib/catalogue";
import { getExample } from "@/lib/examples-registry";
import { localizedSitePath, pageOpenGraph, siteUrl } from "@/lib/site";

interface ExampleDetailPageProps {
  params: Promise<{ lang: string; slug: string }>;
}

export function generateStaticParams() {
  const items = catalogueItemsOf("example");
  return Object.keys(translations).flatMap((lang) => items.map(({ slug }) => ({ lang, slug })));
}

export async function generateMetadata({
  params,
}: ExampleDetailPageProps): Promise<Metadata> {
  const { slug } = await params;
  const example = getExample(slug);
  if (!example) {
    const item = getCatalogueItem("example", slug);
    if (!item) return {};
    return {
      title: item.title,
      description: item.description,
      alternates: { canonical: siteUrl(`/examples/${item.slug}`), types: { "text/markdown": siteUrl(`/examples/${item.slug}.md`) } },
      openGraph: pageOpenGraph({
        type: "article",
        title: item.title,
        description: item.description,
        path: `/examples/${item.slug}`,
        image: item.preview.hero,
      }),
    };
  }

  return {
    title: example.meta.title,
    description: example.meta.description,
    alternates: {
      canonical: siteUrl(`/examples/${example.meta.slug}`),
      types: {
        "text/markdown": siteUrl(`/examples/${example.meta.slug}.md`),
      },
    },
    openGraph: pageOpenGraph({
      type: "article",
      title: example.meta.title,
      description: example.meta.description,
      path: `/examples/${example.meta.slug}`,
      image: example.meta.hero,
    }),
  };
}

const ExampleDetailPage = async ({ params }: ExampleDetailPageProps) => {
  const { lang, slug } = await params;
  const item = getCatalogueItem("example", slug);
  if (!item) notFound();
  const guide = getExample(slug)?.meta.guide;

  return (
    <CatalogueDetail
      guide={
        guide ? (
          <Button asChild size="sm" variant="outline">
            <Link href={localizedSitePath(guide, lang)}>Read guide</Link>
          </Button>
        ) : null
      }
      item={item}
    />
  );
};

export default ExampleDetailPage;
