import { catalogue, getCatalogueItem, type CatalogueKind } from '@/lib/catalogue';
import { buildSourceMarkdown } from '@/lib/example-readme';
import { readItemSources } from '@/lib/item-files';

/** An item's source as one Markdown document: what "Copy source" copies, and a page for agents. */
export const dynamic = 'force-static';
export const dynamicParams = false;

export function generateStaticParams() {
  return catalogue.map(({ kind, slug }) => ({ kind, slug }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ kind: string; slug: string }> }) {
  const { kind, slug } = await params;
  const item = getCatalogueItem(kind as CatalogueKind, slug);
  if (!item) return new Response(null, { status: 404 });
  return new Response(buildSourceMarkdown(item.title, await readItemSources(item)), {
    headers: { 'Content-Type': 'text/markdown; charset=utf-8' },
  });
}
