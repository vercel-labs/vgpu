import { notFound } from 'next/navigation';
import { examplesMetadata } from '@/lib/examples-metadata';
import { isExampleSlug } from '@/lib/example-slugs';
import { ExampleCanvas } from './example-canvas';

interface PreviewPageProps {
  params: Promise<{ slug: string }>;
}

// The registry examples have their own route, `/preview/examples/<slug>`.
export function generateStaticParams() {
  return examplesMetadata.map((meta) => ({ slug: meta.slug }));
}

export default async function PreviewPage({ params }: PreviewPageProps) {
  const { slug } = await params;
  if (isExampleSlug(slug)) return <ExampleCanvas slug={slug} />;
  notFound();
}
