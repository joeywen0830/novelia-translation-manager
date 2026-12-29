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
async function shutdownFixture(variant){
 const id="abcdef123-abcdef123";let clicks=0,confirmed=0,dialog=null,delay=null;
 const node=innerText=>({innerText,getClientRects:()=>[{}],getAttribute:()=>null,children:[],querySelectorAll:()=>[]});
 const button=(label,click)=>({...node(label),click});
 const yes=button("确 定",()=>{confirmed++;dialog=null}),cancel=button("取消",()=>{throw Error("cancel must not be clicked")});
 const off=button("关机",()=>{clicks++;delay=()=>{const head=node(variant==="release"?"释放实例确认":"关机确认");
   dialog={...node(variant==="other"?"abcabc123-defdef123 确定要关机吗？":id+" 确定要关机吗？"),querySelectorAll:q=>q==='button,a,[role="button"]'?[yes,cancel]:q.includes("__title")?[head]:[]}
 }});
 const cols=[id,"运行中","RTX 4090 * 1卡","关机"].map(node);
 const tr={...node(cols.map(x=>x.innerText).join(" ")),querySelectorAll:q=>q===":scope > td"?cols:q==='button,a,[role="button"]'?[off]:[]};
 const table={...node(""),querySelectorAll:q=>q==="thead th"?["实例ID /名称","状态","规格详情","操作"].map(node):q==="tbody tr"?[tr]:[]};
 const ctx={location:{origin:"https://www.autodl.com",pathname:"/console/instance/list"},getComputedStyle:()=>({visibility:"visible"}),document:{querySelectorAll:q=>q==="table"?[table]:q.includes('[role="dialog"]')&&dialog?[dialog]:[]},setTimeout:fn=>{if(delay){delay();delay=null}fn()}};
 vm.createContext(ctx);
 const call=vm.runInContext("("+cloudPage.toString()+")",ctx);
 const row=call("read").rows[0];
 if(variant==="existing")dialog=node("确认关机");
 const result=await call("power",{...row,mode:"off"});
 if(variant==="existing"){assert.ok(result.error);assert.equal(clicks,0);assert.equal(confirmed,0);return}
 assert.equal(clicks,1);assert.equal(result.confirmation,variant==="valid"?"confirmed":"manual");assert.equal(confirmed,variant==="valid"?1:0);
}
(async()=>{for(const variant of ["valid","release","other","existing"])await shutdownFixture(variant);console.log("AutoDL delayed Simplified Chinese confirmation: exact shutdown only, other instance, release and existing dialogs blocked.")})().catch(e=>{console.error(e);process.exitCode=1});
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
  const html=(kind)=>`<table><thead><tr><th>实例ID /名称</th><th>状态</th><th>规格详情</th><th>操作</th></tr></thead><tbody><tr><td>abcdef123-abcdef123</td><td id="state">运行中</td><td>RTX 4090 * 1卡</td><td><button id="off">关机</button></td></tr></tbody></table><script>window.confirmed=0;window.clicked=0;document.querySelector('#off').onclick=()=>{window.clicked++;setTimeout(()=>{const d=document.createElement('div');d.setAttribute('role','dialog');d.innerHTML='<h2>${kind==="wrong"?"释放实例确认":"关机确认"}</h2><p>${kind==="other"?"abcabc123-defdef123":"abcdef123-abcdef123"}：确定要关机吗？</p><button>确定</button><button>取消</button>';d.querySelector('button').onclick=()=>{window.confirmed++;document.querySelector('#state').textContent='已关机';d.remove()};document.body.append(d)},250)};</script>`;
  let variant="valid";await page.route(hostUrl,r=>r.fulfill({contentType:"text/html",body:html(variant)}));
  for(variant of ["valid","wrong","other"]){await page.goto(hostUrl);let hosts=await page.evaluate(cloudPage,"read");assert.equal(hosts.rows.length,1);
   const r=await page.evaluate(({src,host})=>eval("("+src+")")("power",{...host,mode:"off"}),{src:cloudPage.toString(),host:hosts.rows[0]});
   assert.equal(r.confirmation,variant==="valid"?"confirmed":"manual");assert.equal(await page.evaluate(()=>window.clicked),1);assert.equal(await page.evaluate(()=>window.confirmed),variant==="valid"?1:0);
  }
  console.log("Chromium actual AutoDL bridge: delayed Simplified Chinese shutdown confirm, release and wrong instance blocked.");
 }finally{await browser.close()}
})().catch(e=>{console.error(e);process.exitCode=1});
