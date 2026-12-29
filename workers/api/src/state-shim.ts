// The page's saved data, inside the app's frame (T-0157) and the chat view's (T-0279): a script that answers the page's own `fetch` of a state address (path /s/<anything>, GET, HEAD or POST,
// whatever host it names) with a message to the app, and waits for the answer as a Promise the `message` event resolves: no timer. Any other fetch is the page's own
// `fetch` as before, which the frame's policy blocks. Only the window that framed the page (`window.parent`: the app, or the chat view) is believed; the message carries the method and the body text
// the page wrote, and nothing is ever put into the frame but the status and the text /s/ would answer. Added to the frame document only; in the chat view a POST is refused.
export const STATE_SHIM =
  "<script>(function(){var real=window.fetch,wait=new Map(),next=0;" +
  "window.addEventListener('message',function(e){if(e.source!==window.parent)return;var d=e.data;if(!d||typeof d!=='object'||!d.speckState)return;" +
  "var a=d.speckState,done=wait.get(a.id);if(!done)return;wait.delete(a.id);done(a)});" +
  "window.fetch=function(input,init){var req,url;try{req=new Request(input,init);url=new URL(req.url)}catch(e){return real.apply(this,arguments)}" +
  "var m=req.method,self=this,args=arguments;if(!/^\\/s\\/[^\\/]+$/.test(url.pathname)||(m!=='GET'&&m!=='HEAD'&&m!=='POST'))return real.apply(self,args);" +
  "return(m==='POST'?req.text():Promise.resolve(null)).then(function(body){return new Promise(function(resolve){var id=++next;wait.set(id,resolve);" +
  "window.parent.postMessage({speckState:{id:id,method:m,body:body}},'*')})}).then(function(a){" +
  "return new Response(m==='HEAD'||typeof a.body!=='string'?null:a.body,{status:a.status,headers:{'Content-Type':'application/json'}})})}})()</script>";

// For the chat view's frame only (T-0279), before STATE_SHIM. That frame is `about:srcdoc`, so `new URL("/s/…", location.href)`, which our own
// example and templates use, throws before `fetch` is reached; so does `location.origin` ("null") as the base. Such a state address, and nothing
// else, is then resolved against the viewer's own base. Every other call to URL is the browser's own, its refusals included.
export const srcdocStateUrl = (viewBase: string): string =>
  "<script>(function(){window.URL=new Proxy(window.URL,{construct:function(real,a,as){try{return Reflect.construct(real,a,as)}catch(e){" +
  "if(!/^\\/s\\/[^\\/]+$/.test(a[0])||!/^(about:|null$)/.test(a[1]))throw e;return Reflect.construct(real,[a[0]," +
  JSON.stringify(viewBase) +
  "],as)}}})})()</script>";
