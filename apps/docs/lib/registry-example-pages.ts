/** Non-download scenes keep /preview/examples/<slug>. Downloadable pages retain /preview/<slug>
 * and their own generated loader chunk so their bundle budgets remain independently enforceable.
 * For the preview's client component only; server code reads names from `registry-slugs.ts`. */
export { registryExamplePageLoaders } from './registry-example-pages.generated';
