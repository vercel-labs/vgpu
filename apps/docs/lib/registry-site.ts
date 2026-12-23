import 'server-only';

import { readFile } from 'node:fs/promises';
import path from 'node:path';
import type { CatalogueKind } from './catalogue';

/** A member of a type: `encode(frame: Frame, dt: number): void`, with the comment above it. */
export interface ApiMember {
  readonly signature: string;
  readonly description?: string;
}

/** One export of an item, as `scripts/registry-reference.mjs` reads it from the code. */
export interface ApiEntry {
  readonly name: string;
  readonly kind: 'function' | 'type' | 'value';
  readonly signature: string;
  readonly description?: string;
  /** The file to import it from, relative to the item's folder. */
  readonly module: string;
  /** The fields of a type, or of the object a function returns when that object has no name. */
  readonly members?: readonly ApiMember[];
  /** For a type that follows the function using it: whether that function returns or accepts it. */
  readonly role?: 'returns' | 'accepts';
}

export interface ApiReference {
  /** The README shows the shader side first, so the page does too. */
  readonly shaderFirst: boolean;
  readonly typescript: readonly ApiEntry[];
  readonly wgsl: readonly ApiEntry[];
}

/** What the site knows about an item beyond the public registry API. */
export interface RegistrySiteData {
  readonly api: ApiReference;
  /** The files behind an example's live page, relative to `apps/docs`, and the packages they import. */
  readonly page?: { readonly files: readonly string[]; readonly packages: readonly string[] };
}

/** Undefined for a downloadable example, which is a page and exports nothing. */
export async function readSiteData(kind: CatalogueKind, slug: string): Promise<RegistrySiteData | undefined> {
  try {
    const file = path.join(process.cwd(), 'generated', 'registry-site', kind, `${slug}.json`);
    return JSON.parse(await readFile(/* turbopackIgnore: true */ file, 'utf8'));
  } catch (error) {
    if ((error as NodeJS.ErrnoException).code === 'ENOENT') return undefined;
    throw error;
  }
}

/** The API of an item, or undefined when it exports nothing. */
export async function readApiReference(kind: CatalogueKind, slug: string): Promise<ApiReference | undefined> {
  const api = (await readSiteData(kind, slug))?.api;
  return api && api.typescript.length + api.wgsl.length > 0 ? api : undefined;
}
