import { catalogue, type CatalogueKind } from '@/lib/catalogue';
import { readPullTree, registryEntry } from '@/lib/item-files';
import { createZip } from '@/lib/zip';

/**
 * An item as a ZIP: the files `vgpu registry pull` writes, with the primitives it uses, so its imports
 * resolve. Written once at build time. The gallery examples keep the address they always had,
 * `/examples/<slug>/download`.
 */
export const dynamic = 'force-static';
export const dynamicParams = false;

export async function generateStaticParams() {
  const items = await Promise.all(catalogue.map(({ kind, slug }) => registryEntry(kind, slug)));
  return items.filter(({ canPull }) => canPull).map(({ kind, slug }) => ({ kind, slug }));
}

export async function GET(_request: Request, { params }: { params: Promise<{ kind: string; slug: string }> }) {
  const { kind, slug } = await params;
  const files = await readPullTree(kind as CatalogueKind, slug);
  const archive = createZip(files.map(({ name, content }) => ({ name: `${slug}/${name}`, content })));
  return new Response(archive, {
    headers: {
      'Content-Disposition': `attachment; filename="${slug}.zip"`,
      'Content-Type': 'application/zip',
      'X-Content-Type-Options': 'nosniff',
    },
  });
}
