import type { ExampleComponentLoader } from './example-components';
import type { RegistryExampleSlug } from './registry-slugs';

/**
 * The live page of each registry example: a component following `ExampleComponentModule`, mounted at
 * `/preview/<slug>` like a gallery example and shown on `/examples/<slug>`. Kept apart from
 * `exampleComponentLoaders`, whose keys are the gallery examples of the frozen examples API, and from
 * `primitivePageLoaders`. This is the client half of `catalogue.ts` for these items.
 */
export const registryExamplePageLoaders = {
  'realistic-ocean': () => import('../registry/realistic-ocean/page'),
} satisfies Record<RegistryExampleSlug, ExampleComponentLoader>;

export type RegistryExamplePageName = keyof typeof registryExamplePageLoaders;

export const registryExamplePageNames = Object.keys(registryExamplePageLoaders) as RegistryExamplePageName[];

export function isRegistryExamplePageName(slug: string): slug is RegistryExamplePageName {
  return Object.hasOwn(registryExamplePageLoaders, slug);
}
