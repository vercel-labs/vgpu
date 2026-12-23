"use client";

import Link from "next/link";
import { type ComponentProps, useState } from "react";

/**
 * A link that fetches its page when the reader reaches for it: on hover, focus or touch, not as it
 * scrolls into view. For the catalogue's cards, dozens to a screen, whose pages carry a README and
 * highlighted sources: fetching them all would cost megabytes, fetching none makes every click wait.
 */
export function IntentLink(props: Omit<ComponentProps<typeof Link>, "prefetch">) {
  const [intent, setIntent] = useState(false);
  const reach = () => setIntent(true);
  return (
    <Link
      {...props}
      prefetch={intent ? null : false}
      onFocus={reach}
      onMouseEnter={reach}
      onTouchStart={reach}
    />
  );
}
