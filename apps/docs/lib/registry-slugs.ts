/**
 * The items under `apps/docs/registry/<slug>/`, by kind. Each slug is its folder's name and is unique
 * within its kind; an example and a primitive may share one (`fft-ocean`). The gallery examples under
 * `apps/docs/examples/` are listed in `example-slugs.ts`. `pnpm registry:check` fails when a registry
 * folder with a `meta.ts` is missing here or listed under the wrong kind.
 */
export const registryPrimitiveSlugs = [
  'fft-ocean',
  'gerstner-waves',
  'jacobian-foam',
  'microfacet-water',
  'pyramid-bloom',
  'raymarched-cloud-layer',
  'sky-view-lut',
] as const;

export const registryExampleSlugs = ['realistic-ocean'] as const;

export type PrimitiveSlug = (typeof registryPrimitiveSlugs)[number];

export type RegistryExampleSlug = (typeof registryExampleSlugs)[number];
