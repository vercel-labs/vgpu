import { Box, MonitorPlay, type LucideIcon } from "lucide-react";
import type { CatalogueKind } from "@/lib/catalogue";
import { cn } from "@/lib/utils";

/**
 * The icon for a catalogue item's kind, used wherever the kind is shown: an example is a finished
 * scene you watch (a screen with play), a primitive is a building block you compose (a cube). One
 * entry per kind, so a third kind (`material`) is one more line here once it exists.
 */
const KIND_ICONS: Record<CatalogueKind, { readonly icon: LucideIcon; readonly label: string }> = {
  example: { icon: MonitorPlay, label: "Example" },
  primitive: { icon: Box, label: "Primitive" },
};

export function catalogueKindLabel(kind: CatalogueKind): string {
  return KIND_ICONS[kind].label;
}

/**
 * Quiet by default: the muted colour of secondary text, outline only. With `decorative` the icon is
 * hidden from assistive technology, for places where the word is already next to it (the filters).
 */
export function CatalogueKindIcon({
  kind,
  size = 14,
  decorative = false,
  className,
}: {
  kind: CatalogueKind;
  size?: number;
  decorative?: boolean;
  className?: string;
}) {
  const { icon: Icon, label } = KIND_ICONS[kind];
  const classes = cn("inline-flex shrink-0 text-gray-900", className);
  if (decorative) {
    return (
      <span aria-hidden="true" className={classes}>
        <Icon size={size} />
      </span>
    );
  }
  return (
    <span aria-label={label} className={classes} role="img" title={label}>
      <Icon aria-hidden="true" size={size} />
    </span>
  );
}
