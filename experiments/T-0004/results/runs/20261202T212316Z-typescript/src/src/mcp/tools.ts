import type { ArtifactService } from "../core/service.js";

interface Tool {
  name: string;
  description: string;
  inputSchema: { type: "object"; properties: Record<string, object>; required: string[] };
  call(service: ArtifactService, args: Record<string, unknown>): Promise<object>;
}

const id = { type: "string", description: "Artifact ID" };
const title = { type: "string", description: "1 to 200 characters after trimming whitespace" };
const html = { type: "string", minLength: 1, description: "HTML document, at most 1048576 bytes of UTF-8" };
const positive = { type: "integer", minimum: 1 };

export const TOOLS: Tool[] = [
  {
    name: "publish_artifact",
    description: "Publish a new HTML artifact as version 1.",
    inputSchema: { type: "object", properties: { title, html }, required: ["title", "html"] },
    call: (service, args) => service.publishArtifact({ title: args.title, html: args.html }),
  },
  {
    name: "get_artifact",
    description: "Get the latest version of an artifact, or a specific version.",
    inputSchema: { type: "object", properties: { id, version: positive }, required: ["id"] },
    call: (service, args) => service.getArtifact({ id: args.id, version: args.version }),
  },
  {
    name: "update_artifact",
    description:
      "Append a new version, only if expected_version is the current latest version. Omit title to keep it.",
    inputSchema: {
      type: "object",
      properties: { id, expected_version: positive, html, title },
      required: ["id", "expected_version", "html"],
    },
    call: (service, args) =>
      service.updateArtifact({
        id: args.id,
        expected_version: args.expected_version,
        html: args.html,
        title: args.title,
      }),
  },
  {
    name: "list_versions",
    description: "List version summaries of an artifact, oldest first.",
    inputSchema: {
      type: "object",
      properties: {
        id,
        limit: { type: "integer", minimum: 1, maximum: 100, default: 20 },
        cursor: { type: "string", description: "next_cursor from a previous page of the same artifact" },
      },
      required: ["id"],
    },
    call: (service, args) => service.listVersions({ id: args.id, limit: args.limit, cursor: args.cursor }),
  },
];
