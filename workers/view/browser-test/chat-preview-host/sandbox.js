// T-0092 test host: the sandbox proxy (from the T-0087 prototype), on its own origin (http://127.0.0.1:8802), after the shape of the
// reference host in modelcontextprotocol/ext-apps examples/basic-host/src/sandbox.ts: it relays
// between the host (window.parent) and the view (inner), and nothing else. The view's policy is the
// HTTP Content-Security-Policy of sandbox.html, which run.mjs builds from the resource's _meta.ui.csp
// with the defaults of the spec; the view's srcdoc document inherits it.
const host = new URL(document.referrer).origin;
const inner = document.createElement("iframe");
inner.id = "view";
inner.style.cssText = "width:100%;height:680px;border:0";
document.body.appendChild(inner);

window.addEventListener("message", (event) => {
  const data = event.data;
  if (event.source === window.parent) {
    if (event.origin !== host) return;
    if (data && data.method === "ui/notifications/sandbox-resource-ready") {
      inner.setAttribute("sandbox", data.params.sandbox || "allow-scripts allow-same-origin");
      inner.srcdoc = data.params.html;
      return;
    }
    inner.contentWindow.postMessage(data, "*");
  } else if (event.source === inner.contentWindow) {
    // Only the view's own window is relayed. A frame inside the view (the page) is another source.
    if (data && typeof data.method === "string" && data.method.startsWith("ui/notifications/sandbox-")) return;
    window.parent.postMessage(data, host);
  } else {
    window.__dropped = (window.__dropped || 0) + 1;
  }
});
window.parent.postMessage({ jsonrpc: "2.0", method: "ui/notifications/sandbox-proxy-ready", params: {} }, host);
