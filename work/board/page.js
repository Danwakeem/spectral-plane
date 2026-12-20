(function(){
var main=document.querySelector('main'),note=document.getElementById('board-updated'),btn=document.getElementById('board-refresh');
var shown=+main.getAttribute('data-rev')||0,timer=0,busy=false,gen=0,loaded=false;
FNV_HERE
function sig(c){return fnv(JSON.stringify([c.i,c.l,c.t,c.k,c.h,c.s,c.d]))}
function el(tag,cls,text){var n=document.createElement(tag);if(cls)n.className=cls;if(text!=null)n.textContent=text;return n}
function badges(c){var b=el('div','badges');if(c.t)b.appendChild(el('span','badge outline',c.t));b.appendChild(el('span','badge '+(c.k==='Decision'?'primary':'secondary'),c.k));return b}
function build(c){
 var a=el('article');a.id='card-'+c.i;a.setAttribute('data-sig',sig(c));
 var h=el('h3'),o=el('button','open',c.h);o.type='button';o.setAttribute('popovertarget','card-'+c.i+'-details');h.appendChild(o);a.appendChild(h);
 if(c.s)a.appendChild(el('p',null,c.s));a.appendChild(badges(c));
 var d=el('div','dialog');d.setAttribute('popover','');d.id='card-'+c.i+'-details';d.setAttribute('aria-label',c.h);
 var hd=el('div','dhead');hd.appendChild(el('h3',null,c.h));hd.appendChild(badges(c));d.appendChild(hd);
 c.d.forEach(function(s){d.appendChild(el('h4',null,s[0]));
  if(Array.isArray(s[1])){var ol=el('ol');s[1].forEach(function(x){ol.appendChild(el('li',null,x))});d.appendChild(ol)}
  else d.appendChild(el('p',null,s[1]))});
 var f=el('div','dfoot'),x=el('button','close','Close');x.type='button';x.setAttribute('popovertarget',d.id);x.setAttribute('popovertargetaction','hide');f.appendChild(x);d.appendChild(f);a.appendChild(d);return a}
function valid(c){return c&&typeof c==='object'&&typeof c.i==='string'&&/^[a-z0-9-]+$/.test(c.i)&&typeof c.l==='string'&&typeof c.o==='number'&&typeof c.h==='string'&&typeof c.k==='string'&&Array.isArray(c.d)&&c.d.every(function(s){return Array.isArray(s)&&typeof s[0]==='string'&&(typeof s[1]==='string'||(Array.isArray(s[1])&&s[1].every(function(y){return typeof y==='string'})))})}
function val(slot){var v=slot&&slot.value;if(typeof v==='string'){try{v=JSON.parse(v)}catch(e){return null}}return v}
function stamp(iso){var t=new Date(iso);if(isNaN(t))return;note.className='upd';var now=new Date(),hm=t.toLocaleTimeString([],{hour:'2-digit',minute:'2-digit'});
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
  if(sec.id==='done'&&total>list.length){var more=box.querySelector('.more')||el('p','more');more.textContent=(total-list.length)+' earlier ones: ask the executive';nodes.push(more)}
  var cur=Array.prototype.slice.call(box.children),same=cur.length===nodes.length&&nodes.every(function(n,i){return n===cur[i]});
  if(!same){var top=sec.scrollTop;box.replaceChildren.apply(box,nodes);sec.scrollTop=top}
  sec.querySelector('.n').textContent=total;
  var li=document.querySelector('.counts li[data-lane="'+sec.id+'"] b');if(li)li.textContent=total});
 if(openId){var again=document.getElementById(openId);if(again&&!again.matches(':popover-open')){try{again.showPopover()}catch(e){}}}
 stamp(at)}
function ack(){note.classList.remove('ack');void note.offsetWidth;note.classList.add('ack')}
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
   if(!ch||ch.r!==k[1]||!Array.isArray(ch.c))throw 0;
   ch.c.forEach(function(c){if(valid(c))cards.push(c)})}
  draw(cards,at,idx.done);shown=idx.rev;loaded=true;if(manual)ack()}).catch(function(){if(my!==gen)return;if(manual||!loaded){note.textContent=loaded?'Could not refresh':'Could not load the latest';note.classList.add('bad');if(manual)ack()}}).then(function(){if(my!==gen)return;busy=false;btn.disabled=false;btn.classList.remove('spin')})}
var last=0;
function arm(){gen++;busy=false;btn.disabled=false;btn.classList.remove('spin');clearInterval(timer);timer=0;if(document.visibilityState==='visible'){last=Date.now();timer=setInterval(check,30000);check()}}
function back(){if(document.visibilityState!=='visible'||Date.now()-last<400)return;arm()}
document.addEventListener('visibilitychange',function(){if(document.visibilityState==='visible')back();else{clearInterval(timer);timer=0}});
window.addEventListener('focus',back);window.addEventListener('pageshow',back);btn.hidden=false;btn.addEventListener('click',function(){check(true)});
arm();
})();
