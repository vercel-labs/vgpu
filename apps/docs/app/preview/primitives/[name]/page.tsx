import { notFound } from 'next/navigation';
import { isPrimitivePageName, primitivePageNames } from '@/lib/primitive-pages';
import { PrimitiveCanvas } from './primitive-canvas';

interface PrimitivePreviewPageProps {
  params: Promise<{ name: string }>;
}

export function generateStaticParams() {
  return primitivePageNames.map((name) => ({ name }));
}

export default async function PrimitivePreviewPage({ params }: PrimitivePreviewPageProps) {
  const { name } = await params;
  if (!isPrimitivePageName(name)) notFound();
  return <PrimitiveCanvas name={name} />;
}
