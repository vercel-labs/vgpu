import { notFound } from 'next/navigation';
import { examplesMetadata } from '@/lib/examples-metadata';
import { isExampleSlug } from '@/lib/example-slugs';
import { isRegistryExamplePageName, registryExamplePageNames } from '@/lib/registry-example-pages';
import { ExampleCanvas } from './example-canvas';
import { RegistryExampleCanvas } from './registry-example-canvas';

interface PreviewPageProps {
  params: Promise<{ slug: string }>;
}

export function generateStaticParams() {
  return [
    ...examplesMetadata.map((meta) => ({ slug: meta.slug })),
    ...registryExamplePageNames.map((slug) => ({ slug })),
  ];
}

export default async function PreviewPage({ params }: PreviewPageProps) {
  const { slug } = await params;
  if (isExampleSlug(slug)) return <ExampleCanvas slug={slug} />;
  if (isRegistryExamplePageName(slug)) return <RegistryExampleCanvas slug={slug} />;
  notFound();
}
