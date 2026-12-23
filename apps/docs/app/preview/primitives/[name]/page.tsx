import { notFound } from 'next/navigation';
import { isPrimitiveSlug, registryPrimitiveSlugs } from '@/lib/registry-slugs';
import { PrimitiveCanvas } from './primitive-canvas';

interface PrimitivePreviewPageProps {
  params: Promise<{ name: string }>;
}

export function generateStaticParams() {
  return registryPrimitiveSlugs.map((name) => ({ name }));
}

export default async function PrimitivePreviewPage({ params }: PrimitivePreviewPageProps) {
  const { name } = await params;
  if (!isPrimitiveSlug(name)) notFound();
  return <PrimitiveCanvas name={name} />;
}
