import type { ExampleComponentLoader } from './example-components';
import type { RegistryExampleSlug } from './registry-slugs';

// Keep registry scenes out of the versioned gallery API. Not every item has a live page yet.
export const registryExamplePageLoaders = {
  'curl-smoke': () => import('../registry/curl-smoke/page'),
  'rocky-coast': () => import('../registry/rocky-coast/page'),
  'still-life': () => import('../registry/still-life/page'),
  undertow: () => import('../registry/undertow/page'),
} satisfies Partial<Record<RegistryExampleSlug, ExampleComponentLoader>>;

export type LiveSlug = keyof typeof registryExamplePageLoaders;
export function isLiveSlug(slug: string): slug is LiveSlug {
  return Object.hasOwn(registryExamplePageLoaders, slug);
}
