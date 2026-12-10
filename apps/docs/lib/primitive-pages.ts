import type { ExampleComponentLoader } from './example-components';
import type { PrimitiveSlug } from './registry-slugs';

/**
 * The `page` of each registry primitive: a component following `ExampleComponentModule`, mounted at
 * `/preview/primitives/<slug>`. Kept apart from `exampleComponentLoaders`: primitives are not gallery
 * examples and are not in `example-slugs.ts`. This is the client half of `catalogue.ts`, which reads
 * these loaders: the preview's client component imports this map alone, without every item's
 * metadata. Its keys are exactly the catalogue's primitives, so every primitive has a page.
 */
export const primitivePageLoaders = {
  'fft-ocean': () => import('../registry/fft-ocean/page'),
  'gerstner-waves': () => import('../registry/gerstner-waves/page'),
  'jacobian-foam': () => import('../registry/jacobian-foam/page'),
  'microfacet-water': () => import('../registry/microfacet-water/page'),
  'pyramid-bloom': () => import('../registry/pyramid-bloom/page'),
  'raymarched-cloud-layer': () => import('../registry/raymarched-cloud-layer/page'),
  'sky-view-lut': () => import('../registry/sky-view-lut/page'),
} satisfies Record<PrimitiveSlug, ExampleComponentLoader>;

export type PrimitivePageName = keyof typeof primitivePageLoaders;

export const primitivePageNames = Object.keys(primitivePageLoaders) as PrimitivePageName[];

export function isPrimitivePageName(slug: string): slug is PrimitivePageName {
  return Object.hasOwn(primitivePageLoaders, slug);
}
