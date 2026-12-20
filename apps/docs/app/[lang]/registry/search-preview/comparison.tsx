'use client';

import { useEffect, useState } from 'react';
import type { Baseline, Result } from '@/app/api/search-preview/compare';

function Matches({ ids, expected }: { ids?: string[]; expected: string[] }) {
  if (!ids) return <span className="opacity-70">Not run</span>;
  if (!ids.length) return <span className="opacity-70">No matches</span>;
  return (
    <ol className="space-y-1">
      {ids.map((id) => {
        const [kind, slug] = id.split(':');
        return (
          <li key={id}>
            <a href={`/${kind}s/${slug}`} className="hover:underline">
              {slug}
            </a>
            {expected.includes(id) && (
              <strong className="ml-2 text-emerald-700 dark:text-emerald-400">Hit</strong>
            )}
          </li>
        );
      })}
    </ol>
  );
}

export function Comparison() {
  const [baseline, setBaseline] = useState<Baseline>();
  const [result, setResult] = useState<Result>();
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [group, setGroup] = useState('Descriptions');
  useEffect(() => {
    const controller = new AbortController();
    fetch('/api/search-preview', { signal: controller.signal })
      .then(async (response) => {
        if (!response.ok) throw new Error();
        setBaseline(await response.json());
      })
      .catch(() => {
        if (!controller.signal.aborted)
          setError('Could not load the registry. Reload this page to retry.');
      });
    return () => controller.abort();
  }, []);

  async function run() {
    setBusy(true);
    setError('');
    try {
      const response = await fetch('/api/search-preview', {
        method: 'POST',
        headers: { 'x-search-preview': 'run' },
      });
      if (!response.ok) throw new Error();
      setResult(await response.json());
    } catch {
      setError(
        'Gateway comparison unavailable. Check preview access and Gateway configuration, then retry in a minute.',
      );
    } finally {
      setBusy(false);
    }
  }

  if (!baseline)
    return (
      <p className="mt-8" role="status">
        {error || 'Loading keyword results…'}
      </p>
    );
  const rows = baseline.rows
    .map((row, i) => ({ ...row, semantic: result?.matches[i] }))
    .filter((row) => row.group === group);
  const hits = (key: 'keywords' | 'semantic') =>
    rows.filter((row) => row[key]?.some((id) => row.expected.includes(id))).length;
  return (
    <section className="mt-8 text-sm" aria-label="Search results">
      <div className="flex flex-wrap items-center justify-between gap-5 border-y py-5">
        <div className="max-w-lg">
          <p className="font-mono text-xs">openai/text-embedding-3-small</p>
          <p className="mt-2 opacity-75">
            Running this comparison sends {baseline.count} public entries and {baseline.rows.length} fixed
            queries to AI Gateway. Usage may be billed. Results may be cached.
          </p>
        </div>
        {!result && (
          <button
            type="button"
            disabled={busy}
            onClick={run}
            className="rounded-full bg-black px-5 py-3 text-white disabled:opacity-60 dark:bg-white dark:text-black"
          >
            {busy ? 'Comparing…' : 'Run comparison'}
          </button>
        )}
        <p role="status" className="empty:hidden">
          {error ||
            (result && `Batch: ${result.tokens.toLocaleString('en-US')} tokens · ${result.ms} ms`)}
        </p>
      </div>
      <div className="my-7 flex flex-wrap gap-2">
        {['Descriptions', 'Terms'].map((name) => (
          <button
            type="button"
            key={name}
            aria-pressed={group === name}
            onClick={() => setGroup(name)}
            className="rounded-full border px-4 py-2 aria-pressed:border-current aria-pressed:font-semibold"
          >
            {name}
          </button>
        ))}
      </div>
      <div className="hidden grid-cols-3 gap-6 pb-3 font-medium md:grid">
        <span>Query</span>
        <span>
          Keywords · {hits('keywords')}/{rows.length}
        </span>
        <span>Embeddings · {result ? `${hits('semantic')}/${rows.length}` : 'Not run'}</span>
      </div>
      <p className="mb-4 md:hidden">
        Keywords {hits('keywords')}/{rows.length}
        {result && ` · Embeddings ${hits('semantic')}/${rows.length}`}
      </p>
      {rows.map((row) => (
        <article
          key={row.query}
          className="grid gap-4 border-t py-5 [overflow-wrap:anywhere] md:grid-cols-3 md:gap-6"
        >
          <div>
            <h2 className="text-base font-medium">{row.query}</h2>
            <p className="mt-1 text-xs opacity-75">
              Expected: {row.expected.map((id) => id.split(':')[1]).join(' or ')}
            </p>
          </div>
          <div>
            <h3 className="mb-1 text-xs font-semibold md:sr-only">Keywords</h3>
            <Matches ids={row.keywords} expected={row.expected} />
          </div>
          <div>
            <h3 className="mb-1 text-xs font-semibold md:sr-only">Embeddings</h3>
            <Matches ids={row.semantic} expected={row.expected} />
          </div>
        </article>
      ))}
    </section>
  );
}
