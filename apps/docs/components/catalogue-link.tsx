"use client";

import Link from "next/link";
import type { ComponentProps } from "react";

// The card last opened and its picture, at the size the reader already has. Module state on purpose:
// the card is gone by the time its page renders, and only the next page needs it.
let opened: { readonly href: string; readonly picture: string } | undefined;

/** The picture on the card that led to `href`, which the browser can draw without a request. */
export function openedPicture(href: string): string | undefined {
  return opened?.href === href ? opened.picture : undefined;
}

/** A link to an item's page. `next/link` has the page ready before the click; this keeps the picture too. */
export function CatalogueLink({ href, ...props }: Omit<ComponentProps<typeof Link>, "href" | "onClick"> & { href: string }) {
  return (
    <Link
      {...props}
      href={href}
      onClick={(event) => {
        const picture = event.currentTarget.querySelector("img")?.currentSrc;
        opened = picture ? { href, picture } : undefined;
      }}
    />
  );
}
