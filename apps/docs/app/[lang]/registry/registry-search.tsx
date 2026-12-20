"use client";

import { ArrowRight, Search, X } from "lucide-react";
import { useEffect, useRef, useState, type FormEvent } from "react";
import { CataloguePreviewCard } from "@/components/catalogue-preview-card";
import type { CatalogueKind } from "@/lib/catalogue";

type SearchResponse = {
  match: "keyword" | "semantic" | "none";
  semanticUnavailable?: boolean;
  results: { id: string; title: string; kind: CatalogueKind }[];
};

export function RegistrySearch({ cards }: { cards: Record<string, { href: string; image?: string }> }) {
  const [query, setQuery] = useState("");
  const [result, setResult] = useState<SearchResponse>();
  const [status, setStatus] = useState("");
  const [busy, setBusy] = useState(false);
  const controller = useRef<AbortController | null>(null);
  const input = useRef<HTMLInputElement>(null);
  useEffect(() => () => controller.current?.abort(), []);

  function change(value: string) {
    controller.current?.abort();
    setBusy(false);
    setQuery(value);
    setResult(undefined);
    setStatus("");
  }

  async function submit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!/[a-z0-9]/i.test(query)) {
      setStatus("Include a letter from A to Z or a number.");
      return;
    }
    const request = new AbortController();
    controller.current = request;
    setBusy(true);
    setStatus("Searching…");
    setResult(undefined);
    try {
      const response = await fetch("/api/registry/v1/search", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ query: query.trim() }),
        signal: request.signal,
      });
      if (!response.ok) throw new Error();
      const data: SearchResponse = await response.json();
      if (request.signal.aborted) return;
      setResult(data);
      if (data.match === "semantic") setStatus("Related matches");
      else if (data.match === "keyword") setStatus("Keyword matches");
      else
        setStatus(
          data.semanticUnavailable
            ? "No keyword matches. Related search is unavailable. Try a shorter term."
            : "No matches. Try a shorter term like water or fog.",
        );
    } catch {
      if (!request.signal.aborted) setStatus("Search failed. Try again or browse below.");
    } finally {
      if (!request.signal.aborted) setBusy(false);
    }
  }

  return (
    <section className="mt-7 mb-14 sm:mb-20" aria-label="Registry search">
      <form role="search" aria-label="Registry" onSubmit={submit} className="mx-auto max-w-xl">
        <div className="flex items-center gap-2 rounded-full border border-gray-400 bg-background-100 p-1.5 pl-4 focus-within:ring-2 focus-within:ring-gray-800">
          <Search size={18} className="shrink-0 text-gray-900" aria-hidden />
          <input
            ref={input}
            aria-label="Search registry"
            aria-describedby="registry-privacy"
            autoComplete="off"
            maxLength={200}
            value={query}
            onChange={(e) => change(e.target.value)}
            onKeyDown={(e) => {
              if (e.key === "Escape") change("");
            }}
            placeholder="Find a shader or effect"
            className="min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-gray-900"
          />
          {query && (
            <button
              type="button"
              aria-label="Clear search"
              className="rounded-full p-2 text-gray-900 hover:bg-gray-100"
              onClick={() => {
                change("");
                input.current?.focus();
              }}
            >
              <X size={16} />
            </button>
          )}
          <button
            type="submit"
            disabled={busy || !query.trim()}
            aria-label="Submit search"
            className="flex size-10 shrink-0 items-center justify-center rounded-full bg-gray-1000 text-background-100 disabled:opacity-50"
          >
            <ArrowRight size={19} />
          </button>
        </div>
        <p id="registry-privacy" className="mt-3 text-center text-xs text-gray-900">
          Unmatched searches use AI Gateway to find related items.
        </p>
      </form>
      <p role="status" className="mt-8 text-sm font-medium empty:hidden">
        {status}
      </p>
      {result?.results.length ? (
        <ul className="mt-4 grid grid-cols-2 gap-x-4 gap-y-6 sm:grid-cols-4 lg:grid-cols-6">
          {result.results.map(
            (item) =>
              cards[item.id] && (
                <li key={item.id} className="min-w-0">
                  <CataloguePreviewCard {...cards[item.id]} kind={item.kind} title={item.title} />
                </li>
              ),
          )}
        </ul>
      ) : null}
    </section>
  );
}
