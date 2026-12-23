"use client";

import type { ReactNode } from "react";
import type { ApiEntry, ApiMember, ApiReference } from "@/lib/registry-site";

/**
 * The API tab of an item: what to call, what comes back and what goes in, as the code declares it. The
 * data comes from `scripts/registry-reference.mjs`; the Markdown page prints the same. A client component
 * for its size: the page carries the data once, not every element made from it.
 */
const ROLES = { returns: "What you get back", accepts: "What you pass in" } as const;

/** A comment's `code` spans and paragraphs. */
function Description({ text }: { text: string }) {
  return text.split("\n\n").map((paragraph) => (
    <p className="text-copy-14 text-gray-900" key={paragraph}>
      {paragraph.split(/(`[^`]+`)/u).map((part, index) =>
        index % 2 === 1 ? (
          <code className="font-mono text-[0.8125rem] text-gray-1000" key={index}>
            {part.slice(1, -1)}
          </code>
        ) : (
          part
        ),
      )}
    </p>
  ));
}

function Signature({ children }: { children: ReactNode }) {
  return (
    <pre className="overflow-x-auto rounded-lg bg-gray-100 px-5 py-4 font-mono text-[0.8125rem] leading-[1.6875] text-gray-1000 [scrollbar-width:thin]">
      {children}
    </pre>
  );
}

function Rows({ rows }: { rows: readonly ApiMember[] }) {
  return (
    <ul className="divide-y divide-gray-200">
      {rows.map(({ signature, description }) => (
        <li className="flex flex-col gap-1 py-3.5" key={signature}>
          <code className="whitespace-pre-wrap font-mono text-[0.8125rem] leading-[1.6875] text-gray-1000 [overflow-wrap:anywhere]">
            {signature}
          </code>
          {description ? <Description text={description} /> : null}
        </li>
      ))}
    </ul>
  );
}

/** A type as its fields. Comments make a list worth reading; without them one block is easier to scan. */
function Members({ members }: { members: readonly ApiMember[] }) {
  if (members.some(({ description }) => description)) return <Rows rows={members} />;
  return <Signature>{members.map(({ signature }) => signature).join("\n")}</Signature>;
}

function Heading({ children, note, id }: { children: ReactNode; note?: string; id?: string }) {
  return (
    <div className="flex items-baseline justify-between gap-4">
      <h3 className="min-w-0 scroll-mt-32 font-mono text-[1rem] font-semibold text-gray-1000 [overflow-wrap:anywhere]" id={id}>
        {children}
      </h3>
      {note ? <span className="shrink-0 text-copy-13 text-gray-900">{note}</span> : null}
    </div>
  );
}

function Entry({ entry, id, note }: { entry: ApiEntry; id: string; note?: string }) {
  const { name, kind, signature, description, members, role } = entry;
  return (
    <section className="flex flex-col gap-3">
      <Heading id={id} note={role ? ROLES[role] : note}>
        {kind === "function" ? `${name}()` : name}
      </Heading>
      {description ? <Description text={description} /> : null}
      {kind === "function" || !members ? <Signature>{signature}</Signature> : null}
      {members ? <Members members={members} /> : null}
    </section>
  );
}

/** One language of the API. Exports that are a single line each share one list. */
function Language({ title, note, entries, prefix }: { title: string; note: string; entries: readonly ApiEntry[]; prefix: string }) {
  if (entries.length === 0) return null;
  // The functions the README calls, with the types around them, get room; the rest is a list to look up.
  const lastRole = entries.findLastIndex(({ role }) => role);
  const lead = entries.slice(0, Math.max(lastRole + 1, entries[0]!.members ? 1 : 0));
  const rest = entries.slice(lead.length);
  const lines = rest.filter(({ members }) => !members);
  const functions = rest.filter(({ kind, members }) => kind === "function" && members);
  const types = rest.filter(({ kind, members }) => kind !== "function" && members);
  return (
    <section className="flex flex-col gap-8">
      <div className="flex items-baseline justify-between gap-4">
        <h2 className="text-heading-20 tracking-tight text-gray-1000">{title}</h2>
        <span className="text-copy-13 text-gray-900">{note}</span>
      </div>
      {[...lead, ...functions].map((entry) => (
        <Entry entry={entry} id={`${prefix}-${entry.name}`} key={entry.name} />
      ))}
      {lines.length > 0 ? (
        <div className={lead.length + functions.length > 0 ? "border-t border-gray-200" : "-mt-5"}>
          <Rows rows={lines} />
        </div>
      ) : null}
      {types.map((entry) => (
        <Entry entry={entry} id={`${prefix}-${entry.name}`} key={entry.name} />
      ))}
    </section>
  );
}

export function ItemApi({ api }: { api: ApiReference }) {
  const code = <Language entries={api.typescript} key="ts" note="TypeScript" prefix="ts" title="In your code" />;
  const shader = <Language entries={api.wgsl} key="wgsl" note="WGSL" prefix="wgsl" title="In your shader" />;
  return api.shaderFirst ? [shader, code] : [code, shader];
}
