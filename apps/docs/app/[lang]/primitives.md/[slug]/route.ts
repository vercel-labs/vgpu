import { translations } from "../../../../geistdocs";
import { registryDetail } from "../../../../lib/registry-markdown";
import { registryPrimitiveSlugs } from "../../../../lib/registry-slugs";

export const revalidate = false;
export function generateStaticParams() {
  return Object.keys(translations).flatMap((lang) =>
    registryPrimitiveSlugs.map((slug) => ({ lang, slug })),
  );
}

export async function GET(
  _request: Request,
  { params }: { params: Promise<{ lang: string; slug: string }> },
) {
  const { lang, slug } = await params;
  return registryDetail(lang, "primitive", slug);
}
