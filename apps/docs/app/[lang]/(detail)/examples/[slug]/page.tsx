import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@vercel/geistdocs/components/button";
import { ExampleActions } from "@/components/example-actions";
import { CatalogueDetail } from "@/components/catalogue-detail";
import { translations } from "@/geistdocs";
import { catalogueItemsOf, getCatalogueItem } from "@/lib/catalogue";
import { getExample } from "@/lib/examples-registry";
import { buildExamplePrompt, buildV0OpenUrl } from "@/lib/example-actions";
import { buildExampleSourceMarkdown } from "@/lib/example-readme";
import { localizedSitePath, SITE_OG_IMAGE_PATH, siteUrl } from "@/lib/site";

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
    if (!item?.loadPage) return {};
    return {
      title: item.title,
      description: item.description,
      alternates: { canonical: siteUrl(`/examples/${item.slug}`), types: { "text/markdown": siteUrl(`/examples/${item.slug}.md`) } },
      openGraph: {
        type: "article",
        title: item.title,
        description: item.description,
        url: siteUrl(`/examples/${item.slug}`),
        images: [siteUrl(item.preview.hero ?? SITE_OG_IMAGE_PATH)],
      },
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
    openGraph: {
      type: "article",
      title: example.meta.title,
      description: example.meta.description,
      url: siteUrl(`/examples/${example.meta.slug}`),
      images: example.meta.hero
        ? [siteUrl(example.meta.hero)]
        : [siteUrl(SITE_OG_IMAGE_PATH)],
    },
  };
}

const ExampleDetailPage = async ({ params }: ExampleDetailPageProps) => {
  const { lang, slug } = await params;
  const item = getCatalogueItem("example", slug);
  if (!item?.loadPage) notFound();
  const example = getExample(slug);

  return (
    <CatalogueDetail item={item} files={example?.sources}>
      {example ? (
        <div className="mt-8 flex flex-wrap items-center gap-2">
          {example.meta.guide ? (
            <Button asChild size="sm" variant="outline">
              <Link href={localizedSitePath(example.meta.guide, lang)}>Read guide</Link>
            </Button>
          ) : null}
          <ExampleActions
            downloadUrl={`/examples/${slug}/download`}
            prompt={buildExamplePrompt(example)}
            source={buildExampleSourceMarkdown(example)}
            v0Url={buildV0OpenUrl(example)}
          />
        </div>
      ) : null}
    </CatalogueDetail>
  );
};

export default ExampleDetailPage;
