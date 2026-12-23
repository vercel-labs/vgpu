"use client";

import DynamicLink from "fumadocs-core/dynamic-link";
import { type ComponentProps, useState } from "react";

/**
 * A link that fetches its page when the reader reaches for it, on hover, focus or touch, instead of as
 * it scrolls into view. For the home page, whose hero needs the network first.
 */
export function IntentLink(props: Omit<ComponentProps<typeof DynamicLink>, "prefetch">) {
  const [intent, setIntent] = useState(false);
  const reach = () => setIntent(true);
  return (
    <DynamicLink
      {...props}
      prefetch={intent ? undefined : false}
      onFocus={reach}
      onMouseEnter={reach}
      onTouchStart={reach}
    />
  );
}
