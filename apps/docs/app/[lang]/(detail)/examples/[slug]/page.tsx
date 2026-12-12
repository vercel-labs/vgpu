import type { Metadata } from "next";
import Link from "next/link";
import { notFound } from "next/navigation";
import { Button } from "@vercel/geistdocs/components/button";
import { ExampleActions } from "@/components/example-actions";
import { CatalogueDetail } from "@/components/catalogue-detail";
import { translations } from "@/geistdocs";
import { getCatalogueItem } from "@/lib/catalogue";
import { registryExamplePageNames } from "@/lib/registry-example-pages";
// TGEIST-09: `examples`/`getExample` are the verbatim registry ported by
// TGEIST-07 (`lib/examples-registry.ts`) -- unmodified by this ticket.
import { examples, getExample } from "@/lib/examples-registry";
import { buildExamplePrompt, buildV0OpenUrl } from "@/lib/example-actions";
import { buildExampleSourceMarkdown } from "@/lib/example-readme";
import { localizedSitePath, SITE_OG_IMAGE_PATH, siteUrl } from "@/lib/site";

interface ExampleDetailPageProps {
  params: Promise<{ lang: string; slug: string }>;
}

export function generateStaticParams() {
  return Object.keys(translations).flatMap((lang) => [
    ...examples.map((example) => ({ lang, slug: example.meta.slug })),
    // Registry examples with a live page; they are not in the frozen examples API.
    ...registryExamplePageNames.map((slug) => ({ lang, slug })),
  ]);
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
      alternates: { canonical: siteUrl(`/examples/${item.slug}`) },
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
      <Button asChild size="sm" variant="outline">
        <Link href={`/preview/${slug}`}>Open fullscreen</Link>
      </Button>
      {example?.meta.guide ? (
        <Button asChild size="sm" variant="outline">
          <Link href={localizedSitePath(example.meta.guide, lang)}>Read guide</Link>
        </Button>
      ) : null}
      {example ? (
        <ExampleActions
          downloadUrl={`/examples/${slug}/download`}
          prompt={buildExamplePrompt(example)}
          source={buildExampleSourceMarkdown(example)}
          v0Url={buildV0OpenUrl(example)}
        />
      ) : null}
    </CatalogueDetail>
  );
};

export default ExampleDetailPage;
