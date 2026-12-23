'use client';

import { primitivePageLoaders } from '@/lib/primitive-pages';
import type { PrimitiveSlug } from '@/lib/registry-slugs';
import { PreviewCanvas } from '../../preview-canvas';

export function PrimitiveCanvas({ name }: { name: PrimitiveSlug }) {
  return <PreviewCanvas slug={name} loader={primitivePageLoaders[name]} />;
}
