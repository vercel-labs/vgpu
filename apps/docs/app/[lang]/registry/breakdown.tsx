"use client";

import { ArrowUpRight, ChevronLeft, ChevronRight } from "lucide-react";
import Image from "next/image";
import Link from "next/link";
import { useState } from "react";
import { CatalogueLink } from "@/components/catalogue-link";
import styles from "./breakdown.module.css";

type Scene = {
  total: number;
  title: string;
  image: string;
  href: string;
  parts: { title: string; image: string; href?: string; role: string }[];
};

function Heading({
  title,
  description,
}: {
  title: "Examples" | "Primitives";
  description: string;
}) {
  return (
    <header className="mb-5">
      <h2 className="text-heading-24 tracking-tight">
        <Link
          href={`/${title.toLowerCase()}`}
          className="inline-flex items-center gap-1 hover:underline"
        >
          {title}
          <ArrowUpRight size={20} />
        </Link>
      </h2>
      <p className="mt-1 text-copy-14 text-gray-900">{description}</p>
    </header>
  );
}

export function Breakdown({ scenes }: { scenes: Scene[] }) {
  const [index, setIndex] = useState(0);
  const scene = scenes[index];
  return (
    <section
      aria-label="How examples use primitives"
      className="grid gap-8 border-y border-gray-300 py-8 lg:grid-cols-[1.43fr_1fr] lg:gap-12 lg:py-10"
    >
      <div>
        <Heading title="Examples" description="Complete scenes built from primitives." />
        <CatalogueLink
          href={scene.href}
          className="relative block aspect-video overflow-hidden rounded-(--card-radius) bg-gray-100 focus-visible:outline-offset-4"
        >
          <Image
            key={scene.image}
            alt={`Open ${scene.title}`}
            src={scene.image}
            fill
            loading="eager"
            sizes="(min-width: 1024px) 620px, 100vw"
            className="object-cover"
          />
        </CatalogueLink>
        <div className="mt-3 flex items-center gap-2">
          <CatalogueLink
            href={scene.href}
            className="mr-auto inline-flex items-center gap-1 text-label-16 hover:underline"
          >
            {scene.title} <ArrowUpRight size={16} />
          </CatalogueLink>
          <span
            className="mr-2 font-mono text-xs text-gray-900"
            aria-live="polite"
            aria-atomic="true"
          >
            <span className="sr-only">{scene.title}, example </span>
            {index + 1} / {scenes.length}
          </span>
          {[-1, 1].map((step) => (
            <button
              key={step}
              type="button"
              aria-label={step < 0 ? "Previous example" : "Next example"}
              onClick={() => setIndex((i) => (i + step + scenes.length) % scenes.length)}
              className="grid size-9 cursor-pointer place-items-center rounded-full border border-gray-300 hover:bg-gray-100 focus-visible:outline-2"
            >
              {step < 0 ? <ChevronLeft size={17} /> : <ChevronRight size={17} />}
            </button>
          ))}
        </div>
      </div>
      <div>
        <Heading title="Primitives" description="Individual techniques you can reuse." />
        <ul key={scene.href} aria-label={`Primitives in ${scene.title}`} className="grid gap-4">
          {scene.parts.map((part, i) => {
            const content = (
              <>
                <Image
                  alt=""
                  src={part.image}
                  width={128}
                  height={72}
                  className="aspect-video w-[30%] shrink-0 rounded-(--card-radius) border border-gray-200 object-cover"
                />
                <div>
                  <span className="text-label-14 group-hover:underline">{part.title}</span>
                  <p className="mt-1 text-pretty text-copy-14 text-gray-900">{part.role}</p>
                </div>
              </>
            );
            return (
              <li
                key={part.title}
                className={styles.part}
                style={{ animationDelay: `${i * 45}ms` }}
              >
                {part.href ? (
                  <CatalogueLink
                    href={part.href}
                    className="group flex items-center gap-4 rounded-(--card-radius) focus-visible:outline-offset-4"
                  >
                    {content}
                  </CatalogueLink>
                ) : (
                  <div className="flex items-center gap-4">{content}</div>
                )}
              </li>
            );
          })}
        </ul>
        {scene.total > scene.parts.length && (
          <CatalogueLink
            href={scene.href}
            className="mt-3 inline-flex h-9 items-center gap-1 text-copy-14 text-gray-900 hover:underline"
          >
            View all {scene.total} primitives <ArrowUpRight size={15} />
          </CatalogueLink>
        )}
      </div>
    </section>
  );
}
