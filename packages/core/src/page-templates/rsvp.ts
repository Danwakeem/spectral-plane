// An event with a way to answer (T-0240). Answers are page state: four slots, each a list of {n: name, a: "yes"|"maybe"|"no", g: others brought}, which the
// page's owner's agent creates (a visitor can't make a slot). A page that is not public with visitors' changes on shows the event and says why there is no form.
import { anchor, bullets, card, clock, esc, longDate, page, prose } from "./html";
import { date, flag, link, list, object, paragraphs, text, time } from "./schema";
import type { PageTemplate } from "./template";

interface Rsvp {
  title: string;
  date: string;
  time?: string;
  endTime?: string;
  place?: string;
  host?: string;
  details?: string;
  bring?: string[];
  replyBy?: string;
  moreLink?: string;
  askGuests?: boolean;
}

export const RSVP_SLOTS = ["rsvp1", "rsvp2", "rsvp3", "rsvp4"] as const;

export const CLOSED_WORDS =
  "Answers are not being collected here. If this is your page: answering needs it to be public, with “Anyone with the link can change its data” turned on.";

// Fixed; reads nothing from the data. No timer: it loads once, and again after an answer is saved. Every saved word is drawn with textContent.
const SCRIPT = `(function(){
var SLOTS=${JSON.stringify(RSVP_SLOTS)},WORDS={yes:'Going',maybe:'Maybe',no:'Can’t go'};
var address=new URL('/s/'+location.pathname.split('/').pop(),location.href);
var status=document.getElementById('rsvp-status'),form=document.getElementById('rsvp-form'),people=document.getElementById('rsvp-people'),count=document.getElementById('rsvp-count'),send=document.getElementById('rsvp-send');
function entries(slot){return slot&&Array.isArray(slot.value)?slot.value.filter(function(e){return e&&typeof e.n==='string'&&Object.prototype.hasOwnProperty.call(WORDS,e.a)}):[]}
function read(){return fetch(address,{cache:'no-store'}).then(function(r){if(!r.ok)throw 0;return r.json()})}
var signin=document.getElementById('rsvp-signin'),path=location.pathname.split('/'),linkId=path.length===3&&path[1]==='a'&&path[2];
if(linkId)signin.firstChild.href='https://app.speck.page/open/'+linkId;
function draw(state){
 var all=[];SLOTS.forEach(function(k){all=all.concat(entries(state.slots[k]))});
 people.replaceChildren.apply(people,all.map(function(e){var li=document.createElement('li'),b=document.createElement('strong'),g=e.g>0&&e.a!=='no'?' +'+Math.floor(e.g):'';b.textContent=e.n;li.appendChild(b);li.appendChild(document.createTextNode(' · '+WORDS[e.a]+g));return li}));
 var going=all.reduce(function(n,e){return e.a==='yes'?n+1+(e.g>0?Math.floor(e.g):0):n},0);
 count.textContent=all.length?going+' going':'No answers yet.';
 var ready=SLOTS.some(function(k){return state.slots[k]});
 form.hidden=!(ready&&state.visitorsCanChange);
 signin.hidden=state.visitorsCanChange||!linkId;
 status.textContent=!state.visitorsCanChange?${JSON.stringify(CLOSED_WORDS)}:ready?'Everyone who can open this page can see the answers.':'Answers are not set up on this page yet.'}
function load(){return read().then(draw)}
function save(entry,tries){
 return read().then(function(state){
  var same=function(e){return e.n.toLowerCase()===entry.n.toLowerCase()},target=null,value=null;
  SLOTS.forEach(function(k){if(!target&&entries(state.slots[k]).some(same)){target=k;value=entries(state.slots[k]).map(function(e){return same(e)?entry:e})}});
  SLOTS.forEach(function(k){if(target||!state.slots[k])return;var next=entries(state.slots[k]).concat([entry]);if(new TextEncoder().encode(JSON.stringify(next)).length<=2048){target=k;value=next}});
  if(!target)throw 'full';
  return fetch(address,{method:'POST',body:JSON.stringify({key:target,value:value,baseSeq:state.slots[target].seq})}).then(function(r){
   if(r.status===409&&tries>0)return save(entry,tries-1);if(!r.ok)throw 0})})}
send.addEventListener('click',function(){
 var name=document.getElementById('rsvp-name').value.trim(),choice=document.querySelector('input[name="answer"]:checked'),others=document.getElementById('rsvp-guests');
 if(!name||!choice){status.textContent='Write your name and pick an answer.';return}
 var entry={n:name.slice(0,40),a:choice.value};
 if(others){var g=Math.min(9,Math.max(0,Math.floor(+others.value||0)));if(g)entry.g=g}
 send.disabled=true;
 save(entry,3).then(function(){return load().then(function(){status.textContent='Saved. Thank you!'})}).catch(function(e){status.textContent=e==='full'?'The answer list is full. Tell the host directly.':'That did not save. Try again.'}).then(function(){send.disabled=false})});
load().catch(function(){});
})();`;

const choice = (value: string, label: string) => `<label><input type="radio" name="answer" value="${value}"> ${label}</label>`;

export const RSVP: PageTemplate<Rsvp> = {
  id: "rsvp",
  title: "Event and RSVP",
  useWhen: "Invite people to a party, dinner or meetup: the date, place and details, with a way for them to say whether they are coming.",
  suggestion: "Invite friends to dinner at my place next Saturday at 7, and let them say if they are coming",
  schema: object(
    {
      title: text(100, { description: "The name of the event" }),
      date: date(),
      time: time(),
      endTime: time(),
      place: text(150),
      host: text(60, { description: "Who is inviting" }),
      details: paragraphs(1000, { description: "A few sentences about the event" }),
      bring: list(text(80), 0, 12, { description: "Things to bring" }),
      replyBy: date({ description: "Answer by this day, YYYY-MM-DD" }),
      moreLink: link({ description: "A map or more information: an https: or mailto: address" }),
      askGuests: flag({ description: "Ask how many others each person brings" }),
    },
    ["title", "date"],
  ),
  example: {
    title: "Mara's 30th birthday",
    date: "2027-03-13",
    time: "18:30",
    place: "The Garden Room, 12 Elm Street",
    host: "Sam",
    details: "Dinner, cake and some terrible karaoke.\n\nCome as you are.",
    bring: ["A song you can't resist", "Something to drink"],
    replyBy: "2027-03-06",
    moreLink: "https://www.openstreetmap.org/",
    askGuests: true,
  },
  check: (d) => (d.endTime && !d.time ? ["endTime: give a start time too"] : []),
  slots: () => RSVP_SLOTS.map((key) => ({ key, value: [] })),
  render(d) {
    const when = `${longDate(d.date)}${d.time ? `, ${clock(d.time)}${d.endTime ? ` to ${clock(d.endTime)}` : ""}` : ""}`;
    const facts = [["When", esc(when)], d.place ? ["Where", esc(d.place)] : null, d.host ? ["Host", esc(d.host)] : null, d.moreLink ? ["More", anchor(d.moreLink)] : null]
      .filter((row): row is string[] => row !== null)
      .map(([k, v]) => `<dt>${k}</dt><dd>${v}</dd>`)
      .join("");
    const about = `<section id="event-details" data-look="card"><dl class="facts">${facts}</dl>${d.details ? prose(d.details) : ""}</section>`;
    const bring = d.bring ? card("bring", "Please bring", bullets(d.bring)) : "";
    const form =
      `<div id="rsvp-form" hidden><p><label for="rsvp-name">Your name</label><input id="rsvp-name" maxlength="40" autocomplete="name"></p>` +
      `<fieldset><legend>Are you coming?</legend>${choice("yes", "Going")}${choice("maybe", "Maybe")}${choice("no", "Can’t go")}</fieldset>` +
      (d.askGuests ? `<p><label for="rsvp-guests">How many others are you bringing?</label><input id="rsvp-guests" type="number" min="0" max="9" value="0" inputmode="numeric"></p>` : "") +
      `<p><button type="button" id="rsvp-send">Send answer</button></p></div>`;
    const answers = card(
      "answers",
      "RSVP",
      (d.replyBy ? `<p><strong>Please answer by ${esc(longDate(d.replyBy))}.</strong></p>` : "") +
        `<p id="rsvp-status" class="muted" role="status">${esc(CLOSED_WORDS)}</p><p id="rsvp-signin" hidden><a target="_top">If you can edit this page, open it in Spectral Plane</a></p>${form}<p id="rsvp-count"></p><ul id="rsvp-people" class="rows"></ul>`,
    );
    return page({
      art: "rsvp",
      title: d.title,
      description: `${when}${d.place ? ` · ${d.place}` : ""}`,
      body: [about, bring, answers].join("\n"),
      style: ".facts{margin:0}.facts dd{color:var(--foreground)}.facts dd:last-child{margin-bottom:.5rem}",
      script: SCRIPT,
    });
  },
};
