// node mkstate.js           -> plan: out/<slot>.json for each slot to write, out/plan.json, out/snapshot.json
// node mkstate.js --commit  -> after set_state calls succeeded: remember what was pushed
const fs=require('fs');const {cols,archive,SHOWN,DONE,allCards,sigOf}=require('./card.js');
const LIMIT=2048,BUDGET=1900,SLOTS=100;
const bytes=s=>Buffer.byteLength(s);
fs.mkdirSync('out',{recursive:true});
if(process.argv.includes('--commit')){
  if(!fs.existsSync('out/manifest.next.json')){console.log('nothing to commit');process.exit(1)}
  fs.copyFileSync('out/manifest.next.json','manifest.json');console.log('committed');process.exit(0);
}
const man=fs.existsSync('manifest.json')?JSON.parse(fs.readFileSync('manifest.json','utf8')):{rev:0,assign:{},o:{},pushed:{}};
const cards=new Map();for(const {card} of allCards())cards.set(card.i,card);
// order keys: keep existing keys while they stay increasing within a lane, else take a midpoint
const o={};
for(const lane of [...cols,[DONE[0],'Done','a-done',archive.slice(0,SHOWN)]]){
  const ids=lane[3].map(t=>t[0]);let prev=0;
  if(lane[0]==='done'){ids.forEach((id,n)=>{o[id]=(n+1)*1000});continue}
  ids.forEach((id,n)=>{
    let cur=man.o[id];
    if(!(cur>prev)){ // find next kept key
      let next=null;for(let j=n+1;j<ids.length;j++){const x=man.o[ids[j]];if(x>prev){next=x;break}}
      cur=next===null?prev+1000:Math.round(((prev+next)/2)*1000)/1000;
      if(next!==null&&!(cur>prev&&cur<next))throw new Error('order keys exhausted; reset manifest.o');
    }
    o[id]=cur;prev=cur;
  });
}
// sticky chunk assignment
const size=(list)=>bytes(JSON.stringify({r:999,c:list}));
const assign={};const chunks={};
for(const [id,k] of Object.entries(man.assign))if(cards.has(id)){assign[id]=k;(chunks[k]=chunks[k]||[]).push(id)}
const objOf=id=>({...cards.get(id)});
const withO=id=>{const c=cards.get(id);return {i:c.i,l:c.l,o:o[id],t:c.t,k:c.k,h:c.h,s:c.s,d:c.d}};
const fits=(k,extra)=>size([...(chunks[k]||[]).map(withO),...(extra?[withO(extra)]:[])])<=BUDGET;
for(const k of Object.keys(chunks))while(!fits(k)){const id=chunks[k].pop();delete assign[id]}
for(const id of cards.keys()){
  if(assign[id])continue;
  if(size([withO(id)])>BUDGET)throw new Error('card too large for a slot: '+id+' '+size([withO(id)]));
  let k=Object.keys(chunks).sort((a,b)=>+a.slice(1)-+b.slice(1)).find(k=>fits(k,id));
  if(!k){let n=1;while(chunks['c'+n]||man.pushed['c'+n])n++;
    // reuse an emptied chunk key if one is free
    k='c'+n;}
  (chunks[k]=chunks[k]||[]).push(id);assign[id]=k;
}
const next={rev:man.rev,assign,o,pushed:{...man.pushed}};
const writes={};const idxChunks=[];let changed=false;
for(const k of Object.keys(chunks).sort((a,b)=>+a.slice(1)-+b.slice(1))){
  const list=chunks[k].sort((a,b)=>o[a]-o[b]||(a<b?-1:1)).map(withO);
  const body=JSON.stringify(list);const prev=man.pushed[k];
  let r=prev?prev.r:1;
  if(!prev||prev.body!==body){r=prev?prev.r+1:1;writes[k]={r,c:list};changed=true}
  next.pushed[k]={r,body};idxChunks.push([k,r]);
}
const removes=[];
for(const k of Object.keys(man.pushed))if(!chunks[k]){removes.push(k);delete next.pushed[k];changed=true}
const prevIdx=man.idx||null;
const done=archive.length;
if(JSON.stringify(prevIdx&&prevIdx.k)!==JSON.stringify(idxChunks)||(prevIdx&&prevIdx.done)!==done)changed=true;
let idx=prevIdx;
if(changed||!prevIdx){next.rev=man.rev+1;idx={rev:next.rev,at:new Date().toISOString(),done,k:idxChunks};writes.board=idx;}
next.idx=idx;
if(Object.keys(chunks).length+1>SLOTS)throw new Error('too many slots');
// clean out/
for(const f of fs.readdirSync('out'))fs.unlinkSync('out/'+f);
const plan=[];
for(const [k,v] of Object.entries(writes)){const s=JSON.stringify(v);if(bytes(s)>LIMIT)throw new Error(k+' over limit');fs.writeFileSync('out/'+k+'.json',s);plan.push({slot:k,bytes:bytes(s)});}
for(const k of removes)plan.push({slot:k,remove:true});
// order: chunks first, board last
plan.sort((a,b)=>(a.slot==='board')-(b.slot==='board'));
fs.writeFileSync('out/plan.json',JSON.stringify(plan,null,1));
fs.writeFileSync('out/manifest.next.json',JSON.stringify(next));
// snapshot for the generator
const snap={rev:idx.rev,at:idx.at,done:idx.done,cards:[...cards.keys()].map(id=>withO(id))};
fs.writeFileSync('out/snapshot.json',JSON.stringify(snap));
const all=Object.entries(next.pushed).map(([k,v])=>[k,bytes(JSON.stringify({r:v.r,c:JSON.parse(v.body)}))]);
console.log('rev',idx.rev,'cards',cards.size,'chunks',all.length,'sizes',all.map(a=>a.join(':')).join(' '),'max',Math.max(...all.map(a=>a[1])),'limit',LIMIT);
console.log('writes (in this order):',plan.map(p=>p.slot+(p.remove?'(remove)':'('+p.bytes+'B)')).join(' ')||'none');
