// The Worker the driver (by-id.mjs) sends cases to. Runs in workerd.
export default {
  async fetch(request) {
    const { html, id, op, content } = await request.json();
    let count = 0;
    const t0 = performance.now();
    try {
      const out = await new HTMLRewriter()
        .on('[id="' + id + '"]', {
          element(e) {
            count++;
            if (op === "replace") e.replace(content, { html: true });
            if (op === "append") e.append(content, { html: true });
            if (op === "remove") e.remove();
          },
        })
        .transform(new Response(html))
        .text();
      return Response.json({ count, out, ms: performance.now() - t0 });
    } catch (err) {
      return Response.json({ count, error: String(err) });
    }
  },
};