import type { ExampleSlug } from './example-slugs';
import type { GalleryExampleMeta, ItemThumbOptions } from './item-meta';

export type ExampleThumbOptions = ItemThumbOptions;

/** Data-only contract for a migrated example's meta.ts export: the item metadata of a gallery example. */
export interface ExampleMetaDefinition extends GalleryExampleMeta {
  readonly slug: ExampleSlug;
}

export interface ExampleMeta extends ExampleMetaDefinition {
  readonly thumbnail?: string;
  readonly hero?: string;
}
