import { registryExamplePageLoaders } from './registry-index.generated';

/**
 * The live page of each registry example: a component following `ExampleComponentModule`, mounted at
 * `/preview/<slug>` like a gallery example and shown on `/examples/<slug>`. Kept apart from
 * `exampleComponentLoaders`, whose keys are the gallery examples of the frozen examples API, and from
 * `primitivePageLoaders`. This is the client half of `catalogue.ts` for these items. The map is
 * generated from the registry folders (`pnpm registry:index`, see `registry-index.generated.ts`): its
 * keys are exactly the registry examples, so adding an example's folder adds its page, with no route
 * file of its own.
 */
export { registryExamplePageLoaders };

export type RegistryExamplePageName = keyof typeof registryExamplePageLoaders;

export const registryExamplePageNames = Object.keys(registryExamplePageLoaders) as RegistryExamplePageName[];

export function isRegistryExamplePageName(slug: string): slug is RegistryExamplePageName {
  return Object.hasOwn(registryExamplePageLoaders, slug);
}
