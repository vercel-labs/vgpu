/**
 * The `page` of each registry primitive: a component following `ExampleComponentModule`, mounted at
 * `/preview/primitives/<slug>`. Kept apart from `exampleComponentLoaders`: primitives are not gallery
 * examples and are not in `example-slugs.ts`. For the preview's client component only; server code
 * reads names from `registry-slugs.ts`. Its keys are exactly the catalogue's primitives, so every
 * primitive has a page. The map is generated from the registry folders (`pnpm registry:index`, see
 * `registry-index.generated.ts`).
 */
export { primitivePageLoaders } from './registry-index.generated';
