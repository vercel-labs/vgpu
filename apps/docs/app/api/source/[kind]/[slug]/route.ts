import { catalogue, getCatalogueItem, type CatalogueKind } from '@/lib/catalogue';
import { readItemSources } from '@/lib/item-files';
import { highlightSources } from '@/lib/shiki';

/**
 * An item's source files, highlighted, for the Source tab of its page (`components/item-source.tsx`).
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
  return Response.json(await highlightSources(await readItemSources(item)));
}
