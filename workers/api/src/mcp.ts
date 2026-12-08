import { getArtifact, publishArtifact, SHARE_METADATA_EXAMPLE, type Result } from "@spectral/core";
import { logEvent } from "@spectral/core/log";
import { createMcpHandler, McpServer } from "@modelcontextprotocol/server";
import { z } from "zod";
import { context, MAX_BODY_BYTES } from "./context";
import type { Env } from "./env";

// The schema advertises types and required fields to clients but enforces neither:
// the core does all validation, so both adapters answer bad input the same way.
const advertised = (fields: Record<string, string>) =>
  z
    .object(
      Object.fromEntries(
        Object.entries(fields).map(([name, description]) => [
          name,
          z.unknown().optional().meta({ type: "string", description }),
        ]),
      ),
    )
    .meta({ required: Object.keys(fields) });

function toolResult<T extends object>(result: Result<T>) {
  const body: object = result.ok ? result.value : { error: result.error };
  return {
    content: [{ type: "text" as const, text: JSON.stringify(body) }],
    structuredContent: body as Record<string, unknown>,
    isError: !result.ok,
  };
}

function server(request: Request, env: Env): McpServer {
  const mcp = new McpServer({ name: "spectral-api", version: "0.1.0" });
  mcp.registerTool(
    "publish_artifact",
    {
      description:
        "Publish a single-file HTML artifact. Returns its viewUrl once; it cannot be retrieved later. " +
        "The html must have share metadata, for the preview when the link is shared: a non-blank title, " +
        "description, og:title and og:description. Put them in <head>, early in the document. For example:\n" +
        SHARE_METADATA_EXAMPLE,
      inputSchema: advertised({
        title: "1 to 200 characters",
        html: "The complete HTML document, at most 1 MiB of UTF-8",
      }),
    },
    async (input) => {
      const ctx = await context(request, env);
      const result = await publishArtifact(input, ctx);
      if (result.ok) logEvent("publish", 200);
      return toolResult(result);
    },
  );
  mcp.registerTool(
    "get_artifact",
    {
      description: "Get an artifact's metadata and link status. Never returns a view URL.",
      inputSchema: advertised({ artifactId: "The id returned by publish_artifact" }),
    },
    async (input) => toolResult(await getArtifact(input, await context(request, env))),
  );
  return mcp;
}

export function handleMcp(request: Request, env: Env): Promise<Response> {
  // The SDK handler sends no Access-Control-Allow-* header, as the API requires (R-0003 §1.1).
  return createMcpHandler(() => server(request, env), {
    // The SDK default (4 MiB) would refuse valid html that HTTP accepts.
    maxRequestBodySize: MAX_BODY_BYTES,
  }).fetch(request);
}
