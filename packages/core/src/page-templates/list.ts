// A checklist or ranked list (T-0240), with optional group headings. A checklist is ticked on the page (T-0252): each item has a slot of its own, named by
// the item's id, holding {done}. So two people who tick different items never conflict, a value is a few bytes, 60 items stay under the 100 slots of a page,
// and a tick stays with its item when a revision moves it, as long as the item keeps its id. The id is made from the first Latin letters and digits of its
// words, so items in other scripts, with a long common beginning or with the same words are numbered by position, and a tick can then move to another item.
// A ranked list has nothing to tick and saves nothing. With no slot the page shows the maker's ticks.
import { anchor, esc, ids, page, prose } from "./html";
import { flag, link, list, object, oneOf, paragraphs, text } from "./schema";
import type { PageTemplate } from "./template";

interface List {
  title: string;
  intro?: string;
  kind?: "checklist" | "ranked";
  items: { text: string; group?: string; note?: string; done?: boolean; link?: string }[];
}

// Fixed; reads nothing from the data. No timer: it loads once, and reads again when the saves asked for are done. Saves go one after another.
const SCRIPT = `(function(){
var address=new URL('/s/'+location.pathname.split('/').pop(),location.href);
var rows=Array.prototype.slice.call(document.querySelectorAll('#content li[id]'));
var view=document.getElementById('list-view'),status=document.getElementById('list-status'),count=document.getElementById('list-count'),bar=document.querySelector('#intro progress');
var path=location.pathname.split('/'),linkId=path.length===3&&path[1]==='a'&&path[2];
if(linkId){view.lastChild.href='https://app.speck.page/open/'+linkId;view.lastChild.hidden=false}
var boxes={},pending=0,queue=Promise.resolve();
function read(){return fetch(address,{cache:'no-store'}).then(function(r){if(!r.ok)throw 0;return r.json()})}
function saved(slot){return!!(slot&&slot.value&&slot.value.done===true)}
function total(){var n=rows.filter(function(li){return li.className==='done'}).length;count.textContent=n+' of '+rows.length+' done';bar.value=n}
function tick(li,done){li.className=done?'done':'open';boxes[li.id].checked=done;total()}
function make(li){
 var box=document.createElement('input'),wrap=document.createElement('span'),name=li.querySelector('strong'),text=document.createElement('label'),mark=li.querySelector('.tick');
 box.type='checkbox';box.id=li.id+'--box';boxes[li.id]=box;
 wrap.className='box';mark.removeAttribute('role');mark.removeAttribute('aria-label');mark.setAttribute('aria-hidden','true');
 mark.replaceWith(wrap);wrap.appendChild(box);wrap.appendChild(mark);
 text.htmlFor=box.id;name.replaceWith(text);text.appendChild(name);
 box.addEventListener('change',function(){
  var done=box.checked;tick(li,done);pending++;
  queue=queue.then(function(){return save(li.id,done,3)}).then(function(){status.textContent=''},function(){tick(li,!done);status.textContent='That did not save. Try again.'})
   .then(function(){if(!--pending)return load()}).catch(function(){})});
 return box}
function draw(state){
 var any=false;
 rows.forEach(function(li){var slot=state.slots[li.id];if(!slot)return;any=true;var box=boxes[li.id]||make(li);box.disabled=!state.visitorsCanChange;tick(li,saved(slot))});
 view.hidden=!any||state.visitorsCanChange}
function load(){return read().then(function(state){if(!pending)draw(state)})}
function save(key,done,tries){
 return read().then(function(state){
  var slot=state.slots[key];if(!slot)throw 0;if(saved(slot)===done)return;
  return fetch(address,{method:'POST',body:JSON.stringify({key:key,value:{done:done},baseSeq:slot.seq})}).then(function(r){
   if(r.status===409&&tries>0)return save(key,done,tries-1);if(!r.ok)throw 0})})}
load().catch(function(){});
})();`;

// The box drawn is the same `.tick` as on a page with nothing saved; the real checkbox lies over it, unseen, and gives it its focus ring.
const TICKABLE =
  ".box{position:relative;flex:none;display:flex;margin:0}.box input{position:absolute;z-index:1;top:-.5rem;left:-.5rem;width:calc(100% + 1rem);height:calc(100% + 1rem);margin:0;opacity:0;cursor:pointer}" +
  ".box input:disabled{cursor:default}.box input:focus-visible+.tick{outline:2px solid var(--tint);outline-offset:2px}.rows label{margin:0;font:inherit;min-height:0}.rows div>label{display:block;cursor:pointer}";

/** The items by group, in the order drawn, each group and each tickable item with its id. The groups take theirs first: they are what they were before items had any. */
function parts(d: List) {
  const ranked = d.kind === "ranked";
  const id = ids(ranked ? [] : ["list-count", "list-view", "list-status"]);
  const groups = new Map<string, List["items"]>();
  for (const item of d.items) groups.set(item.group ?? "", [...(groups.get(item.group ?? "") ?? []), item]);
  const named = [...groups].map(([group, items]) => ({ group, items, id: id(group || "items", "group") }));
  return named.map((part) => ({ ...part, items: part.items.map((item) => ({ ...item, key: ranked ? undefined : id(`item ${item.text}`, "item") })) }));
}

export const LIST: PageTemplate<List> = {
  id: "list",
  title: "List",
  useWhen: "A checklist, packing list, menu or ranked list of favourites, optionally in groups.",
  suggestion: "A packing list for a weekend camping trip",
  schema: object(
    {
      title: text(100),
      intro: paragraphs(400),
      kind: oneOf(["checklist", "ranked"], { description: 'Default "checklist"' }),
      items: list(
        object(
          {
            text: text(150),
            group: text(60, { description: "Items with the same group are shown together under it" }),
            note: text(200),
            done: flag({ description: "Already ticked off (checklist only)" }),
            link: link(),
          },
          ["text"],
        ),
        1,
        60,
      ),
    },
    ["title", "items"],
  ),
  example: {
    title: "Camping checklist",
    intro: "For two nights.",
    kind: "checklist",
    items: [
      { text: "Tent and pegs", group: "Sleeping", done: true },
      { text: "Sleeping bags", group: "Sleeping" },
      { text: "Stove and gas", group: "Cooking", note: "Check the gas is not empty." },
      { text: "Coffee", group: "Cooking" },
      { text: "Site booking", group: "Before you go", link: "https://example.com/booking", done: true },
    ],
  },
  slots: (d) => parts(d).flatMap(({ items }) => items.flatMap((i) => (i.key === undefined ? [] : [{ key: i.key, value: { done: i.done === true } }]))),
  render(d) {
    const ranked = d.kind === "ranked";
    let rank = 0;
    const sections = parts(d).map(({ group, items, id }) => {
      const rows = items
        .map((i) => {
          const mark = ranked ? `<span class="mark">${++rank}.</span>` : `<span class="tick" role="img" aria-label="${i.done ? "Done" : "Not done"}"></span>`;
          return `<li${i.key === undefined ? "" : ` id="${i.key}"`} class="${!ranked && i.done ? "done" : "open"}">${mark}<div><strong>${esc(i.text)}</strong>${i.note ? `<small class="muted">${esc(i.note)}</small>` : ""}${i.link ? `<small>${anchor(i.link)}</small>` : ""}</div></li>`;
        })
        .join("");
      return `<section id="${id}" data-look="card">${group ? `<h2>${esc(group)}</h2>` : ""}<ul class="rows">${rows}</ul></section>`;
    });
    const done = d.items.filter((i) => i.done).length;
    return page({
      art: "list",
      title: d.title,
      description: d.intro ?? `A list of ${d.items.length} items.`,
      lead: (d.intro ? prose(d.intro) : "") + (ranked
          ? ""
          : `<p id="list-count" class="muted">${done} of ${d.items.length} done</p><progress max="${d.items.length}" value="${done}"></progress>` +
            `<p id="list-view" class="muted" hidden>View only. <a target="_top" hidden>If you can edit this page, open it in Spectral Plane</a></p><p id="list-status" class="muted" role="status"></p>`),
      body: sections.join("\n"),
      style: ".rows>li>div{min-width:0}.rows>li{display:flex;gap:.75rem;align-items:flex-start}.mark{font-family:var(--look-font-mono);min-width:1.75rem;font-size:1.25rem;line-height:1.3;color:var(--tint)}.tick{box-sizing:border-box;flex:none;width:1.4375rem;height:1.4375rem;margin-top:.09375rem;border:2px solid var(--muted-foreground);border-radius:.3rem;position:relative;print-color-adjust:exact}li.done .tick{background:var(--tint);border-color:var(--tint)}li.done .tick::after{content:\"\";position:absolute;left:.375rem;top:.125rem;width:.375rem;height:.75rem;border:solid var(--background);border-width:0 3px 3px 0;transform:rotate(45deg)}li.done strong{text-decoration:line-through;font-weight:400;color:var(--muted-foreground)}" + (ranked ? "" : TICKABLE),
      ...(ranked ? {} : { script: SCRIPT }),
    });
  },
};
