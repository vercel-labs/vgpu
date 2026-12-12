import type { Metadata } from "next";
import { DocsLayout } from "@/components/geistdocs/docs-layout";
import { buildPrimitivesPageTree } from "@/lib/primitives-page-tree";

// The same chrome as `/examples` (`app/[lang]/examples/layout.tsx`): the docs layout with a synthetic
// page tree listing every primitive.
export const metadata: Metadata = {
  title: "Primitives",
  description: "Reusable WebGPU shader techniques of the vgpu registry, each running live.",
};

export default function PrimitivesLayout({ children }: { children: React.ReactNode }) {
  return (
    <div className="bg-background-200">
      <DocsLayout tree={buildPrimitivesPageTree()}>
        <div className="min-w-0 [grid-area:main]">{children}</div>
      </DocsLayout>
    </div>
  );
}
