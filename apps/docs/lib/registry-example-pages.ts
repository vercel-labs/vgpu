import { registryExamplePageLoaders } from './registry-example-pages.generated';

/** Non-download scenes keep /preview/examples/<slug>. Downloadable pages retain /preview/<slug>
 * and their own generated loader chunk so their bundle budgets remain independently enforceable. */
export { registryExamplePageLoaders };

export type RegistryExamplePageName = keyof typeof registryExamplePageLoaders;

export const registryExamplePageNames = Object.keys(registryExamplePageLoaders) as RegistryExamplePageName[];

export function isRegistryExamplePageName(slug: string): slug is RegistryExamplePageName {
  return Object.hasOwn(registryExamplePageLoaders, slug);
}
