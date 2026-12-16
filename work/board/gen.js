const fs=require('fs');const {cols,order,FNV,sigOf,DONE}=require('./card.js');
const snap=JSON.parse(fs.readFileSync('out/snapshot.json','utf8'));
const e=s=>s.replace(/&/g,'&amp;').replace(/</g,'&lt;').replace(/>/g,'&gt;').replace(/"/g,'&quot;');
const PLANET=fs.readFileSync('/home/user/spectral-plane/workers/api/src/planet.ts','utf8').match(/`(<svg[\s\S]*?<\/svg>)`/)[1].replace('<svg ','<svg class="planet" ');
const badges=(t,k)=>`<div class="badges">${t?`<span class="badge outline">${t}</span>`:''}<span class="badge ${k==='Decision'?'primary':'secondary'}">${k}</span></div>`;
const lanes=order.map(n=>[...cols,DONE].find(c=>c[1]===n));
const counts=lanes.map(([id,name])=>`<li data-lane="${id}">${name} <b>${id==='done'?snap.done:snap.cards.filter(c=>c.l===id).length}</b></li>`).join('');
const card=(c)=>{const sg=sigOf(c);
 const body=c.d.map(([l,v])=>`<h4>${e(l)}</h4>`+(Array.isArray(v)?`<ol>${v.map(x=>`<li>${e(x)}</li>`).join('')}</ol>`:`<p>${e(v)}</p>`)).join('');
 return `<article id="card-${c.i}" data-sig="${sg}"><h3><button type="button" class="open" popovertarget="card-${c.i}-details">${e(c.h)}</button></h3>${c.s?`<p>${e(c.s)}</p>`:''}${badges(c.t,c.k)}
<div popover id="card-${c.i}-details" class="dialog" aria-label="${e(c.h)}"><div class="dhead"><h3>${e(c.h)}</h3>${badges(c.t,c.k)}</div>${body}<div class="dfoot"><button type="button" class="close" popovertarget="card-${c.i}-details" popovertargetaction="hide">Close</button></div></div></article>`};
const secs=lanes.map(([id,name,acc])=>{const cs=snap.cards.filter(c=>c.l===id).sort((a,b)=>a.o-b.o||(a.i<b.i?-1:1));
return `<section id="${id}" class="col ${acc}"><details open><summary><span class="dot"></span><h2>${name}</h2><span class="n">${id==='done'?snap.done:cs.length}</span></summary><div class="cards">
${cs.length?cs.map(card).join('\n'):'<p class="empty">Nothing here right now.</p>'}${id==='done'&&snap.done>cs.length?`<p class="more">${snap.done-cs.length} earlier ones: ask the executive</p>`:''}
</div></details></section>`}).join('\n');
let css=fs.readFileSync('base.css','utf8').replace(/h1 \.px\{[^\n]*\n/,'');
css+=`article{position:relative;transition:border-color .15s,box-shadow .15s}
article:hover{border-color:var(--ring);box-shadow:0 2px 8px rgb(27 23 54/.15)}
article:has(.open:focus-visible){outline:2px solid var(--ring);outline-offset:2px}
.open{all:unset;cursor:pointer;display:block}
.open::after{content:"";position:absolute;inset:0;border-radius:inherit}
.open:focus-visible{outline:none}
[popover].dialog{margin:auto;inset:0;width:calc(100% - 1.5rem);max-width:35rem;max-height:calc(100dvh - 1.5rem);overflow:auto;background:var(--card);color:var(--foreground);border:1px solid var(--border);border-radius:calc(var(--radius) + 4px);box-shadow:0 10px 30px rgb(0 0 0/.25);padding:1.5rem;gap:.5rem}
[popover].dialog:popover-open{display:flex;flex-direction:column}
[popover].dialog::backdrop{background:rgb(16 15 37/.6)}
.dhead{display:flex;flex-direction:column;gap:.5rem;margin-bottom:.25rem}
.dialog h3{font-size:1.125rem}
.dialog h4{margin:.75rem 0 0;font-size:.75rem;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--muted-foreground)}
.dialog p,.dialog ol{margin:0;font-size:.9375rem;color:var(--foreground)}
.dialog ol{padding-left:1.25rem;display:grid;gap:.375rem}
.dfoot{display:flex;justify-content:flex-end;margin-top:1rem}
.close{font:inherit;font-size:.875rem;font-weight:500;min-height:2.5rem;padding:0 1rem;border-radius:calc(var(--radius) - 2px);border:1px solid var(--border);background:var(--card);color:var(--foreground);cursor:pointer}
.close:hover{background:var(--secondary)}
.close:focus-visible{outline:2px solid var(--ring);outline-offset:2px}
`;
css+=`
html,body{height:100%}
.updwrap{display:flex;align-items:center;gap:.3rem}
.refresh{position:relative;flex:none;display:inline-flex;align-items:center;justify-content:center;width:1.1em;height:1.1em;margin:0;padding:0;border:0;border-radius:50%;background:none;color:var(--muted-foreground);font-size:.875rem;cursor:pointer}
.refresh svg{width:100%;height:100%;display:block}
.refresh::before{content:"";position:absolute;inset:-.3rem;border-radius:50%;background:transparent;transition:background .15s}
.refresh::after{content:"";position:absolute;inset:-.8rem}
.refresh:hover:not(:disabled)::before{background:var(--secondary)}
.refresh:active:not(:disabled)::before{background:var(--border)}
.refresh:hover:not(:disabled){color:var(--foreground)}
.refresh:focus-visible{outline:2px solid var(--ring);outline-offset:3px}
.refresh:disabled{opacity:.6;cursor:default}
.refresh[hidden]{display:none}
.refresh svg{position:relative}
.refresh.spin svg{animation:spin .8s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
.upd.ack{animation:ack .9s ease-out}
@keyframes ack{from{color:var(--foreground)}to{color:var(--muted-foreground)}}
.upd.bad{color:var(--c-waiting)}
.upd{font-variant-numeric:tabular-nums;white-space:nowrap}
body{display:flex;flex-direction:column;height:100dvh;overflow:hidden}
header{flex:none;width:100%}
main{display:flex;flex:1 1 auto;min-height:0;width:100%;gap:1rem;align-items:stretch;overflow-x:auto;overflow-y:hidden;overscroll-behavior-x:contain;scroll-snap-type:x mandatory;scroll-padding:0 1rem;padding:0 1rem 1rem;grid-template-columns:none}
main:focus-visible{outline-offset:-2px}
.col{flex:1 1 0;min-width:13.125rem;scroll-snap-align:start;overflow-y:auto;overscroll-behavior:contain;padding-top:0}
@media(max-width:40rem){.col{flex:0 0 min(88vw,340px)}}
summary{position:sticky;top:0;z-index:2;background:var(--muted);pointer-events:none;padding-top:.5rem;padding-bottom:.25rem;min-height:2.75rem}
.col .cards{padding-bottom:.25rem}
.more{margin:0;padding:.25rem .5rem;text-align:center;font-size:.8125rem;color:var(--muted-foreground)}
.empty{margin:0;padding:1.5rem .5rem;text-align:center;font-size:.875rem;color:var(--muted-foreground);border:1px dashed var(--border);border-radius:calc(var(--radius) + 4px)}
`;
const script=fs.readFileSync('page.js','utf8').replace('FNV_HERE',FNV);
const stampFallback=new Date(snap.at).toISOString().slice(0,10);
const html=`<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">
<title>Spectral Plane board</title>
<meta name="description" content="A kanban board of the Spectral Plane project's work: backlog, figuring out, waiting on you, working on and done.">
<meta property="og:title" content="Spectral Plane board">
<meta property="og:description" content="A kanban board of the Spectral Plane project's work: backlog, figuring out, waiting on you, working on and done.">
<style>
${css}</style></head><body>
<header id="board-header"><div class="brand">${PLANET}<h1>Spectral Plane board</h1></div><div class="updwrap"><p class="upd" id="board-updated">Loading latest...</p><button type="button" id="board-refresh" class="refresh" aria-label="Refresh" title="Refresh" hidden><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg></button></div><ul class="counts" aria-label="Cards per column">${counts}</ul></header>
<main tabindex="0" aria-label="Board lanes, scroll sideways" data-rev="${snap.rev}">
${secs}
</main>
<script>
${script}
</script></body></html>`;
fs.writeFileSync('index.html',html);console.log(html.length);
