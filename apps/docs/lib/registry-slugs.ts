/**
 * The items under `apps/docs/registry/<slug>/`, by kind. Each slug is its folder's name and is unique
 * within its kind; an example and a primitive may share one (`fft-ocean`). The gallery examples under
 * `apps/docs/examples/` are listed in `example-slugs.ts`. The lists are generated from the folders
 * (`pnpm registry:index`, see `registry-index.generated.ts`): adding an item adds only its folder.
 */
export {
  registryExampleSlugs,
  registryPrimitiveSlugs,
  type PrimitiveSlug,
  type RegistryExampleSlug,
} from './registry-index.generated';
