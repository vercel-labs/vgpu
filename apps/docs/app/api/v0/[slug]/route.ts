import { catalogueItemsOf, getCatalogueItem } from '@/lib/catalogue';
import { buildPageV0RegistryItem } from '@/lib/example-actions';
import { readPageFiles } from '@/lib/item-files';

/** What `Open in v0` sends for a registry example. A downloadable example has `/examples/<slug>/v0.json`. */
export const dynamic = 'force-static';
export const dynamicParams = false;

export async function generateStaticParams() {
  const items = await Promise.all(
    catalogueItemsOf('example').map(async ({ slug }) => ((await readPageFiles(slug)) ? [{ slug }] : [])),
  );
  return items.flat();
}

export async function GET(_request: Request, { params }: { params: Promise<{ slug: string }> }) {
  const { slug } = await params;
  const item = getCatalogueItem('example', slug);
  const page = await readPageFiles(slug);
  if (!item || !page) return new Response(null, { status: 404 });
  return Response.json(buildPageV0RegistryItem(item, page));
}
