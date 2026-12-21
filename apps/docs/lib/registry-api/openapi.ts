const kind = { type: "string", enum: ["primitive", "example"] };
const text = { type: "string" };
const cursor = { type: "string", pattern: "^[\\w-]+$", maxLength: 4096 };
const result = {
  type: "object",
  required: ["id", "kind", "title", "category", "summary", "matchedOn", "canPull"],
  properties: {
    id: { type: "string", description: "Qualified kind:slug for registry show, cat or pull." },
    kind,
    title: text,
    category: text,
    summary: text,
    matchedOn: { type: "array", items: text },
    canPull: { type: "boolean" },
    blockedReason: text,
  },
};

function error(description: string) {
  return {
    description,
    content: {
      "application/json": {
        schema: {
          type: "object",
          required: ["error"],
          properties: {
            error: { type: "object", required: ["message"], properties: { message: text } },
          },
        },
      },
    },
  };
}

export const registrySearchOperation = {
  operationId: "searchRegistry",
  summary: "Find shader primitives and example scenes",
  description:
    "POST up to 4096 bytes of JSON. Omit query to browse. Only submit public descriptions: by default unmatched queries go to Vercel AI Gateway for up to three suggestions. Set semantic to false for keyword-only search. A cursor continues a keyword or browse page; do not change the query, filters or limit.",
  parameters: [],
  requestBody: {
    required: true,
    content: {
      "application/json": {
        example: { query: "whitecaps", kind: "primitive" },
        schema: {
          type: "object",
          additionalProperties: false,
          properties: {
            query: { type: "string", minLength: 1, maxLength: 200, pattern: "[a-zA-Z0-9]" },
            kind,
            category: { type: "string", minLength: 1, maxLength: 80 },
            uses: {
              type: "string",
              minLength: 1,
              maxLength: 140,
              description: "Direct dependency on this primitive ID.",
            },
            limit: { type: "integer", minimum: 1, maximum: 50, default: 12 },
            cursor,
            semantic: { type: "boolean", default: true },
          },
        },
      },
    },
  },
  responses: {
    "200": {
      description:
        "A page of results. An empty page with semanticUnavailable means fallback could not run.",
      content: {
        "application/json": {
          schema: {
            type: "object",
            required: ["schemaVersion", "vgpuVersion", "match", "total", "results"],
            properties: {
              schemaVersion: { type: "integer", const: 1 },
              vgpuVersion: text,
              match: { type: "string", enum: ["keyword", "semantic", "none"] },
              total: { type: "integer", minimum: 0 },
              nextCursor: cursor,
              semanticUnavailable: { type: "boolean" },
              results: { type: "array", items: result, maxItems: 50 },
            },
          },
        },
      },
    },
    "400": error("Invalid JSON, options or cursor."),
    "404": error("Unknown registry dependency."),
    "413": error("Body exceeds 4096 bytes."),
    "415": error("Expected application/json."),
    "429": {
      ...error("Too many searches."),
      headers: { "Retry-After": { description: "Seconds to wait.", schema: { type: "integer" } } },
    },
    "503": error("Registry unavailable."),
  },
};
