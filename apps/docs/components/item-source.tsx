"use client";

import { Popover, PopoverContent, PopoverTrigger } from "@vercel/geistdocs/components/popover";
import { ChevronDown } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { CopyButton } from "@/components/copy-button";
import { useTabWanted } from "@/components/item-tabs";
import { fileTree, type TreeFolder } from "@/lib/file-tree";
import { cn } from "@/lib/utils";

interface SourceFile {
  readonly name: string;
  readonly code: string;
  readonly html: string;
}

/** The file named by the address (`#source/passes/light.wgsl`), which is how text links to a file. */
function linkedFile(): string | undefined {
  const [tab, ...path] = decodeURIComponent(window.location.hash.slice(1)).split("/");
  return tab === "source" && path.length > 0 ? path.join("/") : undefined;
}

function Tree({ folder, active, open, depth = 0 }: { folder: TreeFolder; active: string; open(name: string): void; depth?: number }) {
  const indent = { paddingLeft: `${0.75 + depth * 1.25}rem` };
  return (
    <ul>
      {folder.folders.map((child) => (
        <li key={child.name}>
          <span className="flex h-7 items-center gap-2 font-mono text-[0.8125rem] text-gray-900" style={indent}>
            <ChevronDown aria-hidden="true" size={12} />
            {child.name}
          </span>
          <Tree active={active} depth={depth + 1} folder={child} open={open} />
        </li>
      ))}
      {folder.files.map(({ name, path }) => (
        <li key={path}>
          <button
            aria-current={path === active ? "true" : undefined}
            className={cn(
              "flex h-7 w-full cursor-pointer items-center rounded-md pr-3 text-left font-mono text-[0.8125rem] text-gray-1000 hover:bg-gray-200 focus-visible:outline-2",
              path === active && "bg-gray-200",
            )}
            onClick={() => open(path)}
            style={{ paddingLeft: `${2 + depth * 1.25}rem` }}
            type="button"
          >
            <span className="truncate">{name}</span>
          </button>
        </li>
      ))}
    </ul>
  );
}

/**
 * The files of an item in one box, whose header opens the tree of files. They come from `/api/source`
 * when the reader reaches for the tab: they were up to nine tenths of the page, and every card that
 * links here loads the page ahead of the click.
 */
export function ItemSource({ url, markdownUrl }: { url: string; markdownUrl: string }) {
  const wanted = useTabWanted();
  const request = useRef<Promise<void>>(undefined);
  const box = useRef<HTMLDivElement>(null);
  const [files, setFiles] = useState<readonly SourceFile[]>();
  const [failed, setFailed] = useState(false);
  const [active, setActive] = useState<string>();
  const [choosing, setChoosing] = useState(false);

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

  // biome-ignore lint/correctness/useExhaustiveDependencies: `load` runs once whatever its identity.
  useEffect(() => {
    if (wanted) load();
  }, [wanted]);

  useEffect(() => {
    function follow() {
      const name = linkedFile();
      if (!name) return;
      setActive(name);
      requestAnimationFrame(() => box.current?.scrollIntoView({ block: "nearest" }));
    }
    follow();
    window.addEventListener("hashchange", follow);
    return () => window.removeEventListener("hashchange", follow);
  }, []);

  if (!files) {
    return (
      <div className="rounded-lg border border-gray-200 bg-gray-100 p-4 text-copy-14 text-gray-900" ref={box} role="status">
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
        <noscript>
          <a href={markdownUrl}>Read it as Markdown</a>
        </noscript>
      </div>
    );
  }

  const file = files.find(({ name }) => name === active) ?? files[0];
  if (!file) return null;

  return (
    <div className="scroll-mt-32 overflow-hidden rounded-lg border border-gray-200 bg-gray-100" ref={box}>
      <div className="flex h-11 items-center justify-between border-b border-gray-200 pr-2 pl-2">
        <Popover onOpenChange={setChoosing} open={choosing}>
          <PopoverTrigger asChild>
            <button
              aria-label={`${file.name}, choose a file`}
              className="flex h-7 min-w-0 cursor-pointer items-center gap-2 rounded-md px-2.5 font-mono text-[0.8125rem] text-gray-1000 hover:bg-gray-200 focus-visible:outline-2 data-[state=open]:bg-gray-200"
              type="button"
            >
              <span className="truncate">{file.name}</span>
              <ChevronDown aria-hidden="true" className="shrink-0 text-gray-900" size={14} />
            </button>
          </PopoverTrigger>
          <PopoverContent
            align="start"
            className="max-h-[min(30rem,var(--radix-popover-content-available-height))] w-72 overflow-y-auto rounded-xl bg-background-100 p-1.5 shadow-(--ds-shadow-menu)"
            sideOffset={6}
          >
            <Tree
              active={file.name}
              folder={fileTree(files.map(({ name }) => name))}
              open={(name) => {
                setActive(name);
                setChoosing(false);
                window.history.replaceState(null, "", `#source/${name}`);
              }}
            />
          </PopoverContent>
        </Popover>
        <CopyButton code={file.code} />
      </div>
      <div className="max-h-[70svh] overflow-auto px-1 py-4 [scrollbar-width:thin]" key={file.name} tabIndex={0}>
        <div
          className="text-[0.8125rem] leading-[1.6875] [&_code]:!bg-transparent [&_pre]:!m-0 [&_pre]:!bg-transparent [&_pre]:!p-0"
          dangerouslySetInnerHTML={{ __html: file.html }}
        />
      </div>
    </div>
  );
}
