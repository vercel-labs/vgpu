import { getExample } from "../../../../lib/examples-registry";
import { buildExampleReadme } from "../../../../lib/example-readme";
import { translations } from "../../../../geistdocs";
import { registryDetail } from "../../../../lib/registry-markdown";
import { registryExampleSlugs } from "../../../../lib/registry-slugs";

export const revalidate = false;
export function generateStaticParams() {
  return Object.keys(translations).flatMap((lang) =>
    registryExampleSlugs.map((slug) => ({ lang, slug })),
  );
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ lang: string; slug: string }> },
) {
  const { lang, slug } = await params;
  const example = getExample(slug);
  return registryDetail(lang, "example", slug, example ? (canPull) => buildExampleReadme(example, canPull) : undefined);
}
