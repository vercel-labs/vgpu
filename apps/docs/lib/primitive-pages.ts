import type { ExampleComponentLoader } from './example-components';

/**
 * The `page` of each registry primitive that has one: a component following
 * `ExampleComponentModule`, mounted at `/preview/primitives/<name>`. Kept apart from
 * `exampleComponentLoaders`: primitives are not gallery examples and are not in `example-slugs.ts`.
 */
export const primitivePageLoaders = {
  'fft-ocean': () => import('../registry/fft-ocean/page'),
} satisfies Record<string, ExampleComponentLoader>;

export type PrimitivePageName = keyof typeof primitivePageLoaders;

export const primitivePageNames = Object.keys(primitivePageLoaders) as PrimitivePageName[];

export function isPrimitivePageName(name: string): name is PrimitivePageName {
  return Object.hasOwn(primitivePageLoaders, name);
}
