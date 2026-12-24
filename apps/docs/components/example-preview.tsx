"use client";

import { Tooltip, TooltipContent, TooltipTrigger } from "@vercel/geistdocs/components/tooltip";
import { Maximize, Pause, Play, RotateCcw } from "lucide-react";
import Image from "next/image";
import { useEffect, useRef, useState, type ComponentProps } from "react";
import { openedPicture } from "@/components/catalogue-link";
import { linkPreview, tellPaused } from "@/lib/preview-frame";

/**
 * The live scene of an item: its `/preview` page in an iframe, the errors that page reports with
 * `postMessage`, and a spinner until the scene has drawn. Behind the spinner are the colours of the
 * item's picture, far out of focus: the card's small picture is on screen already, and at this size it
 * can only be a tint. The preview ends the wait by marking its own iframe `data-live`
 * (`app/preview/preview-canvas.tsx`), which works even when the scene is up before this page hydrates.
 *
 * The bar below works for every scene without the scene's help: a paused iframe is marked `data-paused`
 * and its preview stops the frames and the clock (`lib/preview-playback.ts`); a restart is a new iframe.
 * A preview that is isolated hears and says all of this in messages (`lib/preview-frame.ts`).
 */
interface ExamplePreviewProps {
  slug: string;
  title: string;
  /** The page the iframe shows. */
  src: string;
  /** The address of the item's page, to find the card that was clicked. */
  href: string;
  /** Undefined for a scene that waits for the reader: it has nothing to load. */
  picture?: string;
}

interface PreviewErrorMessage {
  type: "vgpu-example-error";
  slug: string;
  message: string;
}

function isPreviewErrorMessage(value: unknown): value is PreviewErrorMessage {
  return (
    typeof value === "object" &&
    value !== null &&
    (value as PreviewErrorMessage).type === "vgpu-example-error" &&
    typeof (value as PreviewErrorMessage).slug === "string" &&
    typeof (value as PreviewErrorMessage).message === "string"
  );
}

const CONTROL =
  "grid size-8 cursor-pointer place-items-center rounded-md text-gray-1000 hover:bg-gray-alpha-200 focus-visible:outline-2";

function Control({ label, children, ...props }: ComponentProps<"button"> & { label: string }) {
  return (
    <Tooltip>
      <TooltipTrigger asChild>
        <button {...props} aria-label={label} className={CONTROL} type="button">
          {children}
        </button>
      </TooltipTrigger>
      <TooltipContent sideOffset={6}>{label}</TooltipContent>
    </Tooltip>
  );
}

export function ExamplePreview({ slug, title, src, href, picture }: ExamplePreviewProps) {
  const [error, setError] = useState<string | null>(null);
  const [cardPicture] = useState(() => openedPicture(href));
  const [paused, setPaused] = useState(false);
  const [run, setRun] = useState(0);
  const frame = useRef<HTMLIFrameElement>(null);

  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin) return;
      if (!isPreviewErrorMessage(event.data)) return;
      if (event.data.slug !== slug) return;
      setError(event.data.message);
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [slug]);

  useEffect(() => linkPreview(() => frame.current), []);
  useEffect(() => tellPaused(frame.current, paused), [paused]);

  function restart() {
    setPaused(false);
    setError(null);
    setRun((current) => current + 1);
  }

  return (
    <div className="dark flex flex-col overflow-hidden rounded-xl border border-gray-400 bg-black text-gray-1000 lg:min-h-0 lg:flex-1">
      <div className="relative aspect-video w-full lg:aspect-auto lg:min-h-0 lg:flex-1">
        <iframe
          allow="fullscreen"
          className="peer absolute inset-0 h-full w-full border-0 bg-black"
          data-paused={paused ? "" : undefined}
          key={run}
          ref={frame}
          src={src}
          suppressHydrationWarning
          title={`${title} preview`}
        />
        {picture ? (
          <>
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 overflow-hidden bg-black motion-safe:transition-[opacity,visibility] motion-safe:duration-500 peer-data-live:invisible peer-data-live:opacity-0 peer-data-uncovered:invisible peer-data-uncovered:opacity-0"
            >
              <Image
                alt=""
                className="scale-125 object-cover opacity-50 blur-3xl"
                decoding="sync"
                fill
                loading="eager"
                sizes="128px"
                src={cardPicture ?? picture}
                unoptimized={cardPicture !== undefined}
              />
            </div>
            <div className="pointer-events-none absolute inset-0 grid place-items-center peer-data-live:hidden">
              <span
                role="status"
                aria-label={`Loading ${title} preview`}
                className="size-6 rounded-full border-2 border-white/30 border-t-white motion-safe:animate-spin"
              />
            </div>
          </>
        ) : null}
        {error ? (
          <div className="absolute inset-0 overflow-auto bg-black/85 p-5 text-sm text-red-300 backdrop-blur-sm">
            <div className="mb-3 font-semibold text-red-200">Preview error</div>
            <pre className="whitespace-pre-wrap rounded-md border border-red-800/40 bg-red-950/40 p-3 font-mono text-xs leading-5">
              {error}
            </pre>
          </div>
        ) : null}
      </div>
      <div className="flex h-12 shrink-0 items-center justify-between px-2.5">
        <div className="flex items-center gap-1">
          <Control label={paused ? "Play" : "Pause"} onClick={() => setPaused(!paused)}>
            {paused ? <Play aria-hidden="true" fill="currentColor" size={16} /> : <Pause aria-hidden="true" fill="currentColor" size={16} />}
          </Control>
          <Control label="Restart" onClick={restart}>
            <RotateCcw aria-hidden="true" size={16} />
          </Control>
        </div>
        <Tooltip>
          <TooltipTrigger asChild>
            <a aria-label="Open fullscreen" className={CONTROL} href={src}>
              <Maximize aria-hidden="true" size={16} />
            </a>
          </TooltipTrigger>
          <TooltipContent sideOffset={6}>Open fullscreen</TooltipContent>
        </Tooltip>
      </div>
    </div>
  );
}
