import { isExampleSlug, type ExampleSlug } from './example-slugs';
import type { PrimitiveSlug, RegistryExampleSlug } from './registry-index.generated';
import { registryExampleSlugs, registryPrimitiveSlugs } from './registry-slugs.generated';

/**
 * Generated from registry/<slug> and registry/examples/<slug>. Only (kind, slug) is unique. Names only:
 * server pages and the proxy ask here which pages exist, and never reach a demo to find out.
 */
export { registryExampleSlugs, registryPrimitiveSlugs };
export type { PrimitiveSlug, RegistryExampleSlug };

const primitiveSlugSet: ReadonlySet<string> = new Set(registryPrimitiveSlugs);

export function isPrimitiveSlug(slug: string): slug is PrimitiveSlug {
  return primitiveSlugSet.has(slug);
}

/** The examples served at `/preview/examples/<slug>`; downloadable ones stay at `/preview/<slug>`. */
export type RegistryExamplePageSlug = Exclude<RegistryExampleSlug, ExampleSlug>;

export const registryExamplePageSlugs = registryExampleSlugs.filter(
  (slug): slug is RegistryExamplePageSlug => !isExampleSlug(slug),
);

const registryExamplePageSlugSet: ReadonlySet<string> = new Set(registryExamplePageSlugs);

export function isRegistryExamplePageSlug(slug: string): slug is RegistryExamplePageSlug {
  return registryExamplePageSlugSet.has(slug);
}
