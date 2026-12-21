import type { ExampleSlug } from './example-slugs';
import type { DownloadableExampleMeta, ItemThumbOptions } from './item-meta';

export type ExampleThumbOptions = ItemThumbOptions;

/** A registry example exposed through the stable download API. */
export interface ExampleMetaDefinition extends DownloadableExampleMeta {
  readonly slug: ExampleSlug;
}

export interface ExampleMeta extends ExampleMetaDefinition {
  readonly thumbnail?: string;
  readonly hero?: string;
}
