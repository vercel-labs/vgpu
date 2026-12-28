import { expect, test, vi } from "vitest";
import { GET } from "./route";

vi.mock("@/lib/geistdocs/config", () => ({
  config: {
    defaultLanguage: "en",
    translations: {
      en: { displayName: "English" },
      cn: { displayName: "Chinese" },
    },
  },
}));
vi.mock("@/lib/geistdocs/source", () => ({
  geistdocsSource: {
    getPages: () => [
      { url: "/docs/sort", data: { title: "Bitonic sort guide" } },
    ],
    getPageTree: () => ({ children: [] }),
  },
}));

async function search(query: string, locale = "en") {
  const params = new URLSearchParams({ query, locale });
  const response = await GET(
    new Request(`https://vgpu.sh/api/search?${params}`)
  );
  return response.json();
}

test("command search returns docs and primitives together", async () => {
  expect(await search("bitonic")).toEqual(
    expect.arrayContaining([
      expect.objectContaining({ url: "/docs/sort" }),
      expect.objectContaining({
        url: "/primitives/bitonic-sort",
        breadcrumbs: ["Registry", "Primitives"],
      }),
    ])
  );
});

test("command search links examples to their localized live page", async () => {
  expect(await search("After rain", "cn")).toContainEqual(
    expect.objectContaining({ url: "/cn/examples/after-rain" })
  );
});

test("command search accepts a registry slug copied from an install command", async () => {
  expect(await search("gerstner-waves")).toContainEqual(
    expect.objectContaining({ type: "page", url: "/primitives/gerstner-waves" })
  );
});
