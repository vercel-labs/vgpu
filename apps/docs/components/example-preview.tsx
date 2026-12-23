"use client";

import { Tooltip, TooltipContent, TooltipTrigger } from "@vercel/geistdocs/components/tooltip";
import { Maximize } from "lucide-react";
import Image from "next/image";
import { useEffect, useState } from "react";
import { openedPicture } from "@/components/catalogue-link";

/**
 * The live scene of an item: its `/preview` page in an iframe, the errors that page reports with
 * `postMessage`, and the item's picture until the scene has drawn. The picture starts as the one on the
 * card the reader clicked, already on screen a moment ago, so opening a card never shows an empty box.
 * The preview lifts it by marking its own iframe `data-live` (`app/preview/preview-canvas.tsx`), which
 * works even when the scene is up before this page hydrates.
 */
interface ExamplePreviewProps {
  slug: string;
  title: string;
  /** The page the iframe shows. */
  src: string;
  /** The address of the item's page, to find the card that was clicked. */
  href: string;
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

export function ExamplePreview({ slug, title, src, href, picture }: ExamplePreviewProps) {
  const [error, setError] = useState<string | null>(null);
  const [cardPicture] = useState(() => openedPicture(href));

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

  return (
    <div className="group/preview relative aspect-video w-full overflow-hidden rounded-lg border border-gray-200 bg-black lg:max-h-[var(--preview-height)]">
      <iframe
        allow="fullscreen"
        className="peer h-full w-full border-0 bg-black"
        src={src}
        suppressHydrationWarning
        title={`${title} preview`}
      />
      {picture ? (
        <div
          aria-hidden="true"
          className="pointer-events-none absolute inset-0 transition-[opacity,visibility] duration-300 peer-data-live:invisible peer-data-live:opacity-0"
        >
          {cardPicture ? (
            <Image alt="" className="object-cover" decoding="sync" fill loading="eager" src={cardPicture} unoptimized />
          ) : null}
          <Image
            alt=""
            className="object-cover"
            fetchPriority="high"
            fill
            loading="eager"
            sizes="(min-width: 1360px) 632px, (min-width: 1024px) 48vw, 100vw"
            src={picture}
          />
        </div>
      ) : null}
      {error ? (
        <div className="absolute inset-0 overflow-auto bg-black/85 p-5 text-sm text-red-300 backdrop-blur-sm">
          <div className="mb-3 font-semibold text-red-200">Preview error</div>
          <pre className="whitespace-pre-wrap rounded-md border border-red-800/40 bg-red-950/40 p-3 font-mono text-xs leading-5">
            {error}
          </pre>
        </div>
      ) : null}
      <Tooltip>
        <TooltipTrigger asChild>
          <a
            aria-label="Open fullscreen"
            href={src}
            className="absolute bottom-3 left-3 grid size-9 place-items-center rounded-md bg-black/65 text-white hover:bg-black/85 focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-white motion-safe:transition-opacity [@media(hover:hover)]:opacity-0 group-hover/preview:opacity-100 focus-visible:opacity-100"
          >
            <Maximize aria-hidden="true" size={16} />
          </a>
        </TooltipTrigger>
        <TooltipContent side="right" sideOffset={6}>Open fullscreen</TooltipContent>
      </Tooltip>
    </div>
  );
}
