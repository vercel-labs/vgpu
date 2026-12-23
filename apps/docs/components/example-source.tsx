"use client";

import { useEffect, useRef, useState } from "react";
import { ExampleSourceViewerTabs, type HighlightedSourceFile } from "@/components/example-source-viewer-tabs";

/**
 * The item's files, highlighted, behind a closed disclosure. They come from `/api/source` when the
 * reader reaches for it: they were up to nine tenths of the page, and every card that links here loads
 * the page ahead of the click.
 */
export function ExampleSource({ url, markdownUrl }: { url: string; markdownUrl: string }) {
  const details = useRef<HTMLDetailsElement>(null);
  const request = useRef<Promise<void>>(undefined);
  const [files, setFiles] = useState<readonly HighlightedSourceFile[]>();
  const [failed, setFailed] = useState(false);

  function load() {
    request.current ??= fetch(url)
      .then(async (response) => {
        if (!response.ok) throw new Error(`${url} answered ${response.status}`);
        setFiles(await response.json());
      })
      .catch(() => {
        request.current = undefined;
        setFailed(true);
      });
  }

  // Opened before hydration: that toggle had no listener yet.
  useEffect(() => {
    if (details.current?.open) load();
  }, []);

  return (
    <details
      ref={details}
      className="mt-4"
      onToggle={(event) => {
        if (event.currentTarget.open) load();
      }}
    >
      <summary className="cursor-pointer py-3 text-label-14 text-gray-900" onFocus={load} onPointerEnter={load}>
        Source
      </summary>
      <div className="pb-4">
        {files ? (
          <ExampleSourceViewerTabs files={files} />
        ) : (
          <p role="status" className="rounded-lg border border-gray-200 bg-gray-100 p-4 text-copy-14 text-gray-900">
            {failed ? (
              <>
                The source didn’t load.{" "}
                <button
                  className="cursor-pointer text-gray-1000 underline underline-offset-4"
                  onClick={() => {
                    setFailed(false);
                    load();
                  }}
                  type="button"
                >
                  Try again
                </button>
              </>
            ) : (
              "Loading source…"
            )}
          </p>
        )}
        <noscript>
          <a href={markdownUrl}>Read it as Markdown</a>
        </noscript>
      </div>
    </details>
  );
}
