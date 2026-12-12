import { exampleComponentLoaders, type ExampleComponentLoader } from './example-components';
import type { ExampleMetaDefinition } from './example-meta';
import { examplesMetadata } from './examples-metadata';
import type { ExampleItemMeta, ItemCategory, PrimitiveItemMeta } from './item-meta';
import { primitivePageLoaders } from './primitive-pages';
import { registryExamplePageLoaders } from './registry-example-pages';
import type { PrimitiveSlug } from './registry-slugs';

import { meta as fftOceanMeta } from '../registry/fft-ocean/meta';
import { meta as gerstnerWavesMeta } from '../registry/gerstner-waves/meta';
import { meta as jacobianFoamMeta } from '../registry/jacobian-foam/meta';
import { meta as microfacetWaterMeta } from '../registry/microfacet-water/meta';
import { meta as pyramidBloomMeta } from '../registry/pyramid-bloom/meta';
import { meta as raymarchedCloudLayerMeta } from '../registry/raymarched-cloud-layer/meta';
import { meta as realisticOceanMeta } from '../registry/realistic-ocean/meta';
import { meta as skyViewLutMeta } from '../registry/sky-view-lut/meta';

/**
 * Every item of `apps/docs/examples/` and `apps/docs/registry/`, examples and primitives, in one list.
 * It reads the existing example modules (`examples-metadata.ts`, `example-components.ts`) instead of
 * replacing them: their order, keys and literal shapes are read by `scripts/ingest-examples.mjs`, the
 * examples API and the bundle check. Import it from server code only: it holds every item's metadata,
 * while the client loads a page through `example-components.ts` or `primitive-pages.ts` alone.
 */

export type CatalogueKind = 'example' | 'primitive';

export interface CatalogueItemRef {
  readonly kind: CatalogueKind;
  readonly slug: string;
}

interface CatalogueItemBase extends CatalogueItemRef {
  readonly title: string;
  readonly description: string;
  readonly category: ItemCategory | undefined;
  /** The item's folder, relative to `apps/docs`. */
  readonly folder: string;
  /** Public paths of the committed pictures. */
  readonly preview: { readonly card: string | undefined; readonly hero: string | undefined };
  /** The item's page, a module exporting `Example`; undefined while it has none. */
  readonly loadPage: ExampleComponentLoader | undefined;
  readonly uses: readonly PrimitiveSlug[];
  /** The items whose `uses` names this one, in catalogue order. Derived; nobody writes it. */
  readonly usedBy: readonly CatalogueItemRef[];
}

export interface ExampleCatalogueItem extends CatalogueItemBase {
  readonly kind: 'example';
  readonly meta: ExampleMetaDefinition | ExampleItemMeta;
}

export interface PrimitiveCatalogueItem extends CatalogueItemBase {
  readonly kind: 'primitive';
  readonly slug: PrimitiveSlug;
  readonly meta: PrimitiveItemMeta;
}

export type CatalogueItem = ExampleCatalogueItem | PrimitiveCatalogueItem;

const registryExamples = [realisticOceanMeta] as const satisfies readonly ExampleItemMeta[];

const registryPrimitives = {
  'fft-ocean': fftOceanMeta,
  'gerstner-waves': gerstnerWavesMeta,
  'jacobian-foam': jacobianFoamMeta,
  'microfacet-water': microfacetWaterMeta,
  'pyramid-bloom': pyramidBloomMeta,
  'raymarched-cloud-layer': raymarchedCloudLayerMeta,
  'sky-view-lut': skyViewLutMeta,
} as const satisfies Record<PrimitiveSlug, PrimitiveItemMeta>;

/** An item before `usedBy` is derived; distributes over the union so `kind` still narrows. */
type Unlinked<T extends CatalogueItem> = T extends CatalogueItem ? Omit<T, 'usedBy'> : never;

const galleryItems = examplesMetadata.map(
  (meta): Unlinked<ExampleCatalogueItem> => ({
    kind: 'example',
    slug: meta.slug,
    title: meta.title,
    description: meta.description,
    category: meta.category,
    folder: `examples/${meta.slug}`,
    preview: { card: meta.thumbnail, hero: meta.hero },
    loadPage: exampleComponentLoaders[meta.slug],
    uses: meta.uses ?? [],
    meta,
  }),
);

const registryExampleItems = registryExamples.map(
  (meta): Unlinked<ExampleCatalogueItem> => ({
    kind: 'example',
    slug: meta.slug,
    title: meta.title,
    description: meta.description,
    category: meta.category,
    folder: `registry/${meta.slug}`,
    preview: { card: `/registry/${meta.slug}.card.png`, hero: `/registry/${meta.slug}.hero.png` },
    loadPage: registryExamplePageLoaders[meta.slug],
    uses: meta.uses,
    meta,
  }),
);

const primitiveItems = (Object.keys(registryPrimitives) as PrimitiveSlug[]).map(
  (slug): Unlinked<PrimitiveCatalogueItem> => {
    const meta: PrimitiveItemMeta = registryPrimitives[slug];
    return {
      kind: 'primitive',
      slug,
      title: meta.title,
      description: meta.description,
      category: meta.category,
      folder: `registry/${slug}`,
      preview: { card: `/registry/${slug}.card.png`, hero: undefined },
      loadPage: primitivePageLoaders[slug],
      uses: meta.uses ?? [],
      meta,
    };
  },
);

const unlinked: readonly Unlinked<CatalogueItem>[] = [...galleryItems, ...registryExampleItems, ...primitiveItems];

function usedBy(slug: PrimitiveSlug): CatalogueItemRef[] {
  return unlinked
    .filter((item) => item.uses.includes(slug))
    .map((item) => ({ kind: item.kind, slug: item.slug }));
}

export const catalogue: readonly CatalogueItem[] = unlinked.map(
  (item) => ({ ...item, usedBy: item.kind === 'primitive' ? usedBy(item.slug) : [] }) as CatalogueItem,
);

export function catalogueItemsOf(kind: 'example'): readonly ExampleCatalogueItem[];
export function catalogueItemsOf(kind: 'primitive'): readonly PrimitiveCatalogueItem[];
export function catalogueItemsOf(kind: CatalogueKind): readonly CatalogueItem[];
export function catalogueItemsOf(kind: CatalogueKind): readonly CatalogueItem[] {
  return catalogue.filter((item) => item.kind === kind);
}

export function getCatalogueItem(kind: 'example', slug: string): ExampleCatalogueItem | undefined;
export function getCatalogueItem(kind: 'primitive', slug: string): PrimitiveCatalogueItem | undefined;
export function getCatalogueItem(kind: CatalogueKind, slug: string): CatalogueItem | undefined;
export function getCatalogueItem(kind: CatalogueKind, slug: string): CatalogueItem | undefined {
  return catalogue.find((item) => item.kind === kind && item.slug === slug);
}
