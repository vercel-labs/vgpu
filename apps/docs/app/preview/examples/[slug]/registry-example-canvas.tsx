'use client';

import { registryExamplePageLoaders } from '@/lib/registry-example-pages';
import type { RegistryExamplePageSlug } from '@/lib/registry-slugs';
import { PreviewCanvas } from '../../preview-canvas';

/** The host of a registry example's page; its own client entry, so the gallery's preview host is unchanged. */
export function RegistryExampleCanvas({ slug }: { slug: RegistryExamplePageSlug }) {
  return <PreviewCanvas slug={slug} loader={registryExamplePageLoaders[slug]} />;
}
