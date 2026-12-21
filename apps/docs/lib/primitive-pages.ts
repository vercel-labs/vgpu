import { primitivePageLoaders } from './registry-index.generated';

/**
 * The `page` of each registry primitive: a component following `ExampleComponentModule`, mounted at
 * `/preview/primitives/<slug>`. Kept apart from `exampleComponentLoaders`: primitives are not gallery
 * examples and are not in `example-slugs.ts`. This is the client half of `catalogue.ts`, which reads
 * these loaders: the preview's client component imports this map alone, without every item's
 * metadata. Its keys are exactly the catalogue's primitives, so every primitive has a page. The map is
 * generated from the registry folders (`pnpm registry:index`, see `registry-index.generated.ts`).
 */
export { primitivePageLoaders };

export type PrimitivePageName = keyof typeof primitivePageLoaders;

export const primitivePageNames = Object.keys(primitivePageLoaders) as PrimitivePageName[];

export function isPrimitivePageName(slug: string): slug is PrimitivePageName {
  return Object.hasOwn(primitivePageLoaders, slug);
}
