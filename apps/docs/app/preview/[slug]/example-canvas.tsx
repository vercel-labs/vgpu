'use client';

import { getExampleComponentLoader } from '@/lib/example-components';
import { type ExampleSlug } from '@/lib/example-slugs';
import { PreviewCanvas } from '../preview-canvas';

interface ExampleCanvasProps {
  slug: ExampleSlug;
}

export function ExampleCanvas({ slug }: ExampleCanvasProps) {
  return <PreviewCanvas slug={slug} loader={getExampleComponentLoader(slug)} />;
}
