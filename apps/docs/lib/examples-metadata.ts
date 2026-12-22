import { newestFirst } from './example-added-on';
import { exampleThumbs } from './example-thumbs.generated';
import type { ExampleMeta, ExampleMetaDefinition } from './example-meta';
import { exampleSlugs, type ExampleSlug } from './example-slugs';

import { registryExampleMetas } from './registry-metas.generated';

function withThumbnails(meta: ExampleMetaDefinition): ExampleMeta {
  return {
    ...meta,
    thumbnail: exampleThumbs[meta.slug]?.card,
    hero: exampleThumbs[meta.slug]?.hero,
  };
}

/** Compatibility view for downloads and existing links, derived solely from registry metadata. */
export const examplesMetadata = exampleSlugs.map((slug) => withThumbnails(registryExampleMetas[slug]));
export const exampleMetadataBySlug = Object.fromEntries(
  examplesMetadata.map((meta) => [meta.slug, meta]),
) as Record<ExampleSlug, ExampleMeta>;

/** The gallery's display order: the most recently added example first. */
export const examplesNewestFirst = newestFirst(examplesMetadata);

export function getExampleMetadata(slug: string): ExampleMeta | undefined {
  return Object.hasOwn(exampleMetadataBySlug, slug) ? exampleMetadataBySlug[slug as ExampleSlug] : undefined;
}
