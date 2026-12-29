// The chat app, for the browser test of T-0092: the official host half of the MCP Apps SDK, AppBridge
// (@modelcontextprotocol/ext-apps, a dev dependency, tests only), built into a page by chat-preview.test.mjs.
// It has no MCP client of its own: tool calls from the interface go through window.mcp (a Playwright binding that
// posts JSON-RPC to the real API Worker), after this host's own check that the tool's visibility includes "app"
// (spec 2026-01-26: a host MUST refuse the others). Every request the interface makes is written to window.hostLog.
import { AppBridge, PostMessageTransport } from "@modelcontextprotocol/ext-apps/app-bridge";

window.hostLog = { toolCalls: [], refused: [], messages: [], other: [], sizes: 0, sizeList: [], initialized: false };

// mode "proxy": a web host as the spec describes it (Claude's shape): a sandbox proxy on another origin, and the
//   interface inside it. mode "direct": OpenCode desktop's shape: the interface in a srcdoc frame with
//   sandbox="allow-scripts allow-forms" (an opaque origin) and the host's policy as a <meta> put before it.
window.startHost = async ({ mode, sandboxUrl, policy, html, csp, toolResult, appTools, hostRefuses, hostWantsPress, hostLoses, listFailsAfterLoss, theme, containerDimensions, echo, windowHeight, availableDisplayModes, grantsDisplayMode }) => {
  const proxy = document.createElement("iframe");
  proxy.id = "proxy";
  proxy.style.cssText = `width:100%;height:${windowHeight || 760}px`;
  proxy.setAttribute("sandbox", mode === "direct" ? "allow-scripts allow-forms" : "allow-scripts allow-same-origin allow-forms");

  const bridge = new AppBridge(
    null,
    { name: "t-0092-test-host", version: "0.0.0" },
    { serverTools: {}, message: { text: {} }, openLinks: {}, sandbox: { csp } },
    // T-0097: a chat app says its theme in the host context; with none given the interface follows the system's.
    // T-0275: a chat app that can move the view out of the conversation says which modes it offers, and that it is inline now.
    theme || containerDimensions || availableDisplayModes
      ? { hostContext: { ...(theme ? { theme } : {}), ...(containerDimensions ? { containerDimensions } : {}), ...(availableDisplayModes ? { availableDisplayModes, displayMode: "inline" } : {}) } }
      : undefined,
  );
  bridge.oncalltool = async (params) => {
    // A host that lists a tool as app-only but refuses the interface's call anyway (ChatGPT, T-0116): an error answer, not a tool result.
    // A host that lets the interface call a tool only after a press inside it (Grok, T-0281): it refuses every call until the test says
    // the press happened.
    if (hostWantsPress && !window.hostLog.pressed) {
      window.hostLog.refused.push(params.name);
      throw new Error(`"${params.name}" needs a click in the app.`);
    }
    if ((hostRefuses || []).includes(params.name)) {
      window.hostLog.refused.push(params.name);
      throw new Error("MCP Resource not found");
    }
    if (!appTools.includes(params.name)) {
      window.hostLog.refused.push(params.name);
      throw new Error(`tool ${params.name} is not visible to apps`);
    }
    window.hostLog.toolCalls.push(params.name);
    // T-0280: which page each write names, and a test that holds the load of one page until it releases it.
    if (params.arguments?.write) (window.hostLog.writes ||= []).push(params.arguments.artifactId);
    if (["read_page", "preview_page"].includes(params.name) && params.arguments.artifactId === window.holdPage && !params.arguments.write && !params.arguments.stateOnly) {
      window.hostLog.loadHeld = true;
      await window.holdLoad;
    }
    // A host that forwarded the call and then failed itself (timeout, dropped connection): the server wrote, the interface gets an error.
    if ((hostLoses || []).includes(params.name)) {
      await window.mcp("tools/call", params);
      window.hostLog.lost = (window.hostLog.lost || 0) + 1;
      throw new Error("Request timed out");
    }
    // After such a loss, the next list_comments fails too, the given number of times.
    if (params.name === "list_comments" && (window.hostLog.lost || 0) > 0 && (listFailsAfterLoss || 0) > (window.hostLog.listFailed || 0)) {
      window.hostLog.listFailed = (window.hostLog.listFailed || 0) + 1;
      throw new Error("Request timed out");
    }
    // T-0280: from when a test says so, a write is forwarded and then the host fails: the server wrote, the interface gets an error.
    if (params.arguments?.write && window.loseWrites) {
      await window.mcp("tools/call", params);
      window.hostLog.lost = (window.hostLog.lost || 0) + 1;
      throw new Error("Request timed out");
    }
    // T-0279: a test holds the answer to an ask for a page's data until it releases it.
    if (params.arguments?.stateOnly && window.holdState) {
      await window.holdState;
      const answer = await window.mcp("tools/call", params);
      window.hostLog.heldAnswered = true;
      return answer;
    }
    return window.mcp("tools/call", params);
  };
  bridge.onmessage = async (params) => {
    window.hostLog.messages.push(params);
    return {};
  };
  // Anything else an interface may ask of a host is recorded: a hostile page must cause none of it.
  bridge.onopenlink = async (params) => { window.hostLog.other.push(["ui/open-link", params]); return {}; };
  bridge.onupdatemodelcontext = async (params) => { window.hostLog.other.push(["ui/update-model-context", params]); return {}; };
  bridge.onrequestdisplaymode = async (params) => { window.hostLog.other.push(["ui/request-display-mode", params]); return { mode: grantsDisplayMode ? params.mode : "inline" }; };
  bridge.onreadresource = async (params) => { window.hostLog.other.push(["resources/read", params]); throw new Error("not offered"); };
  bridge.onsizechange = (params) => {
    window.hostLog.sizes += 1;
    window.hostLog.sizeList.push(params);
    // T-0103: an echoing host sets its window to the height the view reported and states that height back as its container's size,
    // as containerDimensions.height (echo "height") or containerDimensions.maxHeight (echo "maxHeight").
    if (echo && typeof params.height === "number") {
      proxy.style.height = params.height + "px";
      bridge.sendHostContextChange({ containerDimensions: { [echo]: params.height } });
    }
  };
  bridge.onsandboxready = () => bridge.sendSandboxResourceReady({ html, csp, sandbox: "allow-scripts allow-same-origin allow-forms" });
  bridge.oninitialized = () => {
    bridge.sendToolInput({ arguments: {} });
    bridge.sendToolResult(toolResult);
    window.hostLog.initialized = true;
  };
  document.body.appendChild(proxy);
  // Listen before the proxy loads, so that its sandbox-proxy-ready is not missed.
  await bridge.connect(new PostMessageTransport(proxy.contentWindow, proxy.contentWindow));
  if (mode === "direct") proxy.srcdoc = `<!DOCTYPE html><meta http-equiv="Content-Security-Policy" content="${policy}">` + html;
  else proxy.src = sandboxUrl;
  window.bridge = bridge;
  // What a person does in the chat app when they ask for the page again: the model calls show_page, the host draws the result.
  window.showAgain = (result) => bridge.sendToolResult(result);
};
