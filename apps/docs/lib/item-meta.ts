import type { PrimitiveSlug } from './registry-slugs';

/**
 * The metadata of one item, example or primitive: what its `meta.ts` exports. Registry items
 * (`apps/docs/registry/<slug>/meta.ts`) declare `satisfies ExampleItemMeta` or
 * `satisfies PrimitiveItemMeta`; the gallery examples (`apps/docs/examples/<slug>/meta.ts`) are checked
 * against `GalleryExampleMeta` through `ExampleMetaDefinition` in `examples-metadata.ts`.
 * `catalogue.ts` lists every item of both folders.
 */

/** What an item is. Slugs are unique within a kind. `material` is reserved: no item has it yet. */
export type ItemKind = 'example' | 'primitive' | 'material';

/** The family of an item, whatever its kind. A closed list: add a value here when an item needs it. */
export const itemCategories = ['water', 'sky', 'post', 'noise', 'geometry', 'input'] as const;

export type ItemCategory = (typeof itemCategories)[number];

/** Options of the pre-rendered preview, read by `scripts/render-example-thumbs.mjs`. */
export interface ItemThumbOptions {
  readonly warmupFrames?: number;
  readonly time?: number;
  readonly dt?: number;
  readonly note?: string;
  readonly requiredLimits?: Readonly<Record<string, number>>;
}

/** A paper, talk or course note the item follows. */
export interface ItemSource {
  /** The part of the item it is the source of, when an item has several sources. */
  readonly term?: string;
  readonly title: string;
  readonly authors: readonly string[];
  readonly year: number;
  readonly venue?: string;
  readonly url?: string;
  readonly doi?: string;
  readonly note?: string;
}

/** The maths the item implements, in the convention of its code. */
export interface ItemDerivation {
  /** The repository folder the item was extracted from, when it was. */
  readonly extractedFrom?: string;
  readonly equations: readonly string[];
  readonly note?: string;
}

/**
 * The files of a registry item, by role, as paths relative to its folder. `wgsl`, `passes` and
 * `typescript` are installed with the item; `demo`, `page` and `tests` are not. A file listed under no
 * role counts as installed, except `meta.ts`, `render-thumbnail.ts`, `page.tsx`, `demo/**` and
 * `*.test.ts`.
 */
export interface ItemFileRoles {
  /** WGSL functions and structs with no bindings, at the item's root. */
  readonly wgsl: string;
  /** The item's own render and compute passes. */
  readonly passes?: readonly string[];
  /** The TypeScript that creates the item's resources and encodes its passes. */
  readonly typescript?: string;
  /** Headless drawing and measurement code (`demo/render.ts`). */
  readonly demo?: readonly string[];
  /** The live page (`page.tsx`) and the files only it uses. */
  readonly page?: readonly string[];
  /** Tests, CPU references, probes and fixtures. */
  readonly tests?: readonly string[];
}

/** Fields every item may have. */
interface ItemMetaBase {
  /** The folder name; unique within the item's kind. */
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  readonly category?: ItemCategory;
  /**
   * The primitives the item's installed files import; installing the item copies them too.
   * `pnpm registry:check` fails on an undeclared import, on a declared primitive no installed file
   * imports, and on a cycle.
   */
  readonly uses?: readonly PrimitiveSlug[];
  /** The npm packages the item's installed files import (`vgpu`), without versions. */
  readonly dependencies?: readonly string[];
  readonly thumb?: ItemThumbOptions;
  readonly sources?: readonly ItemSource[];
  readonly derivation?: ItemDerivation;
  readonly licence?: string;
  readonly provenance?: string;
  /** Measured milliseconds per frame, null when not measured; the machine and the date go in a comment. */
  readonly frameMs?: number | null;
  /** Other measured times in milliseconds, named by what they time, null when not measured. */
  readonly otherCostsMs?: Readonly<Record<string, number | null>>;
}

/** A complete scene with its own page. */
export interface ExampleItemMeta extends ItemMetaBase {
  readonly kind: 'example';
  /** Words from the controlled vocabulary of the examples API (`lib/examples-api/vocabulary/`). */
  readonly tags?: readonly string[];
  /** What the page needs or offers (`compute-shader`, `controls`, `pointer-orbit`), same vocabulary. */
  readonly capabilities?: readonly string[];
  /** A documentation page that explains the example. */
  readonly guide?: string;
  /** The ordered public file list of a gallery example, or the files by role of a registry example. */
  readonly files: readonly string[] | ItemFileRoles;
}

/** A reusable technique that other items may use. */
export interface PrimitiveItemMeta extends ItemMetaBase {
  readonly kind: 'primitive';
  readonly category: ItemCategory;
  readonly files: ItemFileRoles;
  readonly dependencies: readonly string[];
  readonly sources: readonly ItemSource[];
  readonly derivation: ItemDerivation;
  readonly licence: string;
  readonly provenance: string;
  readonly frameMs: number | null;
}

export type ItemMeta = ExampleItemMeta | PrimitiveItemMeta;

/**
 * A gallery example's `meta.ts`: its folder gives the kind, and the published examples API reads its
 * tags, capabilities and ordered file list (`index.tsx` first; `scripts/ingest-examples.mjs`).
 */
export interface GalleryExampleMeta extends Omit<ExampleItemMeta, 'kind' | 'files' | 'tags' | 'capabilities'> {
  readonly kind?: 'example';
  readonly tags: readonly string[];
  readonly capabilities: readonly string[];
  readonly files: readonly string[];
}
