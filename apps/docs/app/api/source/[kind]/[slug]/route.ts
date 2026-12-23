import { catalogue, getCatalogueItem, type CatalogueKind } from '@/lib/catalogue';
import { isRegistryCatalogueItem, readRegistrySources } from '@/lib/catalogue-pages';
import { getExample } from '@/lib/examples-registry';
import { highlightSources } from '@/lib/shiki';

/**
 * An item's source files, highlighted, for the disclosure on its page (`components/example-source.tsx`).
 * Written once at build time and served as a file.
 */
export const dynamic = 'force-static';
export const dynamicParams = false;

export function generateStaticParams() {
  return catalogue.map(({ kind, slug }) => ({ kind, slug }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ kind: string; slug: string }> }) {
  const { kind, slug } = await params;
  const item = getCatalogueItem(kind as CatalogueKind, slug);
  if (!item) return new Response(null, { status: 404 });
  const example = kind === 'example' ? getExample(slug) : undefined;
  const files = example?.sources ?? (isRegistryCatalogueItem(item) ? await readRegistrySources(item) : []);
  return Response.json(await highlightSources(files));
}
