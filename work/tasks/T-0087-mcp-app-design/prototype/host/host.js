// T-0087 prototype host page (browser side). Uses the official host half of the MCP Apps SDK,
// AppBridge from @modelcontextprotocol/ext-apps 2.0.4, with no MCP client of its own: tool calls
// from the view go through window.mcp (a Playwright binding that posts JSON-RPC to the scratch
// Worker), after this host's own check that the tool's visibility includes "app" (spec 2026-01-26).
import { AppBridge, PostMessageTransport } from "@modelcontextprotocol/ext-apps/app-bridge";

window.hostLog = { toolCalls: [], messages: [], sizes: 0 };

// mode "proxy": a web host as the spec describes it (Claude's shape): a sandbox proxy on another origin,
//   and the view inside it. mode "direct": OpenCode desktop's shape (PR anomalyco/opencode#68890): the
//   view itself in a srcdoc frame with sandbox="allow-scripts allow-forms" (an opaque origin) and the
//   host's policy as a <meta> put before everything the server sent.
window.startHost = async ({ mode, sandboxUrl, policy, html, csp, toolInput, toolResult, appTools }) => {
  const proxy = document.createElement("iframe");
  proxy.id = "proxy";
  proxy.style.width = "100%";
  proxy.style.height = "700px";
  if (mode === "direct") proxy.setAttribute("sandbox", "allow-scripts allow-forms");
  // The outer frame: another origin, scripts and same-origin (as the spec asks of a web host).
  else proxy.setAttribute("sandbox", "allow-scripts allow-same-origin allow-forms");

  const bridge = new AppBridge(
    null,
    { name: "t-0087-test-host", version: "0.0.0" },
    { serverTools: {}, message: { text: {} }, openLinks: {}, sandbox: { csp } },
  );
  bridge.oncalltool = async (params) => {
    window.hostLog.toolCalls.push(params.name);
    if (!appTools.includes(params.name)) throw new Error(`tool ${params.name} is not visible to apps`);
    return window.mcp("tools/call", params);
  };
  bridge.onmessage = async (params) => {
    window.hostLog.messages.push(params);
    return {};
  };
  bridge.onsizechange = () => { window.hostLog.sizes += 1; };
  bridge.onsandboxready = () => bridge.sendSandboxResourceReady({ html, csp, sandbox: "allow-scripts allow-same-origin allow-forms" });
  bridge.oninitialized = () => {
    bridge.sendToolInput({ arguments: toolInput });
    bridge.sendToolResult(toolResult);
    window.hostLog.initialized = true;
  };
  document.body.appendChild(proxy);
  // Listen before the proxy loads, so its sandbox-proxy-ready is not missed.
  await bridge.connect(new PostMessageTransport(proxy.contentWindow, proxy.contentWindow));
  if (mode === "direct") proxy.srcdoc = `<!DOCTYPE html><meta http-equiv="Content-Security-Policy" content="${policy}">` + html;
  else proxy.src = sandboxUrl;
};
