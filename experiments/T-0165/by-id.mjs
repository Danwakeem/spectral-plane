// T-0165: how the runtime's HTMLRewriter (the parser the core already uses) behaves when asked to replace, append
// to or remove the element with a given id. Local and free: workerd runs on this machine.
// Run: experiments/T-0165/run.sh (starts workerd with config.capnp, then runs this file against it)
const base = process.argv[2] ?? "http://127.0.0.1:8791";
const mf = { dispatchFetch: (_u, init) => fetch(base, init), dispose: async () => {} };
const cases = [
  ["closed section, replace", '<main><section id="log"><h2>Log</h2><p>a</p></section><p>after</p></main>', "log", "replace", '<section id="log"><h2>Log</h2><p>b</p></section>'],
  ["closed ol, append", '<ol id="log"><li>a</li></ol><p>after</p>', "log", "append", "<li>b</li>"],
  ["ol with no end tag, append", '<ol id="log"><li>a</li><p>after</p>', "log", "append", "<li>b</li>"],
  ["li with no end tag, replace", '<ul><li id="x">one<li>two</ul>', "x", "replace", "<li>ONE"],
  ["p closed by a div, replace", '<p id="x">a<div>b</div><p>c</p>', "x", "replace", '<p id="x">A</p>'],
  ["p closed by a div, remove", '<p id="x">a<div>b</div><p>c</p>', "x", "remove", ""],
  ["id only in a comment", '<!-- <div id="x">c</div> --><p>t</p>', "x", "remove", ""],
  ["id only in script text", '<script>let s = "<div id=x>c</div>";</script>', "x", "remove", ""],
  ["id in template content", '<template><div id="x">c</div></template>', "x", "remove", ""],
  ["duplicate id", '<div id="x">1</div><div id="x">2</div>', "x", "remove", ""],
  ["inside select", '<select><option id="x">a</option></select><p>after</p>', "x", "remove", ""],
  ["void element", '<p>a<img id="x" src="/i/a" alt="">b</p>', "x", "remove", ""],
  ["svg element", '<svg><g id="x"><rect/></g></svg><p>after</p>', "x", "remove", ""],
];
for (const [name, html, id, op, content] of cases) {
  const r = await (await mf.dispatchFetch("http://x/", { method: "POST", body: JSON.stringify({ html, id, op, content }) })).json();
  console.log(JSON.stringify({ name, in: html, ...r, ms: undefined }));
}
// Rough time of one pass over about 1 MiB (wall clock seen from Node, includes the request; not CPU time).
const big = '<!doctype html><html><head><title>t</title></head><body>' +
  Array.from({ length: 9000 }, (_, i) => `<section id="e${i}"><h3>Entry ${i}</h3><p>Some text for entry ${i}, written plainly.</p></section>`).join("") +
  '<ol id="log"><li>a</li></ol></body></html>';
for (let i = 0; i < 3; i++) {
  const t = performance.now();
  const r = await (await mf.dispatchFetch("http://x/", { method: "POST", body: JSON.stringify({ html: big, id: "log", op: "append", content: "<li>b</li>" }) })).json();
  console.log(JSON.stringify({ name: "1 MiB append", bytes: Buffer.byteLength(big), count: r.count, wallMs: Math.round(performance.now() - t) }));
}
await mf.dispose();
