const assert=require("node:assert/strict"),fs=require("node:fs"),vm=require("node:vm");
const runtime=fs.readFileSync("extension/youdao-runtime-2.1.4.js","utf8");
const pure=vm.runInNewContext(runtime.replace(/\}\)\(\);\s*$/,"})(null,true);"));
const cfg=pure.normalize({parallel:5,autoScan:false,verify:false});
const folder="/favorite/local/default",start=1000000;
const row=(state,signature,done=0,total=10)=>({key:"book",name:"book",total,done,busy:state==="active"||state==="open",task:{state,signature}});
const job=(override={})=>({book:{name:"book",folder,total:10,done:0,initialDone:0,at:start,progressAt:start,status:"pending",attempts:1,dispatchTask:{state:"ended",signature:"old"},...override}});
let j=job();
pure.reconcile([row("active","active1")],j,start+1000);
pure.reconcile([row("active","active1")],j,start+360000);
assert.equal(pure.expireJobs(j,start+360000,5).length,0,"No success for six minutes is not ending");
assert.equal(j.book.status,"pending");
pure.reconcile([row("ended","all-failed")],j,start+361000);
assert.equal(j.book.status,"pending");
let end=pure.reconcile([row("ended","all-failed")],j,start+364000);
assert.equal(end.ended.length,1);assert.equal(end.ended[0].gain,0);assert.equal(j.book.status,"ended");
assert.equal(pure.retryEligible(row("ended","all-failed"),cfg,j,new Set(),folder),true);
const plan=(now)=>pure.schedulePlan([row("ended","all-failed")],cfg,j,new Set(),new Map(),new Map(),{now,cap:1,batchCount:0,nextAt:0,draining:false,verified:true,lastSearch:0,folder,hidden:false});
assert.equal(plan(start+365000).kind,"retryWait");assert.equal(plan(start+395000).kind,"dispatch");
for(let k=1;k<=6;k++)assert.equal(pure.backoff(k),[30000,60000,120000,240000,300000,300000][k-1]);
assert.equal(pure.retryAllowed({attempts:100},cfg),true);assert.equal(pure.retryAllowed({attempts:3},pure.normalize({unlimitedRetries:false,retries:2})),false);
assert.equal(pure.retryAllowed({attempts:1},pure.normalize({retries:0})),false);
j=job();pure.reconcile([row("ended","old")],j,start+1000);pure.reconcile([row("ended","old")],j,start+10000);assert.equal(j.book.status,"pending","Old ended log is not proof");
pure.reconcile([row("ended","new-all-failed")],j,start+11000);pure.reconcile([row("ended","new-all-failed")],j,start+14000);assert.equal(j.book.status,"ended","New ended log without active sampling");
j=job();pure.reconcile([row("unknown","")],j,start+360000);assert.equal(pure.expireJobs(j,start+360000,5).length,1);
assert.equal(j.book.status,"uncertain");pure.reconcile([row("active","running")],j,start+361000);assert.equal(j.book.status,"pending");
assert.equal(pure.recoveryDecision("rlogs.youdao.com",start,cfg,5,start+30000),"wait");
assert.equal(pure.recoveryDecision("",start+60000,cfg,5,start+30000),"wait");
assert.equal(pure.recoveryDecision("",start+60000,cfg,0,start+30000),"go");
assert.equal(pure.recoveryDecision("未登录",start,cfg,0,0),"pause");
assert.equal(pure.recoveryDecision("",start+60000,cfg,0,start+30000,true),"wait");
assert.equal(pure.recoveryDecision("翻译失败",start,pure.normalize({autoResume:false}),0,0),"pause");
assert.equal(pure.bookTaskStatus("有道翻译 [过期章节] [已结束] 第1次 原文/输出：0/30行").state,"ended");
console.log("Youdao recovery: active stalled, zero-gain ending, stale ending, retry schedule, unlimited/limited retries, unknown state, rate/auth gates passed.");
// Actual cloudPage function, isolated from the rest of the AutoDL fixtures.
const {cloudPage}=require("./extension/autodl.js");
async function hostFixture(mode,variant="valid"){
 const id="abcdef123-abcdef123";let clicks=0,confirmed=0,dialog=null,notice=null,observer=null,footer=null,state=mode==="off"?"运行中":"已关机";
 const labels={on:"开机",off:"关机",release:"释放实例"},label=labels[mode];
 const node=innerText=>({innerText,getClientRects:()=>[{}],getAttribute:()=>null,children:[],querySelectorAll:()=>[]});
 const button=(label,click)=>({...node(label),click});
 const cancel=button("取消",()=>{throw Error("cancel must not be clicked")});
 const mkDialog=(title,body,yesLabel="确 定")=>{
   const head=node(title),yes=button(yesLabel,()=>{
     confirmed++;
     if(variant==="stuck")return;
     if(variant==="double"&&confirmed===1){dialog=mkDialog("最终确认"+label,id+"：再次确认"+label+"？","确认"+label);return;}
     dialog=null;state=mode==="on"?"运行中":mode==="release"?"已释放":"已关机";notice=node(label+"成功");
   });
   const dlg={...node(body),contains:e=>e===yes||e===cancel,querySelectorAll:q=>q.startsWith('button,a,[role="button"]')?[yes,cancel]:q.includes("__title")?[head]:q.startsWith("input:not")&&variant==="required"?[{...node(""),type:"text"}]:[]};
   if(variant==="observerNested"){
     footer={...node("确认 取消"),querySelectorAll:q=>q.startsWith('button,a,[role="button"]')?[yes,cancel]:[]};
     const oldContains=dlg.contains;dlg.contains=e=>e===footer||oldContains(e);yes.parentElement=cancel.parentElement=footer;footer.parentElement=dlg;
   }else yes.parentElement=cancel.parentElement=dlg;
   return dlg;
 };
 const action=button(label,()=>{clicks++});
 const cols=[id,state,"RTX 4090 * 1卡",label].map(node);
 Object.defineProperty(cols[1],"innerText",{get:()=>state});
 const tr={...node(cols.map(x=>x.innerText).join(" ")),querySelectorAll:q=>q===":scope > td"?cols:q==='button,a,[role="button"]'?[action]:[]};
 const table={...node(""),querySelectorAll:q=>q==="thead th"?["实例ID /名称","状态","规格详情","操作"].map(node):q==="tbody tr"?[tr]:[]};
 const ctx={location:{origin:"https://www.autodl.com",pathname:"/console/instance/list"},getComputedStyle:()=>({visibility:"visible"}),document:{querySelectorAll:q=>q==="table"?[table]:q.includes('[role="dialog"]')&&dialog&&variant!=="observerCustom"?(footer?[dialog,footer]:[dialog]):q.startsWith('button,a,[role="button"]')&&dialog&&variant==="observerCustom"?dialog.querySelectorAll(q):q.includes('[role="alert"]')&&notice?[notice]:[]},setTimeout:fn=>fn()};
 if(variant.startsWith("observer")){
   ctx.document.body=node("");ctx.document.addEventListener=()=>{};ctx.document.removeEventListener=()=>{};
   ctx.setTimeout=()=>1;ctx.clearTimeout=()=>{};
   ctx.MutationObserver=class{constructor(fn){this.fn=fn;observer=this;}observe(){}disconnect(){this.disconnected=true;}};
 }
 vm.createContext(ctx);const call=vm.runInContext("("+cloudPage.toString()+")",ctx);
 const row=call("read").rows[0],arg={...row,mode,operationId:"request-1",expiresAt:Date.now()+45000};
 if(variant==="existing")dialog=node("确认"+label);
 if(variant==="oldToast")notice=node(label+"成功");
 const result=await call(mode==="release"?"release":"power",arg);
 if(variant==="existing"){assert.ok(result.error);assert.equal(clicks,0);return}
 assert.equal(result.clicked,true);assert.equal(clicks,1);
 let step=call("hostConfirm",arg);assert.equal(step.confirmation,"waiting");assert.equal(confirmed,0);assert.equal(step.outcome,null);
 const otherMode=mode==="release"?"关机":"释放实例";
 dialog=variant==="simple"||variant==="observerCustom"||variant==="observerSimple"?mkDialog("提示","是否确认关机？关机后释放 GPU 资源。","确认"):
 variant==="warning"?mkDialog("提示","您确定要关闭该实例吗？关机后释放 GPU 资源。","确认"):
 variant==="foreignRequest"||variant==="observerWrong"?mkDialog("关机确认","确定要关机吗？确认释放实例？","确认"):
 mkDialog(variant==="wrong"?otherMode+"确认":label+"确认",(variant==="other"?"abcabc123-defdef123":id)+"：确定要"+label+"吗？"+(variant==="noGPU"?"无卡模式开机":""));
 if(variant.startsWith("observer")){
   assert.ok(observer&&!observer.disconnected);
   observer.fn();
   assert.equal(confirmed,variant==="observerWrong"?0:1,"observes before dashboard poll: "+variant);
   assert.equal(observer.disconnected,true);
 }
 if(variant==="expired"||variant==="resume")ctx.__ntmHostOperation1621.expiresAt=0;
 if(variant==="resume"){assert.equal(call("hostConfirm",arg).confirmation,"manual");assert.equal(confirmed,0);arg.resume=true;arg.resumeUntil=Date.now()+45000;}
 if(variant==="observedThenResume"){assert.equal(call("hostConfirm",{...arg,observeOnly:true}).confirmation,"manual");assert.equal(confirmed,0);}
 step=call("hostConfirm",{...arg,observeOnly:variant==="observe"});
 if(["wrong","other","required","expired","observe","noGPU","foreignRequest","observerWrong"].includes(variant)){
   assert.equal(step.confirmation,"manual",mode+"/"+variant);assert.equal(confirmed,0);return;
 }
 assert.equal(step.confirmation,"confirmed",mode+"/"+variant);assert.equal(confirmed,1);
 step=call("hostConfirm",arg);
 if(variant==="stuck"){assert.equal(step.confirmation,"waiting");assert.equal(confirmed,1);return;}
 if(variant==="double"){assert.equal(step.confirmation,"confirmed",mode+" second step");assert.equal(confirmed,2);step=call("hostConfirm",arg);}
 assert.equal(step.dialogOpen,false);assert.equal(step.outcome,"success");assert.equal(clicks,1);
}
(async()=>{
 for(const mode of ["on","off","release"])for(const variant of ["valid","wrong","other","existing","required","expired","observe","stuck","double","oldToast","resume","observedThenResume"])await hostFixture(mode,variant);
 await hostFixture("on","noGPU");
 for(const variant of ["simple","warning","foreignRequest","observerCustom","observerSimple","observerNested","observerWrong"])await hostFixture("off",variant);
 console.log("AutoDL delayed Chinese confirmation: startup, shutdown, release, two distinct steps, stale dialog, old toast, wrong instance, different action, required input, expiry, explicit resume and non-blocking observation tested.");
})().catch(e=>{console.error(e);process.exitCode=1});
// Dashboard orchestration: a click is not success. Wait for both dialog and terminal state.
(async()=>{
 const source=fs.readFileSync("extension/autodl.js","utf8"),flow=source.slice(source.indexOf("async function powerHost("),source.indexOf("let rentalInProgress="));
 for(const opMode of ["on","off","release"]){
   let dispatch=0,polls=0,detached=0,renders=0;const messages=[],pending=new Map();
   const row={id:"test-instance",name:"test",state:opMode==="off"?"运行中":"已关机",power:{kind:opMode==="off"?"running":"stopped",mode:opMode}};
   const data=(kind,state)=>({kind:"instances",rows:[{...row,state,power:{...row.power,kind}}]});
   const terminal=opMode==="on"?data("running","运行中"):opMode==="off"?data("stopped","已关机"):{kind:"instances",rows:[],empty:true};
   const c={hostPendingReady:Promise.resolve(),hostPending:pending,clearHostPending:id=>pending.delete(id),saveHostPending:async()=>{},hostOperationLabel:m=>({on:"開機",off:"關機",release:"釋放實例"})[m],mode:"instances",busy:false,rentalInProgress:false,pendingPower:new Set(),releaseRequested:new Map(),powerRequested:new Map(),operationLocked:()=>false,reserveOperation:()=>{},confirm:()=>true,status:m=>messages.push(m),lastHostAction:null,hostSource:async()=>2,detachReadTab:async()=>detached++,protectTab:async()=>{},lastHostData:null,lastSource:1,render:()=>renders++,localHostPicker:()=>{},pause:async()=>{},
     call:async(id,action,arg)=>{
       assert.equal(id,2);assert.ok(arg.operationId);
       if(action==="power"||action==="release"){dispatch++;return {clicked:true};}
       assert.equal(action,"hostConfirm");polls++;
       if(polls===1)return {confirmation:"waiting",dialogOpen:true,confirmCount:0,data:data(row.power.kind,row.state)};
       if(polls===2)return {confirmation:"confirmed",dialogOpen:true,confirmCount:1,data:data("pending","处理中")};
       return {confirmation:"confirmed",dialogOpen:false,confirmCount:1,outcome:"success",data:terminal};
     }};
   vm.createContext(c);vm.runInContext(flow,c);await c.performHostOperation(1,row,opMode);
   assert.equal(dispatch,1);assert.equal(polls,3);assert.equal(pending.size,0);assert.equal(c.pendingPower.size,0);assert.equal(detached,2);assert.ok(renders>=1);assert.match(messages.at(-1),/已/);
 }
 console.log("Dashboard host actions: exactly one dispatch, delayed dialog and pending state, then confirmed terminal state for power on/off and release.");
})().catch(e=>{console.error(e);process.exitCode=1});
// Optional real Chromium tests for the actual runtime, with no actual website requests.
if(process.argv.includes("--browser"))(async()=>{
 const {chromium}=require("playwright");const browser=await chromium.launch({executablePath:process.env.CHROMIUM_PATH||"/usr/bin/chromium",headless:true,args:["--no-sandbox"]});
 try{
  const page=await browser.newPage();const errors=[];page.on("pageerror",e=>errors.push(e.message));
  const url="https://n.novelia.cc/favorite/local/default";
  await page.route(url,r=>r.fulfill({contentType:"text/html",body:`<main><article><div>Book A</div><div id="counts">总计 2 / 有道 0 / GPT 0 / Sakura 2</div><button id="update">更新有道</button><section id="log"></section></article></main><div id="toast"></div><script>
  const actual=Date.now,origin=actual();Date.now=()=>origin+(actual()-origin)*35;
  localStorage.setItem('novelia.youdao.pro.v11.settings',JSON.stringify({parallel:1,initial:1,poll:1,gap:1,autoScan:false,verify:false,timeout:1,autoRetry:true,autoResume:true,unlimitedRetries:true}));
  window.clicks=0;const btn=document.querySelector('#update'),log=document.querySelector('#log'),counts=document.querySelector('#counts');
  btn.onclick=()=>{window.clicks++;const n=window.clicks;btn.disabled=true;log.textContent='有道翻译 [过期章节] [处理中] 第'+n+'次 原文/输出：0/2行';
  if(n===1){setTimeout(()=>{document.querySelector('#toast').innerHTML='<div role="alert" data-status="error">无法访问有道rlog，请检查白名单 rlogs.youdao.com</div>'},100);setTimeout(()=>{log.textContent='有道翻译 [过期章节] [已结束] 第1次 原文/输出：0/2行';btn.disabled=false;window.firstEnded=true;},1800)}
  else{if(!window.firstEnded)throw Error('Duplicate dispatch before end');setTimeout(()=>{counts.textContent='总计 2 / 有道 2 / GPT 0 / Sakura 2';log.textContent='有道翻译 [过期章节] [已结束] 第2次 原文/输出：2/2行';btn.disabled=false},1200)}};</script>`}));
  await page.goto(url);await page.addScriptTag({content:runtime});
  await page.locator("#novelia-youdao-pro").getByRole("button",{name:"開始／繼續"}).click();
  await page.waitForFunction(()=>window.clicks===1);await page.waitForTimeout(1100);assert.equal(await page.evaluate(()=>window.clicks),1);
  await page.waitForFunction(()=>window.clicks===2,{},{timeout:20000});
  await page.waitForFunction(()=>document.querySelector("#novelia-youdao-pro").shadowRoot.getElementById("state").textContent.includes("已翻完"),{},{timeout:15000});
  assert.equal(await page.evaluate(()=>window.clicks),2);assert.deepEqual(errors,[]);
  console.log("Chromium actual Youdao panel: rlog during active round, no duplicate, all failed, automatic retry despite stale toast, completed.");
  const {cloudPage}=require("./extension/autodl.js"),hostUrl="https://www.autodl.com/console/instance/list";
  const html=(kind)=>`<table><thead><tr><th>实例ID /名称</th><th>状态</th><th>规格详情</th><th>操作</th></tr></thead><tbody><tr><td>abcdef123-abcdef123</td><td id="state">运行中</td><td>RTX 4090 * 1卡</td><td><button id="off">关机</button></td></tr></tbody></table><script>window.confirmed=0;window.clicked=0;document.querySelector('#off').onclick=()=>{window.clicked++;setTimeout(()=>{const d=document.createElement('div');if(!['custom','preexisting'].includes('${kind}'))d.setAttribute('role','dialog');d.innerHTML='<h2>${kind==="wrong"?"释放实例确认":kind==="simple"||kind==="custom"||kind==="disabled"?"提示":"关机确认"}</h2><p>${kind==="other"?"abcabc123-defdef123":"abcdef123-abcdef123"}：${kind==="simple"||kind==="custom"||kind==="disabled"?"您确定要关闭该实例吗？关机后释放GPU资源。":"确定要关机吗？"}</p><div ${kind==="nested"?'aria-modal="true"':''}><button ${kind==="disabled"?'disabled':''}>确认</button><button>取消</button></div>';if('${kind}'==='disabled')setTimeout(()=>d.querySelector('button').disabled=false,500);d.querySelector('button').onclick=()=>{window.confirmed++;document.querySelector('#state').textContent='已关机';d.remove()};document.body.append(d)},250)};</script>`;
  let variant="valid";await page.route(hostUrl,r=>r.fulfill({contentType:"text/html",body:html(variant)}));
  for(variant of ["valid","simple","custom","nested","disabled","wrong","other"]){await page.goto(hostUrl);let hosts=await page.evaluate(cloudPage,"read");assert.equal(hosts.rows.length,1);
   const arg={...hosts.rows[0],mode:"off",operationId:"browser-test",expiresAt:Date.now()+45000};
   const sent=await page.evaluate(({src,arg})=>eval("("+src+")")("power",arg),{src:cloudPage.toString(),arg});assert.equal(sent.clicked,true);await page.waitForTimeout(variant==="disabled"?950:450);
   const shouldConfirm=!["wrong","other"].includes(variant);
   // Observer must confirm BEFORE a dashboard poll; do not count a later poll as success.
   assert.equal(await page.evaluate(()=>window.confirmed),shouldConfirm?1:0,variant+" independent confirmation");
   const r=await page.evaluate(({src,arg})=>eval("("+src+")")("hostConfirm",arg),{src:cloudPage.toString(),arg});
   assert.equal(r.confirmation,shouldConfirm?"confirmed":"manual",variant);assert.equal(await page.evaluate(()=>window.clicked),1);assert.equal(await page.evaluate(()=>window.confirmed),shouldConfirm?1:0);
  }
  console.log("Chromium actual AutoDL bridge: delayed confirmation, generic title, unlabelled custom overlay, nested footer, delayed enabled button, release and wrong instance blocked.");
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});

const {orderedHosts}=require("./extension/autodl.js");
const sampleHosts=[{id:"ready",power:{kind:"stopped",available:"available"}},{id:"running1",power:{kind:"running"}},{id:"unknown"},{id:"stopped",power:{kind:"stopped"}},{id:"turning",power:{kind:"pending"}},{id:"running2",power:{kind:"running"}}];
assert.deepEqual(orderedHosts(sampleHosts).map(x=>x.id),["running1","running2","turning","ready","stopped","unknown"]);
assert.equal(sampleHosts[0].id,"ready","input order retained");
const css=fs.readFileSync("extension/style.css","utf8");
assert.match(css,/\.cloud-card\.cloud-running\{[^}]*#0b9b51/);
assert.match(css,/\.cloud-badge\.running\{[^}]*color:#fff/);
assert.match(css,/\.cloud-badge\.available\{[^}]*var\(--info-bg\)/);
console.log("Running hosts first, transition next, GPU available after running, stable rank and visual contrast passed.");
(async()=>{
 const src=fs.readFileSync("extension/autodl.js","utf8");
 const fn=src.slice(src.indexOf("async function reconcileHostPending("),src.indexOf("function operationLocked("));
 for(const variant of ["fresh","stale","closed"]){
   const op={id:"xyz",name:"host",mode:"off",operationId:"req1",tab:4,startedAt:100,expiresAt:Date.now()+60000};
   const pending=new Map([[op.id,op]]),calls=[];
   const ctx={hostPendingReady:Promise.resolve(),hostPending:pending,pendingCheckBusy:false,pendingPower:new Set(),boundedTabGet:async()=>variant==="closed"?null:{url:"https://www.autodl.com/console/instance/list"},pageKind:()=>"instances",call:async(id,action,arg)=>{calls.push(arg);return {confirmation:"waiting",dialogOpen:true,data:{rows:[{id:"xyz",power:{kind:"running"}}]}}},clearHostPending:id=>pending.delete(id),releaseRequested:new Map(),powerRequested:new Map(),rememberHostStep(){},detachReadTab:async()=>{},hostOperationLabel:()=>"關機"};
   vm.createContext(ctx);vm.runInContext(fn,ctx);
   const messages=await ctx.reconcileHostPending({observedAt:variant==="stale"?90:110,rows:[{id:"xyz",power:{kind:"stopped"}}]},5,()=>true);
   assert.equal(pending.size,variant==="stale"?1:0,variant);assert.equal(messages.length,variant==="stale"?0:1);
   if(variant!=="closed")assert.equal(calls[0].disarm,variant==="fresh");
 }
 console.log("Fresh stopped state clears stale pending record even if original tab was closed; old snapshot does not clear it.");
})().catch(e=>{console.error(e);process.exitCode=1});
