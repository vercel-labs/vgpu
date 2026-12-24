import type { PrimitiveSlug } from './registry-slugs';

/** Examples and primitives share the registry. Only examples can opt into the ordered download API. */
export type ItemKind = 'example' | 'primitive';

/**
 * The family of an item, whatever its kind. A closed list: add a value here when an item needs it. The
 * last seven are the families of `registry/ROADMAP.md`, added before its first wave so lanes do not
 * edit this line.
 */
export const itemCategories = [
  'water',
  'sky',
  'post',
  'noise',
  'geometry',
  'input',
  'utility',
  'raytracing',
  'lighting',
  'shading',
  'terrain',
  'simulation',
  'text',
] as const;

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
  /** Shared shader. Scenes composed entirely of primitives can use their passes instead. */
  readonly wgsl?: string;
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

/** Third-party material distributed with an item or its demo. */
export interface ItemAttribution {
  readonly what: string;
  readonly licence: string;
  readonly url: string;
  /** Licence file or credit identifying the headers that carry the full notice. */
  readonly notice: string;
  /** Every file that must carry this notice, relative to the item directory. */
  readonly noticeFiles: readonly string[];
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
  readonly attribution?: readonly ItemAttribution[];
  /** Names that must not be used as aliases (marks, product names). */
  readonly avoidNames?: readonly string[];
}

/** A complete scene with its own page. */
export interface ExampleItemMeta extends ItemMetaBase {
  readonly kind: 'example';
  /** Zero-based position in the stable v1 download API. Absent for scenes without a download. */
  readonly apiOrder?: number;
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
  readonly files: ItemFileRoles & { readonly wgsl: string };
  readonly dependencies: readonly string[];
  readonly sources: readonly ItemSource[];
  readonly derivation: ItemDerivation;
  readonly licence: string;
  readonly provenance: string;
  readonly frameMs: number | null;
}

export type ItemMeta = ExampleItemMeta | PrimitiveItemMeta;

/** The download API needs an ordered public file list (`index.tsx` first) and vocabulary. */
export interface DownloadableExampleMeta extends ExampleItemMeta {
  readonly apiOrder: number;
  readonly tags: readonly string[];
  readonly capabilities: readonly string[];
  readonly files: readonly string[];
}
