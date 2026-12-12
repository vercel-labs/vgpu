import 'server-only';

import type { CatalogueCardItem } from '@/components/catalogue-card';
import { catalogueItemsOf, getCatalogueItem, type CatalogueItem } from './catalogue';
import { catalogueItemHref } from './catalogue-pages';
import { examplesNewestFirst } from './examples-metadata';
import { registryExamplesWithPages } from './examples-page-tree';

/**
 * What the gallery (`/examples`) lists, from the catalogue: the registry examples with a page, the
 * gallery examples newest first, then the primitives. Plain data for the client list, which filters it
 * without running any shader: every picture is a committed preview.
 */
export interface GalleryItem extends CatalogueCardItem {
  readonly tags: readonly string[];
}

function galleryItemOf(item: CatalogueItem): GalleryItem {
  const tags = item.kind === 'example' && 'tags' in item.meta ? (item.meta.tags ?? []) : [];
  return {
    kind: item.kind,
    slug: item.slug,
    title: item.title,
    description: item.description,
    category: item.category,
    preview: item.preview.card,
    href: catalogueItemHref(item),
    tags,
    uses: item.uses.flatMap((slug) => getCatalogueItem('primitive', slug)?.title ?? []),
  };
}

export function galleryItems(): GalleryItem[] {
  const galleryExamples = examplesNewestFirst.flatMap((meta) => getCatalogueItem('example', meta.slug) ?? []);
  return [...registryExamplesWithPages(), ...galleryExamples, ...catalogueItemsOf('primitive')].map(galleryItemOf);
}
