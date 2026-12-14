'use client';

import { registryExamplePageLoaders, type RegistryExamplePageName } from '@/lib/registry-example-pages';
import { PreviewCanvas } from '../../preview-canvas';

/** The host of a registry example's page; its own client entry, so the gallery's preview host is unchanged. */
export function RegistryExampleCanvas({ slug }: { slug: RegistryExamplePageName }) {
  return <PreviewCanvas slug={slug} loader={registryExamplePageLoaders[slug]} />;
}
