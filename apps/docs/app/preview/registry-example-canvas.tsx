'use client';

import { registryExamplePageLoaders, type LiveSlug } from '@/lib/registry-example-pages';
import { PreviewCanvas } from './preview-canvas';

// A separate client boundary keeps the tracer out of the shared gallery loader chunk.
export function RegistryExampleCanvas({ slug }: { slug: LiveSlug }) {
  return <PreviewCanvas slug={slug} loader={registryExamplePageLoaders[slug]} />;
}
