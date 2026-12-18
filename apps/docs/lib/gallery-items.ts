import 'server-only';

import type { CatalogueCardItem } from '@/components/catalogue-card';
import { catalogueItemsOf, getCatalogueItem, type CatalogueItem } from './catalogue';
import { catalogueItemHref } from './catalogue-pages';
import { examplesNewestFirst } from './examples-metadata';

/**
 * What the galleries list, from the catalogue: `/examples` shows the registry examples with a page,
 * then the gallery examples newest first; `/primitives` shows the registry primitives. Plain data for
 * the client list, which filters it without running any shader: every picture is a committed preview.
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

export function exampleGalleryItems(): GalleryItem[] {
  const galleryExamples = examplesNewestFirst.flatMap((meta) => getCatalogueItem('example', meta.slug) ?? []);
  const scenes = catalogueItemsOf('example').filter((item) => item.meta.apiOrder === undefined && item.loadPage);
  return [...scenes, ...galleryExamples].map(galleryItemOf);
}

export function primitiveGalleryItems(): GalleryItem[] {
  return catalogueItemsOf('primitive').map(galleryItemOf);
}
