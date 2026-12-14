import 'server-only';

import type { CatalogueCardItem } from '@/components/catalogue-card';
import { catalogueItemsOf, getCatalogueItem, type CatalogueItem, type ExampleCatalogueItem } from './catalogue';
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

/** The examples of `apps/docs/registry/` that have a live page, listed first in the examples gallery. */
function registryExamplesWithPages(): ExampleCatalogueItem[] {
  return catalogueItemsOf('example').filter((item) => item.folder.startsWith('registry/') && item.loadPage);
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
  return [...registryExamplesWithPages(), ...galleryExamples].map(galleryItemOf);
}

export function primitiveGalleryItems(): GalleryItem[] {
  return catalogueItemsOf('primitive').map(galleryItemOf);
}
