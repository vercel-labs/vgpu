'use client';

import { primitivePageLoaders, type PrimitivePageName } from '@/lib/primitive-pages';
import { PreviewCanvas } from '../../preview-canvas';

export function PrimitiveCanvas({ name }: { name: PrimitivePageName }) {
  return <PreviewCanvas slug={name} loader={primitivePageLoaders[name]} />;
}
