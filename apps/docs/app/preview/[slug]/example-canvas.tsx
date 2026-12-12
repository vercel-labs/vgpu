'use client';

import { getExampleComponentLoader } from '@/lib/example-components';
import { type ExampleSlug } from '@/lib/example-slugs';
import { isLiveSlug, registryExamplePageLoaders, type LiveSlug } from '@/lib/registry-example-pages';
import { PreviewCanvas } from '../preview-canvas';

interface ExampleCanvasProps {
  slug: ExampleSlug | LiveSlug;
}

export function ExampleCanvas({ slug }: ExampleCanvasProps) {
  return <PreviewCanvas slug={slug} loader={isLiveSlug(slug) ? registryExamplePageLoaders[slug] : getExampleComponentLoader(slug)} />;
}
