// The board as a template (T-0152, R-0022 §4): a page of five lanes whose cards live in the page's saved data (state), so that the person's own agent
// can read and change them with the page's state tools. Founder decisions of 2026-12-16 (R-0022 §0): the board's data is state; the page only reads it.
// Nothing here is specific to any project: the example cards are written for this template alone. The page draws every word with `textContent`.
//
// State layout. `board` is the index: `{rev, at, done, k: [[chunk, r], …]}`. Each chunk slot (`c1`, `c2`, …) holds `{r, c: [card, …]}`, so that a slot stays
// under the 2,048 bytes a slot may hold (MAX_STATE_VALUE_BYTES). A card is `{i, l, o, t, k, h, s, d}`: id, lane, order inside the lane, label, kind,
// title, one line, and details as `[heading, text or list of text]` pairs. The page redraws when `board.rev` is higher than the one it shows.
import type { Template } from "./index";

/** The lanes, left to right: id (the card's `l`), name, and the colour class. */
const LANES = [
  ["backlog", "Backlog", "a-backlog"],
  ["figuring", "Figuring out", "a-figuring"],
  ["waiting", "Waiting on you", "a-waiting"],
  ["working", "Working on", "a-working"],
  ["done", "Done", "a-done"],
] as const;

/** How many cards of the lane Done the page lists; `board.done` says how many there are in all. */
const SHOWN_DONE = 5;

type Detail = [string, string | string[]];
interface Card {
  i: string;
  l: string;
  o: number;
  t: string;
  k: string;
  h: string;
  s: string;
  d: Detail[];
}

/** Example cards, written for this template. They say how the board works, and are meant to be changed or removed. */
const EXAMPLES: Card[] = [
  {
    i: "plan-the-week",
    l: "backlog",
    o: 1000,
    t: "Example",
    k: "Idea",
    h: "Plan the week",
    s: "Cards you have not started yet wait here.",
    d: [["What", "An example card. Ask your agent to change it, move it to another lane, or remove it."]],
  },
  {
    i: "choose-a-name",
    l: "figuring",
    o: 1000,
    t: "Example",
    k: "Decision",
    h: "Choose a name for the project",
    s: "Things you are still thinking about go in this lane.",
    d: [
      ["What", "A decision that is not made yet."],
      ["Options", ["Keep the working title", "Pick something shorter", "Ask the team"]],
    ],
  },
  {
    i: "send-the-draft",
    l: "waiting",
    o: 1000,
    t: "Example",
    k: "Task",
    h: "Send the draft for review",
    s: "Cards that need an answer from you wait here.",
    d: [
      ["What", "A card that needs you."],
      ["Next", "Read it, then tell your agent what to change."],
    ],
  },
  {
    i: "write-the-outline",
    l: "working",
    o: 1000,
    t: "Example",
    k: "Task",
    h: "Write the outline",
    s: "What is being worked on now.",
    d: [["What", "Tap a card to open its details. A card may have as many details as fit in its slot."]],
  },
  {
    i: "set-up-the-board",
    l: "done",
    o: 1000,
    t: "Example",
    k: "Task",
    h: "Set up the board",
    s: "Finished cards stay here. The lane shows the last five and a count.",
    d: [["What", "You made your own copy of the board."]],
  },
  {
    i: "read-the-notes",
    l: "done",
    o: 2000,
    t: "Example",
    k: "Task",
    h: "Read how the board works",
    s: "",
    d: [["What", "Press How it works, at the top, to read how your agent can change the cards."]],
  },
];

const FNV = `function fnv(s){var h=2166136261;for(var i=0;i<s.length;i++){h^=s.charCodeAt(i);h=Math.imul(h,16777619)>>>0}return h.toString(36)}`;
/** The same hash as the page's own (FNV above), to put each card's signature in the html it starts with. */
function fnv(s: string): string {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h.toString(36);
}
const sigOf = (c: Card) => fnv(JSON.stringify([c.i, c.l, c.t, c.k, c.h, c.s, c.d]));

const escape = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

const badges = (t: string, k: string) => `<div class="badges">${t ? `<span class="badge outline">${escape(t)}</span>` : ""}<span class="badge ${k === "Decision" ? "primary" : "secondary"}">${escape(k)}</span></div>`;

function cardHtml(c: Card): string {
  const body = c.d.map(([label, value]) => `<h4>${escape(label)}</h4>` + (Array.isArray(value) ? `<ol>${value.map((x) => `<li>${escape(x)}</li>`).join("")}</ol>` : `<p>${escape(value)}</p>`)).join("");
  return (
    `<article id="card-${c.i}" data-sig="${sigOf(c)}"><h3><button type="button" class="open" popovertarget="card-${c.i}-details">${escape(c.h)}</button></h3>${c.s ? `<p>${escape(c.s)}</p>` : ""}${badges(c.t, c.k)}\n` +
    `<div popover role="dialog" id="card-${c.i}-details" class="dialog" aria-label="${escape(c.h)}"><div class="dhead"><h3>${escape(c.h)}</h3>${badges(c.t, c.k)}</div>${body}<div class="dfoot"><button type="button" class="close" popovertarget="card-${c.i}-details" popovertargetaction="hide">Close</button></div></div></article>`
  );
}

const CSS = `:root{color-scheme:light dark;--background:#faf7ff;--foreground:#1b1736;--card:#fff;--primary:#664a9b;--primary-foreground:#fff;--secondary:#ece3fb;--secondary-foreground:#3d2a6b;--muted:#efe8fb;--muted-foreground:#5f4f8a;--border:#ddd0f5;--ring:#7854ae;--radius:.625rem;
--c-backlog:#8f7cbf;--c-figuring:#7854ae;--c-waiting:#e0547f;--c-working:#2a9d98;--c-done:#9663df}
@media (prefers-color-scheme:dark){:root{--background:#100f25;--foreground:#f4eefc;--card:#1b1736;--primary:#d89cfa;--primary-foreground:#100f25;--secondary:#291d45;--secondary-foreground:#f4eefc;--muted:#291d45;--muted-foreground:#b4a3d9;--border:#3a3160;--ring:#bd80ee;
--c-backlog:#7a6aa8;--c-figuring:#bd80ee;--c-waiting:#fa8caa;--c-working:#9ff1ee;--c-done:#d89cfa}}
*{box-sizing:border-box;border-color:var(--border)}
html{background:var(--background);height:100%}
body{margin:0;background:var(--background);color:var(--foreground);font-family:ui-sans-serif,system-ui,sans-serif;line-height:1.5;height:100dvh;display:flex;flex-direction:column;overflow:hidden}
:focus-visible{outline:2px solid var(--ring);outline-offset:2px}
header{flex:none;width:100%;max-width:96rem;margin:0 auto;padding:1.25rem 1rem 1rem;display:flex;flex-wrap:wrap;align-items:center;gap:.5rem 1.25rem}
h1{margin:0;font-size:1.5rem;font-weight:600;line-height:1.2;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
.upd{margin:0;font-size:.875rem;color:var(--muted-foreground);font-variant-numeric:tabular-nums;white-space:nowrap}
.counts{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:.375rem;margin-left:auto}
.counts li{font-size:.75rem;font-weight:500;border:1px solid var(--border);border-radius:999px;padding:.125rem .625rem;background:var(--card);color:var(--muted-foreground)}
.counts b{color:var(--foreground);margin-left:.25rem}
main{display:flex;flex:1 1 auto;min-height:0;width:100%;max-width:96rem;margin:0 auto;gap:1rem;align-items:stretch;overflow-x:auto;overflow-y:hidden;overscroll-behavior-x:contain;scroll-snap-type:x mandatory;scroll-padding:0 1rem;padding:0 1rem 1rem}
main:focus-visible{outline-offset:-2px}
.col{flex:1 1 0;min-width:13.125rem;scroll-snap-align:start;overflow-y:auto;overscroll-behavior:contain;border:1px solid var(--border);border-top:4px solid var(--acc);border-radius:calc(var(--radius) + 4px);background:var(--muted);padding:0 .75rem .75rem}
@media(max-width:40rem){.col{flex:0 0 min(88vw,340px)}}
.a-backlog{--acc:var(--c-backlog)}.a-figuring{--acc:var(--c-figuring)}.a-waiting{--acc:var(--c-waiting)}.a-working{--acc:var(--c-working)}.a-done{--acc:var(--c-done)}
summary{display:flex;align-items:center;gap:.5rem;list-style:none;padding:.5rem .25rem .25rem;min-height:2.75rem;position:sticky;top:0;z-index:2;background:var(--muted);pointer-events:none}
summary::-webkit-details-marker{display:none}
.dot{width:.75rem;height:.75rem;border-radius:50%;background:var(--acc);flex:none}
h2{margin:0;font-size:1rem;font-weight:600;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
.n{margin-left:auto;font-size:.75rem;font-weight:500;color:var(--muted-foreground)}
.cards{display:grid;gap:.75rem;padding:.5rem 0 .25rem}
article{position:relative;background:var(--card);color:var(--foreground);border:1px solid var(--border);border-radius:calc(var(--radius) + 4px);box-shadow:0 1px 2px rgb(27 23 54/.08);padding:.875rem 1rem;display:flex;flex-direction:column;gap:.5rem;transition:border-color .15s,box-shadow .15s}
article:hover{border-color:var(--ring);box-shadow:0 2px 8px rgb(27 23 54/.15)}
article:has(.open:focus-visible){outline:2px solid var(--ring);outline-offset:2px}
h3{margin:0;font-size:.9375rem;font-weight:600;line-height:1.3;font-family:ui-monospace,SFMono-Regular,Menlo,monospace}
article p{margin:0;font-size:.875rem;color:var(--muted-foreground);overflow-wrap:anywhere}
.badges{display:flex;flex-wrap:wrap;gap:.375rem}
.badge{display:inline-flex;border:1px solid transparent;border-radius:999px;padding:.125rem .5rem;font-size:.75rem;font-weight:500;white-space:nowrap}
.badge.outline{border-color:var(--border);color:var(--foreground)}
.badge.secondary{background:var(--secondary);color:var(--secondary-foreground)}
.badge.primary{background:var(--primary);color:var(--primary-foreground)}
.more{margin:0;padding:.25rem .5rem;text-align:center;font-size:.8125rem;color:var(--muted-foreground)}
.empty{margin:0;padding:1.5rem .5rem;text-align:center;font-size:.875rem;color:var(--muted-foreground);border:1px dashed var(--border);border-radius:calc(var(--radius) + 4px)}
.open{all:unset;cursor:pointer;display:block}
.open::after{content:"";position:absolute;inset:0;border-radius:inherit}
.open:focus-visible{outline:none}
[popover].dialog{margin:auto;inset:0;width:calc(100% - 1.5rem);max-width:35rem;max-height:calc(100dvh - 1.5rem);overflow:auto;background:var(--card);color:var(--foreground);border:1px solid var(--border);border-radius:calc(var(--radius) + 4px);box-shadow:0 10px 30px rgb(0 0 0/.25);padding:1.5rem;gap:.5rem}
[popover].dialog:popover-open{display:flex;flex-direction:column}
[popover].dialog::backdrop{background:rgb(16 15 37/.6)}
.dhead{display:flex;flex-direction:column;gap:.5rem;margin-bottom:.25rem}
.dialog h3{font-size:1.125rem}
.dialog h4{margin:.75rem 0 0;font-size:.75rem;font-weight:600;letter-spacing:.05em;text-transform:uppercase;color:var(--muted-foreground)}
.dialog p,.dialog ol,.dialog ul{margin:0;font-size:.9375rem;color:var(--foreground)}
.dialog ol,.dialog ul{padding-left:1.25rem;display:grid;gap:.375rem}
.dialog code{font-size:.85em;background:var(--muted);border-radius:.25rem;padding:0 .25rem}
.dfoot{display:flex;justify-content:flex-end;gap:.5rem;margin-top:1rem}
.prompt{margin:0;max-height:min(50dvh,22rem);overflow:auto;white-space:pre-wrap;overflow-wrap:anywhere;border:1px solid var(--border);border-radius:calc(var(--radius) - 2px);background:var(--muted);padding:.75rem;font:.8125rem/1.5 ui-monospace,SFMono-Regular,Menlo,monospace;color:var(--foreground)}
.close,.help{font:inherit;font-size:.875rem;font-weight:500;min-height:2.5rem;padding:0 1rem;border-radius:calc(var(--radius) - 2px);border:1px solid var(--border);background:var(--card);color:var(--foreground);cursor:pointer}
.help{min-height:2rem;padding:0 .75rem;font-size:.8125rem}
.close:hover,.help:hover{background:var(--secondary)}
.updwrap{display:flex;align-items:center;gap:.3rem}
.refresh{position:relative;flex:none;display:inline-flex;align-items:center;justify-content:center;width:1.1em;height:1.1em;margin:0;padding:0;border:0;border-radius:50%;background:none;color:var(--muted-foreground);font-size:.875rem;cursor:pointer}
.refresh svg{position:relative;width:100%;height:100%;display:block}
.refresh::before{content:"";position:absolute;inset:-.3rem;border-radius:50%;background:transparent;transition:background .15s}
.refresh::after{content:"";position:absolute;inset:-.8rem}
.refresh:hover:not(:disabled)::before{background:var(--secondary)}
.refresh:active:not(:disabled)::before{background:var(--border)}
.refresh:hover:not(:disabled){color:var(--foreground)}
.refresh:disabled{opacity:.6;cursor:default}
.refresh[hidden]{display:none}
.refresh.spin svg{animation:spin .8s linear infinite}
@keyframes spin{to{transform:rotate(360deg)}}
.upd.ack{animation:ack .9s ease-out}
@keyframes ack{from{color:var(--foreground)}to{color:var(--muted-foreground)}}
.upd.bad{color:var(--c-waiting)}
`;

/** The words that stand for the page's own address in the prompt; the page's script puts the page's own address (`location.origin` and `location.pathname`) in their place. */
const ADDRESS_TOKEN = "PAGE_ADDRESS";
const PAGE_ID_TOKEN = "PAGE_ID";
const PAGE_TITLE_TOKEN = "PAGE_TITLE";

/** The prompt a person pastes into their agent. Written to the agent, complete on its own, and readable by the person as how the board works. */
const PROMPT_LINES = [
  `You are helping me keep a board up to date. The board is a page at ${ADDRESS_TOKEN} . Its cards are the page's saved data (its state), not its html, so change the cards with the state tools for this page (read_state to read, set_state to write) and never publish a new version of the page for a card change.`,
  ``,
  `Lanes, left to right: backlog, figuring (Figuring out), waiting (Waiting on you), working (Working on), done (Done). The lane Done shows only its last five cards, and a count of all of them.`,
  ``,
  `How the data is laid out:`,
  `- The slot "board" is the index: {"rev": number, "at": ISO time, "done": number of cards in Done, "k": [["c1", 1], ["c2", 3]]}. "k" lists the chunk slots, each with its revision r.`,
  `- Each chunk slot ("c1", "c2", ...) holds {"r": revision, "c": [cards]}. Keep every slot under 2,048 bytes as JSON: when a chunk is nearly full, start the next one ("c2", ...) and add it to "k".`,
  `- A card is {"i": id, "l": lane, "o": number, "t": label, "k": kind, "h": title, "s": one line, "d": details}. i is lower case letters, digits and "-", unique. l is one of the five lane names above. o orders cards inside a lane, lowest first (leave gaps, such as 1000, 2000, so a card can go between). t is a short label (may be empty). k is the kind: "Task", "Idea" or "Decision" ("Decision" is drawn highlighted). d is a list of [heading, text] pairs, where text is a string or a list of strings.`,
  ``,
  `To change the board: read the state, change the cards in the chunk that holds them (read_state gives each slot's seq; send it as baseSeq so you do not overwrite a newer change), raise that chunk's "r" by one, write the chunk, and only then write "board" with "rev" raised by one, the new "k", and "done" set to the number of cards in the lane Done. The open board redraws when "rev" rises, after its refresh button is pressed or when its tab is shown again.`,
  ``,
  `Anyone who has the link can read this board. Keep card details free of secrets, passwords, keys and private links.`,
];

const PROMPT = PROMPT_LINES.join("\n");

/**
 * The same prompt for the app's frame (`/_frame/pages/<id>`), where the page may be public or private: it names the page by its id (the frame's address carries it) and its title,
 * which an agent with the owner's key finds with get_artifact or list_artifacts, and says nothing about who can see it. No link, key or secret.
 */
const FRAME_PROMPT = PROMPT_LINES.map((line, n) =>
  n === 0
    ? line.replace(
        `a page at ${ADDRESS_TOKEN} .`,
        `a page in my pages, titled "${PAGE_TITLE_TOKEN}", with the page id ${PAGE_ID_TOKEN} (look it up with get_artifact or list_artifacts, and pass that id as artifactId to the state tools).`,
      )
    : line.startsWith("Anyone who has the link")
      ? `Keep card details free of secrets, passwords, keys and private links.`
      : line,
).join("\n");

// The page's script. It only reads state: it never writes, so it behaves the same whether or not the owner let visitors change data.
// It looks again when the person opens the refresh button, and when the tab comes back to the front; it has no timer.
const SCRIPT = `(function(){
var main=document.querySelector('main'),note=document.getElementById('board-updated'),btn=document.getElementById('board-refresh');
var shown=+main.getAttribute('data-rev')||0,busy=false,gen=0,loaded=false;
${FNV}
function sig(c){return fnv(JSON.stringify([c.i,c.l,c.t,c.k,c.h,c.s,c.d]))}
function el(tag,cls,text){var n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n}
function badges(c){var b=el('div','badges');if(c.t)b.appendChild(el('span','badge outline',c.t));b.appendChild(el('span','badge '+(c.k==='Decision'?'primary':'secondary'),c.k));return b}
function build(c){
 var a=el('article');a.id='card-'+c.i;a.setAttribute('data-sig',sig(c));
 var h=el('h3'),o=el('button','open',c.h);o.type='button';o.setAttribute('popovertarget','card-'+c.i+'-details');h.appendChild(o);a.appendChild(h);
 if(c.s)a.appendChild(el('p',null,c.s));a.appendChild(badges(c));
 var d=el('div','dialog');d.setAttribute('popover','');d.setAttribute('role','dialog');d.id='card-'+c.i+'-details';d.setAttribute('aria-label',c.h);
 var hd=el('div','dhead');hd.appendChild(el('h3',null,c.h));hd.appendChild(badges(c));d.appendChild(hd);
 c.d.forEach(function(s){d.appendChild(el('h4',null,s[0]));
  if(Array.isArray(s[1])){var ol=el('ol');s[1].forEach(function(x){ol.appendChild(el('li',null,x))});d.appendChild(ol)}
  else d.appendChild(el('p',null,s[1]))});
 var f=el('div','dfoot'),x=el('button','close','Close');x.type='button';x.setAttribute('popovertarget',d.id);x.setAttribute('popovertargetaction','hide');f.appendChild(x);d.appendChild(f);a.appendChild(d);return a}
function valid(c){return c&&typeof c==='object'&&typeof c.i==='string'&&/^[a-z0-9-]+$/.test(c.i)&&typeof c.l==='string'&&typeof c.o==='number'&&typeof c.h==='string'&&typeof c.k==='string'&&Array.isArray(c.d)&&c.d.every(function(s){return Array.isArray(s)&&typeof s[0]==='string'&&(typeof s[1]==='string'||(Array.isArray(s[1])&&s[1].every(function(y){return typeof y==='string'})))})}
function val(slot){var v=slot&&slot.value;if(typeof v==='string'){try{v=JSON.parse(v)}catch(e){return null}}return v}
function stamp(iso){note.className='upd';var t=new Date(iso);if(isNaN(t)){note.textContent='Updated';return}var now=new Date(),hm=t.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});
 note.textContent='Updated '+(t.toDateString()===now.toDateString()?hm:t.toLocaleDateString([],{month:'short',day:'numeric'})+', '+hm)}
function draw(cards,at,done){
 var open=null;try{open=document.querySelector('[popover]:popover-open')}catch(e){}var openId=open&&open.id,by={};
 cards.forEach(function(c){(by[c.l]=by[c.l]||[]).push(c)});
 document.querySelectorAll('section.col').forEach(function(sec){
  var box=sec.querySelector('.cards'),list=(by[sec.id]||[]).sort(function(a,b){return a.o-b.o||(a.i<b.i?-1:1)});
  var have={};box.querySelectorAll(':scope>article').forEach(function(a){have[a.id]=a});
  var nodes=list.map(function(c){var a=have['card-'+c.i];return a&&a.getAttribute('data-sig')===sig(c)?a:build(c)});
  var total=(sec.id==='done'&&typeof done==='number'&&done>=list.length)?done:list.length;
  if(!nodes.length){nodes=[box.querySelector('.empty')||el('p','empty','Nothing here right now.')]}
  if(sec.id==='done'&&total>list.length){var more=box.querySelector('.more')||el('p','more');more.textContent=(total-list.length)+' earlier ones: ask your agent';nodes.push(more)}
  var cur=Array.prototype.slice.call(box.children),same=cur.length===nodes.length&&nodes.every(function(n,i){return n===cur[i]});
  if(!same){var top=sec.scrollTop;box.replaceChildren.apply(box,nodes);sec.scrollTop=top}
  sec.querySelector('.n').textContent=total;
  var li=document.querySelector('.counts li[data-lane="'+sec.id+'"] b');if(li)li.textContent=total});
 if(openId){var again=document.getElementById(openId);if(again&&!again.matches(':popover-open')){try{again.showPopover()}catch(e){}}}
 stamp(at)}
function ack(){note.classList.remove('ack');void note.offsetWidth;note.classList.add('ack')}
// On a public address (under /a/, or a short name on a connected domain, one path part, T-0246) the page's own address is what the prompt shows; inside the app's page view the same fetch below is answered by the app (T-0157). A chat's preview (srcdoc) is neither.
var pub=location.pathname.indexOf('/a/')===0||(/^https?:$/.test(location.protocol)&&/^\\/[a-z0-9-]+$/.test(location.pathname));
function check(manual){
 if(busy||(!manual&&document.visibilityState!=='visible'))return;busy=true;var my=gen;
 if(manual){btn.disabled=true;btn.classList.add('spin')}
 fetch(new URL('/s/'+location.pathname.split('/').pop(),location.href),{cache:'no-store'}).then(function(r){if(!r.ok)throw 0;return r.json()}).then(function(j){
  var s=j&&j.slots,idx=s&&val(s.board);
  if(!idx||typeof idx.rev!=='number'||!Array.isArray(idx.k))throw 0;
  if(my!==gen)return;
  // The time shown is the server's stamp of the index slot when it has one; the at the agent writes inside the index is only the fallback.
  var at=(s.board&&s.board.at)||idx.at;
  if(idx.rev<=shown&&loaded){stamp(at);if(manual)ack();return}
  var cards=[];
  for(var n=0;n<idx.k.length;n++){var k=idx.k[n],ch=val(s[k[0]]);
   if(!ch||!Array.isArray(ch.c)||typeof ch.r!=='number')throw 0;
   // A reader between an agent's two writes (chunk, then index) sees a chunk newer than the index says: not there yet, so keep what is shown; the next refresh picks it up.
   if(ch.r!==k[1])return;
   ch.c.forEach(function(c){if(valid(c))cards.push(c)})}
  draw(cards,at,idx.done);shown=idx.rev;loaded=true;if(manual)ack()}).catch(function(){if(my!==gen)return;if(manual||!loaded){note.textContent=loaded?'Could not refresh':'Could not load the latest';note.classList.add('bad');if(manual)ack()}}).then(function(){if(my!==gen)return;busy=false;btn.disabled=false;btn.classList.remove('spin')})}
var last=0;
// Returning to the tab starts over: a load still in flight is ignored (its generation is old) and a busy flag that stuck is cleared.
function back(){if(document.visibilityState!=='visible'||Date.now()-last<400)return;last=Date.now();gen++;busy=false;btn.disabled=false;btn.classList.remove('spin');check()}
document.addEventListener('visibilitychange',back);window.addEventListener('focus',back);window.addEventListener('pageshow',back);
btn.hidden=false;btn.addEventListener('click',function(){check(true)});
var pre=document.getElementById('board-prompt'),copy=document.getElementById('board-copy'),help=document.getElementById('board-help');
// On a public address the page's own address is given. In the app's frame (exactly /_frame/pages/<id>) the page is named by its id and says nothing about who can see it. Anywhere else (a chat's preview) there is no address to give.
var fid=/^\\/_frame\\/pages\\/([0-9a-fA-F-]{36})$/.exec(location.pathname);
if(pub){pre.textContent=pre.textContent.split('${ADDRESS_TOKEN}').join(location.origin+location.pathname)}
else if(fid){var say=function(t){pre.textContent=${JSON.stringify(FRAME_PROMPT)}.split('${PAGE_ID_TOKEN}').join(fid[1]).split('${PAGE_TITLE_TOKEN}').join(t)};say('Board');
// The app tells its frame the page's current title (text only, set with textContent, and put in last so it is never read as a token): when the frame has loaded, and again if the page is renamed.
window.addEventListener('message',function(e){if(e.source!==window.parent)return;var d=e.data;if(d&&typeof d==='object'&&typeof d.speckTitle==='string'&&d.speckTitle.length<=500)say(d.speckTitle)})}
else{pre.textContent=pre.textContent.split('${ADDRESS_TOKEN}').join("(paste this page's public link here)")}
// A chat's preview runs the page from srcdoc, so it cannot read its own address; it tells the page which page it shows, once the frame has loaded and again on a reload: {speckPageId, speckTitle}, both plain text. Only from the parent, only an id of the 36-character shape above and a title of at most 500 characters; anything else is ignored. The paste-the-link text stays until then. The title is put in last and set with textContent, as in the frame.
if(!pub&&!fid){window.addEventListener('message',function(e){if(e.source!==window.parent)return;var d=e.data;if(!d||typeof d!=='object'||typeof d.speckPageId!=='string'||!/^[0-9a-fA-F-]{36}$/.test(d.speckPageId)||typeof d.speckTitle!=='string'||d.speckTitle.length>500)return;pre.textContent=${JSON.stringify(FRAME_PROMPT)}.split('${PAGE_ID_TOKEN}').join(d.speckPageId).split('${PAGE_TITLE_TOKEN}').join(d.speckTitle)})}
function pick(){var r=document.createRange();r.selectNodeContents(pre);var g=getSelection();g.removeAllRanges();g.addRange(r)}
// Copy: the clipboard API first; a sandboxed page may be refused it, so then the block is selected and the browser's own copy command runs in the same click. If that fails too the selection stays for the person to copy.
function legacy(){pick();var ok=false;try{ok=document.execCommand('copy')}catch(e){}copy.textContent=ok?'Copied':'Selected: copy it'}
copy.addEventListener('click',function(){var t=pre.textContent,w=null;
 try{w=navigator.clipboard&&navigator.clipboard.writeText?navigator.clipboard.writeText(t):null}catch(e){}
 if(!w){legacy();return}
 w.then(function(){copy.textContent='Copied'},legacy)});
help.addEventListener('toggle',function(e){if(e.newState==='closed')copy.textContent='Copy'});
back();
})();`;

const DESCRIPTION = "A board with five lanes: backlog, figuring out, waiting on you, working on and done. Your agent keeps its cards up to date.";

const escapeHtml = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;");

const HELP =
  `<div popover role="dialog" id="board-help" class="dialog" aria-label="How it works"><div class="dhead"><h3>How it works</h3></div>` +
  `<p>Paste this into your agent so it knows how to work with this board.</p>` +
  `<pre id="board-prompt" class="prompt" tabindex="0">${escapeHtml(PROMPT)}</pre>` +
  `<div class="dfoot"><button type="button" id="board-copy" class="close">Copy</button><button type="button" class="close" popovertarget="board-help" popovertargetaction="hide">Close</button></div></div>`;

const REFRESH =
  `<button type="button" id="board-refresh" class="refresh" aria-label="Refresh" title="Refresh" hidden><svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12a9 9 0 1 1-2.64-6.36"/><path d="M21 3v6h-6"/></svg></button>`;

function pageHtml(): string {
  const shownDone = EXAMPLES.filter((c) => c.l === "done").slice(-SHOWN_DONE);
  const countOf = (id: string) => (id === "done" ? shownDone.length : EXAMPLES.filter((c) => c.l === id).length);
  const counts = LANES.map(([id, name]) => `<li data-lane="${id}">${name} <b>${countOf(id)}</b></li>`).join("");
  const lanes = LANES.map(([id, name, accent]) => {
    const cards = (id === "done" ? shownDone : EXAMPLES.filter((c) => c.l === id)).sort((a, b) => a.o - b.o);
    return (
      `<section id="${id}" class="col ${accent}"><details open><summary><span class="dot"></span><h2>${name}</h2><span class="n">${countOf(id)}</span></summary><div class="cards">\n` +
      `${cards.length ? cards.map(cardHtml).join("\n") : '<p class="empty">Nothing here right now.</p>'}\n</div></details></section>`
    );
  }).join("\n");
  return (
    `<!DOCTYPE html>\n<html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">\n<title>Board</title>\n` +
    `<meta name="description" content="${DESCRIPTION}">\n<meta property="og:title" content="Board">\n<meta property="og:description" content="${DESCRIPTION}">\n` +
    `<style>\n${CSS}</style></head><body>\n` +
    `<header id="board-header"><h1>Board</h1><div class="updwrap"><p class="upd" id="board-updated">Loading latest…</p>${REFRESH}</div><button type="button" class="help" popovertarget="board-help">How it works</button><ul class="counts" aria-label="Cards per column">${counts}</ul></header>\n` +
    `<main tabindex="0" aria-label="Board lanes, scroll sideways" data-rev="1">\n${lanes}\n</main>\n${HELP}\n<script>\n${SCRIPT}\n</script></body></html>`
  );
}

/** The slots a new copy starts with: the chunk first, the index last, so a board that reads in between sees no half-written index. */
function slotsAt(at: string): { key: string; value: unknown }[] {
  const shownDone = EXAMPLES.filter((c) => c.l === "done");
  return [
    { key: "c1", value: { r: 1, c: EXAMPLES } },
    { key: "board", value: { rev: 1, at, done: shownDone.length, k: [["c1", 1]] } },
  ];
}

export const BOARD_TEMPLATE: Template = {
  id: "board",
  version: 2,
  title: "Board",
  description: "Five lanes for work in progress: backlog, figuring out, waiting on you, working on and done. Its cards are the page's saved data, so your agent can keep them up to date.",
  category: "Planning",
  html: pageHtml(),
  slotsAt,
};
