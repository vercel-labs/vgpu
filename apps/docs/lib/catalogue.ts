import { exampleComponentLoaders, type ExampleComponentLoader } from './example-components';
import { isExampleSlug } from './example-slugs';
import { exampleThumbs } from './example-thumbs.generated';
import type { ExampleItemMeta, ItemCategory, PrimitiveItemMeta } from './item-meta';
import { primitivePageLoaders } from './primitive-pages';
import { registryExamplePageLoaders } from './registry-example-pages';
import { registryExampleMetas, registryPrimitiveMetas } from './registry-metas.generated';
import { registryExampleSlugs, type PrimitiveSlug } from './registry-slugs';

/** Server-side view of the generated registry. Clients import only their route's loader table. */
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
  readonly meta: ExampleItemMeta;
}

export interface PrimitiveCatalogueItem extends CatalogueItemBase {
  readonly kind: 'primitive';
  readonly slug: PrimitiveSlug;
  readonly meta: PrimitiveItemMeta;
}

export type CatalogueItem = ExampleCatalogueItem | PrimitiveCatalogueItem;

const registryPrimitives: Readonly<Record<PrimitiveSlug, PrimitiveItemMeta>> = registryPrimitiveMetas;

/** An item before `usedBy` is derived; distributes over the union so `kind` still narrows. */
type Unlinked<T extends CatalogueItem> = T extends CatalogueItem ? Omit<T, 'usedBy'> : never;

const exampleItems = registryExampleSlugs.map((slug): Unlinked<ExampleCatalogueItem> => {
  const meta: ExampleItemMeta = registryExampleMetas[slug];
  const downloadable = isExampleSlug(slug);
  return {
    kind: 'example',
    slug,
    title: meta.title,
    description: meta.description,
    category: meta.category,
    folder: `registry/examples/${slug}`,
    preview: downloadable
      ? { card: exampleThumbs[slug]?.card, hero: exampleThumbs[slug]?.hero }
      : { card: `/registry/${slug}.card.png`, hero: `/registry/${slug}.hero.png` },
    loadPage: downloadable ? exampleComponentLoaders[slug] : registryExamplePageLoaders[slug],
    uses: meta.uses ?? [],
    meta,
  };
});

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

const unlinked: readonly Unlinked<CatalogueItem>[] = [...exampleItems, ...primitiveItems];

function usedBy(slug: PrimitiveSlug): CatalogueItemRef[] {
  return unlinked
    .filter((item) => item.uses.includes(slug))
    .map((item) => ({ kind: item.kind, slug: item.slug }));
}

export const catalogue: readonly CatalogueItem[] = unlinked.map(
  (item) => ({ ...item, usedBy: item.kind === 'primitive' ? usedBy(item.slug) : [] }) as CatalogueItem,
);

const byKind = {
  example: new Map<string, ExampleCatalogueItem>(),
  primitive: new Map<string, PrimitiveCatalogueItem>(),
};
for (const item of catalogue) {
  if (item.kind === 'example') byKind.example.set(item.slug, item);
  else byKind.primitive.set(item.slug, item);
}

export function catalogueItemsOf(kind: 'example'): readonly ExampleCatalogueItem[];
export function catalogueItemsOf(kind: 'primitive'): readonly PrimitiveCatalogueItem[];
export function catalogueItemsOf(kind: CatalogueKind): readonly CatalogueItem[];
export function catalogueItemsOf(kind: CatalogueKind): readonly CatalogueItem[] {
  return [...byKind[kind].values()];
}

export function getCatalogueItem(kind: 'example', slug: string): ExampleCatalogueItem | undefined;
export function getCatalogueItem(kind: 'primitive', slug: string): PrimitiveCatalogueItem | undefined;
export function getCatalogueItem(kind: CatalogueKind, slug: string): CatalogueItem | undefined;
export function getCatalogueItem(kind: CatalogueKind, slug: string): CatalogueItem | undefined {
  return byKind[kind].get(slug);
}
