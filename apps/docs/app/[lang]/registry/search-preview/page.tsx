import { GeistSerifRegular } from 'geist/font/serif/regular';
import { notFound } from 'next/navigation';
import { enabled } from '@/app/api/search-preview/compare';
import { Comparison } from './comparison';

export const dynamic = 'force-dynamic';
export const metadata = { title: 'Registry search preview', robots: { index: false, follow: false } };

export default function SearchPreview() {
  if (!enabled(process.env)) notFound();
  return (
    <main className="mx-auto w-full max-w-5xl px-5 py-12 md:py-20">
      <a href="/registry" className="font-mono text-xs uppercase tracking-wider hover:underline">
        ← Registry
      </a>
      <h1 className={`${GeistSerifRegular.className} mt-6 text-5xl tracking-tight md:text-7xl`}>
        Search comparison
      </h1>
      <p className="mt-4 max-w-xl text-pretty leading-relaxed">
        Can a description find the right shader? Compare the CLI’s keyword results with embeddings. A hit
        puts an expected item in the first three results.
      </p>
      <Comparison />
    </main>
  );
}
