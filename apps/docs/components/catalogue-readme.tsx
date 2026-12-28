import { Markdown } from "fumadocs-core/content";
import { isValidElement, type ReactElement, type ReactNode } from "react";
import { CodePanel } from "@/components/code-panel";
import styles from "./catalogue-readme.module.css";
import { highlightCode } from "@/lib/shiki";

// An item's README, rendered on the server with the docs typography (`prose`). Fenced code is
// highlighted with the same shiki theme as the source viewer.
const LANGUAGES: Record<string, string> = {
  ts: "typescript",
  typescript: "typescript",
  tsx: "tsx",
  js: "javascript",
  json: "json",
  wgsl: "wgsl",
  sh: "bash",
  bash: "bash",
};

function textOf(node: ReactNode): string {
  if (typeof node === "string") return node;
  if (Array.isArray(node)) return node.map(textOf).join("");
  if (isValidElement<{ children?: ReactNode }>(node)) return textOf(node.props.children);
  return "";
}

async function HighlightedPre({ children }: { children?: ReactNode }) {
  const code = isValidElement(children)
    ? (children as ReactElement<{ className?: string; children?: ReactNode }>)
    : null;
  const fence = /language-(\S+)/u.exec(code?.props.className ?? "")?.[1] ?? "";
  const source = textOf(children);
  const html = await highlightCode(source, LANGUAGES[fence] ?? "text");
  return (
    <div className={styles.block}>
      <CodePanel code={source} language={fence}>
        <div className={styles.code} tabIndex={0} dangerouslySetInnerHTML={{ __html: html }} />
      </CodePanel>
    </div>
  );
}

/**
 * `files` turns the names of those files into links that open them in the Source tab. `table` names the
 * columns: `options` puts a name and its default on one line with the meaning below, since three columns
 * do not fit the reading column; `controls` keeps two columns.
 */
export function CatalogueReadme({
  markdown,
  files,
  table = "controls",
  lead = false,
}: {
  markdown: string;
  files?: readonly string[];
  table?: "options" | "controls";
  /** The sentences under the title, a size above the rest. */
  lead?: boolean;
}) {
  return (
    <div className={`prose max-w-none ${styles.readme} ${lead ? styles.lead : ""}`} data-table={table}>
      <Markdown
        components={{
          pre: HighlightedPre,
          code: ({ children, className }) => {
            const name = textOf(children);
            const code = <code className={className}>{children}</code>;
            return files?.includes(name) ? <a href={`#source/${name}`}>{code}</a> : code;
          },
        }}
      >
        {markdown}
      </Markdown>
    </div>
  );
}
