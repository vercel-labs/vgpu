"use client";

import { SiTypescript, SiWebgpu } from "@icons-pack/react-simple-icons";
import { FileText, Terminal } from "lucide-react";
import type { ComponentType, ReactNode } from "react";
import { CopyButton } from "@/components/copy-button";

type Icon = ComponentType<{ "aria-hidden": true; className: string; title: "" }>;

/** What a README's fence says, as a reader knows it. A shell fence is where to type, so it is a terminal. */
const LANGUAGES: Record<string, { label: string; icon: Icon }> = {
  sh: { label: "Terminal", icon: Terminal },
  bash: { label: "Terminal", icon: Terminal },
  ts: { label: "TypeScript", icon: SiTypescript },
  typescript: { label: "TypeScript", icon: SiTypescript },
  tsx: { label: "TSX", icon: SiTypescript },
  js: { label: "JavaScript", icon: FileText },
  json: { label: "JSON", icon: FileText },
  wgsl: { label: "WGSL", icon: SiWebgpu },
};

/**
 * A block of code under its language and a button that copies `code`, in the box of the Source tab. A
 * client component for its size: every card loads the item's page ahead, and the icons would be in each.
 */
export function CodePanel({ language, code, children }: { language: string; code: string; children: ReactNode }) {
  const { label, icon: Icon } = LANGUAGES[language] ?? { label: "Text", icon: FileText };
  return (
    <div className="not-prose overflow-hidden rounded-lg border border-gray-200 bg-gray-100">
      <div className="flex h-10 items-center justify-between border-b border-gray-200 pr-2 pl-5 text-gray-900">
        <span className="flex items-center gap-2 text-copy-13">
          <Icon aria-hidden className="size-3.5 shrink-0" title="" />
          {label}
        </span>
        <CopyButton code={code} />
      </div>
      {children}
    </div>
  );
}
