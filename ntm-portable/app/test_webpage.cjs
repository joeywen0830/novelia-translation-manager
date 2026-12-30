const fs=require("fs"),vm=require("vm"),assert=require("node:assert/strict");
const script=fs.readFileSync("extension/dashboard.js","utf8");
const src=script.slice(script.indexOf("function webpage("),script.indexOf("async function page("));
function row(name,url,state="stopped"){
  const buttons={},mk=key=>({disabled:false,getAttribute:()=>null,click:()=>clicks.push(key)});
  const toggle=state==="running"?"停止":"启动";buttons[toggle]=mk(toggle);
  for(const key of ["测试","试译","设置","删除"])buttons[key]=mk(key);
  return {innerText:name+" "+url+" 0 / 1",querySelectorAll:()=>[{textContent:url}],querySelector:s=>s==="div.text-default"?{textContent:name+" "+url+" 0 / 1"}:(buttons[s.match(/aria-label="([^"]+)"/)?.[1]]||null)};
}
const clicks=[],rows=[row("共享1","https://sakura-share.one"),row("AutoDL-1","http://127.0.0.1:6006"),row("本机","http://127.0.0.1:8080")];
let notifications=[];
const sandbox={URL,Date,location:{origin:"https://n.novelia.cc",pathname:"/workspace/sakura-pipeline"},document:{querySelector:()=>({querySelectorAll:()=>rows}),querySelectorAll:s=>s.includes("通知")?notifications:[]}};
vm.createContext(sandbox);vm.runInContext(src,sandbox);
const list=sandbox.webpage("list",null).rows;
assert.equal(list[0].group,"share");assert.equal(list[1].group,"auto");assert.equal(list[2].group,"other");assert.equal(list[0].concurrency,1);assert.equal(list[0].available.edit,true);
assert.equal(sandbox.webpage("start",list[1]).ok,true);assert.deepEqual(clicks,["启动"]);
assert.ok(sandbox.webpage("start",{...list[0],name:"wrong"}).error);assert.deepEqual(clicks,["启动"]);
assert.equal(sandbox.webpage("stop",list[0]).skipped,true);
sandbox.location.pathname="/favorite/local/default";assert.ok(sandbox.webpage("start",list[0]).error);
console.log("Sakura DOM fixture: classification, concurrency, independent controls, targeting, skip, and wrong-page checks passed");
(async()=>{
  sandbox.location.pathname="/workspace/sakura-pipeline";let cb;
  sandbox.document.body={};
  sandbox.MutationObserver=class{constructor(f){cb=f}observe(){}disconnect(){}};
  sandbox.setTimeout=(f)=>setTimeout(f,10);sandbox.clearTimeout=clearTimeout;sandbox.setInterval=setInterval;sandbox.clearInterval=clearInterval;
  const note=(status,t)=>({status,innerText:t,getAttribute(){return this.status}});
  const put=(n)=>{notifications=[n];cb()};
  const sample="原文：テストです。\n译文：這是測試。";
  let check=sandbox.webpage("test",{...list[0],timeout:5});
  let loading=note("loading","正在测试翻译器…");put(loading);loading.status="success";loading.innerText=sample;cb();assert.equal((await check).status,"pass");
  // same string in a newly created toast must still count, old unchanged toast must not.
  check=sandbox.webpage("test",{...list[0],timeout:5});put(note("success",sample));assert.equal((await check).status,"pass");
  check=sandbox.webpage("test",{...list[0],timeout:5});put(note("error","翻译器错误：翻译失败：NetworkError"));assert.equal((await check).status,"fail");
  check=sandbox.webpage("test",{...list[0],timeout:5});put(note("success","已添加翻译器"));assert.equal((await check).status,"unknown");
  check=sandbox.webpage("test",{...list[0],timeout:5});cb();assert.equal((await check).status,"unknown");
  notifications=[note("loading","正在测试翻译器…")];assert.equal((await sandbox.webpage("test",{...list[0],timeout:5})).status,"blocked");notifications=[];
  assert.ok((await sandbox.webpage("edit",{...list[0],config:{name:"A",url:"https://example.com",concurrency:101}})).error);
  const running=row("運作中","http://127.0.0.1:9000","running");rows.push(running);
  running.querySelector('button[aria-label="测试"]').disabled=true;
  const before=clicks.length;
  assert.equal((await sandbox.webpage("test",sandbox.webpage("list").rows.at(-1))).status,"unavailable");
  assert.equal(clicks.length,before);rows.pop();
  const temporarilyDisabled=rows[1].querySelector('button[aria-label="测试"]'),originalClick=temporarilyDisabled.click;
  temporarilyDisabled.disabled=true;temporarilyDisabled.click=()=>{originalClick();put(note("success",sample))};
  setTimeout(()=>temporarilyDisabled.disabled=false,25);
  assert.equal((await sandbox.webpage("test",list[1])).status,"pass");
  assert.equal(clicks.length,before+1);temporarilyDisabled.click=originalClick;
  console.log("Sakura notifications: actual sample, repeated sample, network failure, unrelated/stale toast, busy and range validation passed");
})().catch(e=>{console.error(e);process.exitCode=1});
;(async()=>{
  // Stateful DOM stand-in for the observed native add/edit form and stepper.
  const data=[{name:"AutoDL-1",url:"http://127.0.0.1:6006",n:1,run:false}],view=[];
  let dialog=null;
  class Input {constructor(v){this._value=v}get value(){return this._value}set value(v){this._value=v}dispatchEvent(){}getAttribute(){return null}}
  const button=(click)=>({disabled:false,getAttribute:()=>null,click});
  const textButton=(textContent,click)=>({...button(click),textContent});
  function nativeForm(i){
    const r=data[i]||{name:"",url:"",n:1},a=new Input(r.name),b=new Input(r.url);let n=r.n;
    const spin={getAttribute:key=>key==="aria-valuenow"?String(n):null};
    const save=textButton(i===undefined?"添加":"更新",()=>{if(i===undefined)data.push({name:a.value,url:b.value,n,run:false});else data[i]={name:a.value,url:b.value,n,run:false};dialog=null});
    dialog={textContent:"",getAttribute:()=>null,querySelector(s){if(s.includes("heading"))return {textContent:i===undefined?"添加Sakura翻译器":"更新Sakura翻译器"};if(s.includes('name="id"'))return a;if(s.includes('name="endpoint"'))return b;if(s.includes("spinbutton"))return spin;if(s.includes("增加"))return button(()=>n++);if(s.includes("减少"))return button(()=>n--);return null},querySelectorAll:()=>[save]};
  }
  const rlist={querySelectorAll(){return data.map((r,i)=>({innerText:r.name+" "+r.url+" 0 / "+r.n,querySelectorAll:()=>[{textContent:r.url}],querySelector(s){if(s==="div.text-default")return {textContent:r.name+" "+r.url};const k=s.match(/aria-label="([^"]+)"/)?.[1];if(k==="设置")return button(()=>nativeForm(i));if(k==="删除")return button(()=>data.splice(i,1));if(k==="启动"&&!r.run)return button(()=>r.run=true);if(k==="停止"&&r.run)return button(()=>r.run=false);if(k==="试译")return button(()=>{dialog={textContent:"试译 · "+r.name,getAttribute:()=>null}});return null}}))}};
  const context={URL,Date,HTMLInputElement:Input,Event:class{},setTimeout,clearTimeout,location:{origin:"https://n.novelia.cc",pathname:"/workspace/sakura-pipeline"},document:{querySelector:()=>rlist,querySelectorAll:s=>s.includes("dialog")?(dialog?[dialog]:[]):s==="main button"?[textButton("添加",()=>nativeForm())]:[]}};
  vm.createContext(context);vm.runInContext(src,context);
  const call=context.webpage;
  assert.equal((await call("add",{config:{name:"AutoDL-2",url:"http://127.0.0.1:6007",concurrency:5}})).ok,true);
  let r=call("list").rows[1];assert.equal(r.concurrency,5);
  assert.equal((await call("edit",{...r,config:{name:"AutoDL-3",url:"http://127.0.0.1:6008",concurrency:2}})).ok,true);
  r=call("list").rows[1];assert.equal(r.name,"AutoDL-3");assert.equal(r.url,"http://127.0.0.1:6008");assert.equal(r.concurrency,2);
  assert.equal((await call("start",r)).ok,true);r=call("list").rows[1];assert.ok((await call("edit",{...r,config:{name:"A",url:r.url,concurrency:3}})).error);assert.ok((await call("remove",r)).error);
  assert.equal((await call("stop",r)).ok,true);r=call("list").rows[1];
  assert.equal((await call("trial",r)).ok,true);dialog=null;
  assert.equal((await call("remove",r)).ok,true);assert.equal(data.length,1);assert.ok((await call("remove",r)).error);
  assert.ok((await call("add",{config:{name:"AutoDL-1",url:"http://127.0.0.1:6009",concurrency:1}})).error);
  console.log("Sakura form simulation: add, rename, URL, concurrency increase/decrease, duplicate-name, running edit/delete blocked, start/stop, trial, delete passed.");
})().catch(e=>{console.error(e);process.exitCode=1});


;(async()=>{
 // Native controls match the actual Dec 4 Novelia workspace source (WorkerSection/TaskSection/TaskProgress).
 const calls=[],attrs=new Map(),root={getAttribute:k=>attrs.get(k)||null,setAttribute:(k,v)=>attrs.set(k,v),removeAttribute:k=>attrs.delete(k)};
 let run=false,dialog=null,menu=null,notifications=[],cards=[
  {name:"Book A",state:"已完成",waiting:0,done:3,errors:0,total:3,translating:0},
  {name:"Book B",state:"失败",waiting:1,done:2,errors:1,total:4,translating:0}
 ];
 const button=(name,fn)=>({textContent:name,disabled:false,getAttribute:k=>k==="aria-label"?name:null,click:fn});
 const note=(status,innerText)=>({innerText,getAttribute:k=>k==="data-status"?status:null});
 const confirmDialog=(title,label,fn)=>{dialog={getAttribute:()=>null,querySelector:()=>({textContent:title}),querySelectorAll:()=>[button(label,()=>{calls.push(label);fn();dialog=null})]};};
 const translations=[{name:"GPU A",url:"http://127.0.0.1:6006"},{name:"GPU B",url:"http://localhost:6007"}];
 let alias=false,unknown=false,genericMenu=false,staleCount=0,cacheMode="dialog";
 function row(t){
   const toggle=run?"停止":"启动",test=button(alias?"測試":"测试",()=>calls.push("test "+t.name)),sw=button(alias?(run?"停止翻譯器":"啟動翻譯器"):toggle,()=>{run=!run});
   return {innerText:t.name+" "+t.url+" "+staleCount+" / 5",querySelectorAll:s=>s==="button"?[test,...(unknown?[]:[sw])]:[{textContent:t.url}],querySelector:s=>s==="div.text-default"?{textContent:t.name+" "+t.url}:alias?null:s.includes('aria-label="测试"')?test:!unknown&&s.includes('aria-label="'+toggle+'"')?sw:null};
 }

 const mainButtons=()=>{
 const a=[button("全部启动",()=>{run=true;calls.push("startAll")}),button("全部停止",()=>{run=false;calls.push("stopAll")}),button(genericMenu?"选项":"更多翻译器操作",()=>{menu=button("清空翻译缓存",()=>{menu=null;calls.push("cache-menu");if(cacheMode==="direct")notifications.push(note("success","已清空翻译缓存"));else if(cacheMode==="reject")notifications.push(note("error","无法清空缓存：请先停止翻译器"));else confirmDialog("清空缓存","清空缓存",()=>notifications.push(note("success","缓存清除成功")))})}),button("清理已完成",()=>confirmDialog("清理已完成任务","清理",()=>{cards=cards.filter(c=>c.state!=="已完成")})),button("更多任务操作",()=>{menu=button("清空队列",()=>{menu=null;confirmDialog("清空队列","清空",()=>{cards=[]})})}),button("重试失败",()=>{calls.push("retry");cards=cards.map(c=>({...c,state:"等待中"}))})];return a;
 };
 const context={URL,Date,setTimeout,clearTimeout,setInterval,clearInterval,location:{origin:"https://n.novelia.cc",pathname:"/workspace/sakura-pipeline"},document:{documentElement:root,body:{},querySelector:s=>s.includes("翻译器列表")?{querySelectorAll:()=>translations.map(row)}:null,querySelectorAll:s=>{
 if(s==="main button")return mainButtons();
 if(s.includes("task-item"))return cards.map(c=>({innerText:c.state+" · 等待"+c.waiting+" / 完成"+c.done+" / 错误"+c.errors+" / 总计"+c.total,querySelector:s=>s===".truncate"?{textContent:c.name}:{getAttribute:()=> "共 "+c.total+" 章，成功 "+c.done+" 章，处理中 "+c.translating+" 章，失败 "+c.errors+" 章，等待 "+c.waiting+" 章"}}));
 if(s.includes("menuitem"))return menu?[menu]:[];
 if(s.includes("dialog"))return dialog?[dialog]:[];
 if(s.includes("通知"))return notifications;
 return [];
 }},MutationObserver:class{constructor(f){this.f=f}observe(){}disconnect(){}}};
 vm.createContext(context);vm.runInContext(src,context);const call=context.webpage;
 let result=call("list");assert.equal(result.rows[0].port,6006);assert.equal(result.rows[1].port,6007);assert.equal(result.rows[0].group,"other");assert.equal(result.tasks[1].name,"Book B");assert.equal(result.tasks[1].done,2);assert.equal(result.tasks[1].errors,1);assert.equal(result.tasks[1].total,4);
 assert.equal((await call("allStart")).ok,true);assert.equal(call("list").rows[0].state,"running");assert.match((await call("clearCache")).error,/尚未停止的翻譯器.*GPU A/);assert.equal(call("resetCheck").safe,false);
 assert.equal((await call("allStop")).ok,true);assert.equal(call("resetCheck").safe,true);
 cards[1].state="处理中";assert.equal(call("resetCheck").safe,true,"waiting book with zero active chapters must not block reset");
 cards[1].translating=1;assert.equal(call("resetCheck").safe,false);assert.match(call("resetCheck").reason,/章節/);
 // The exact issue reported: stop button is gone, but task and worker counts are still nonzero.
 staleCount=2;
 assert.equal(call("list").rows[0].state,"stopped");assert.equal(call("list").rows[0].active,2);
 assert.equal(call("resetCheck").safe,false);
 const staleSnapshot=cards.map(c=>({...c}));
 assert.equal((await call("clearCache")).ok,true);assert.deepEqual(cards,staleSnapshot);
 cacheMode="direct";assert.equal((await call("clearCache")).ok,true);
 cacheMode="reject";assert.match((await call("clearCache")).error,/Novelia 回覆.*无法清空缓存/);
 cacheMode="dialog";staleCount=0;cards[1].translating=0;cards[1].state="失败";

 assert.match((await call("clearCache")).message,/已清除/);assert.ok(calls.includes("清空缓存"));
 alias=true;assert.equal(call("list").rows[0].state,"stopped");assert.equal(call("start",call("list").rows[0]).ok,true);assert.equal(call("list").rows[0].state,"running");assert.equal(call("stop",call("list").rows[0]).ok,true);
 unknown=true;genericMenu=true;assert.equal(call("list").rows[0].state,"unknown");assert.equal(call("list").actions.clearCache,true);assert.match((await call("clearCache")).message,/已清除/);unknown=false;genericMenu=false;alias=false;

 const old=note("loading","正在清除翻译缓存");notifications.push(old);
 confirmDialog("清空翻译缓存","确定",()=>{old.innerText="翻译缓存清空成功";old.getAttribute=k=>k==="data-status"?"success":null;});
 assert.match((await call("clearCache")).message,/已清除/);assert.ok(calls.includes("确定"));
 confirmDialog("其他操作","确定",()=>{throw Error("wrong dialog clicked")});assert.match((await call("clearCache")).error,/其他視窗/);dialog=null;
 assert.equal((await call("clearDone")).ok,true);assert.equal(call("list").tasks.length,1);
 assert.equal((await call("retryFailed")).ok,true);assert.ok(calls.includes("retry"));assert.equal(call("list").tasks[0].state,"等待中");
 assert.equal((await call("clearQueue")).ok,true);assert.equal(call("list").tasks.length,0);
 // Cross-panel lock and cancellation release; no success fabricated.
 alias=true;const first=call("test",{...call("list").rows[0],timeout:5});
 const another=await call("test",{...call("list").rows[1],timeout:5});assert.equal(another.status,"blocked");
 call("cancelTest");assert.equal((await first).status,"cancelled");
 assert.equal((await call("test",{...call("list").rows[1],timeout:5})).status,"blocked");assert.equal(calls.filter(s=>s.startsWith("test ")).length,1);assert.equal(call("resetCheck").safe,true);
 // Uncertain prior manual test does not block actual start or stop.
 assert.equal(call("start",call("list").rows[0]).ok,true);
 assert.equal(call("list").rows[0].state,"running");
 assert.equal(call("stop",call("list").rows[0]).ok,true);
 // Recovery: never confirm a foreign/destructive dialog, and only resume the previously requested cache action.
 let recoveredClicks=0;
 confirmDialog("其他操作","确定",()=>{throw Error("foreign affirmative clicked")});
 assert.equal((await call("recover")).ok,false);
 assert.equal((await call("recover",{cancelDialog:true})).ok,false);
 confirmDialog("OEBPS/c2A2.xhtml","关闭",()=>recoveredClicks++);
 assert.equal((await call("recover")).closed,true);assert.equal(recoveredClicks,1);
 attrs.set("data-ntm-cache-pending","await-confirm");
 confirmDialog("清空翻译缓存","确 定",()=>{recoveredClicks++;notifications.push(note("success","缓存清除成功"))});
 const resumed=await call("recover");assert.equal(resumed.ok,true);assert.equal(recoveredClicks,2);assert.equal(attrs.has("data-ntm-cache-pending"),false);
 attrs.set("data-ntm-cache-pending","confirmed");
 confirmDialog("清空缓存","确定",()=>{throw Error("duplicate confirm clicked")});
 assert.equal((await call("recover")).ok,false);dialog=null;
 assert.match(call("start",call("list").rows[0]).error,/清除快取尚待確認/);
 assert.equal((await call("recover",{releaseCacheWait:true})).ok,true);assert.equal(attrs.has("data-ntm-cache-pending"),false);
 attrs.set("data-ntm-test-uncertain","1");assert.equal((await call("recover")).ok,true);assert.equal(attrs.has("data-ntm-test-uncertain"),false);
 assert.throws(()=>call("start",{...call("list").rows[0],_ntmDeadline:Date.now()-1}),/等待已結束/);
 console.log("Sakura recovery: close read-only dialog, resume one delayed cache confirmation, no repeated confirmation or start before cache outcome, clear wait without claiming success, deadline guard.");
 const bm=fs.readFileSync("../../ntm/releases/sakura-runtime-1.4.1.js","utf8");
 const bmBridge=bm.slice(bm.indexOf("function webpage("),bm.indexOf("const host=document.createElement"));
 assert.equal(bmBridge,src);
 const html=fs.readFileSync("extension/dashboard.html","utf8");
 for(const id of ["token","jobs","form","tabs","translators","tasks","clearCache","clearStart","selectConnected","startSelected","stopSelected","clearDone","retryFailed","clearQueue","resetTest"])assert.ok(html.includes('id="'+id+'"'),id);
 assert.equal((html.match(/data-panel="sakura"/g)||[]).length,1);
 assert.ok(!html.includes('data-panel="autodl"'));assert.ok(!html.includes('id="precheckQuick"'));assert.ok(!html.includes('id="precheck"'));
 console.log("Workbench: exact native cache/queue dialogs, all start/stop, retry, per-book progress, arbitrary local ports, safe reset, test lock and cancellation; bookmarklet and extension bridge parity passed.");
})().catch(e=>{console.error(e);process.exitCode=1});

;(async()=>{
 // Invoke the actual one-click selection and clear/start dashboard handlers.
 const elements=Object.fromEntries(["selectConnected","selectVisible","selectNone","testSelected","startSelected","stopSelected","clearStart","tabs","siteStatus"].map(k=>[k,{}]));elements.tabs.value="7";
 const records=[{name:"GPU A",url:"http://127.0.0.1:6006",port:6006,state:"stopped"},{name:"任意命名",url:"http://localhost:6007",port:6007,state:"stopped"},{name:"AutoDL-3",url:"http://127.0.0.1:6008",port:6008,state:"stopped"},{name:"共享",url:"https://sakura-share.one",port:null,state:"stopped"}];
 const jobs=[{port:6006,state:"connected",service:{ok:true}},{port:"6007",state:"connected",service:{ok:false}},{port:6008,state:"error",service:{ok:false}}];
 const selected=new Set(),events=[];let success=true;
 const ctx={$:id=>elements[id],records,jobs,selected,helperConnected:true,refreshJobs:async()=>true,scanRows:async()=>true,key:r=>r.name,renderRows:()=>{},shown:()=>true,chosen:()=>records.filter(r=>selected.has(r.name)),confirm:()=>true,siteAction:async(rr,a)=>events.push([a,rr.map(r=>r.port)]),nativeAction:async(a,ask)=>{events.push([a,ask]);return success}};
 vm.createContext(ctx);
 vm.runInContext(script.slice(script.indexOf('$("selectConnected").onclick='),script.indexOf('async function nativeAction(')) + '\n'+script.slice(script.indexOf('$("clearStart").onclick='),script.indexOf('$("resetTest").onclick=')),ctx);
 await elements.selectConnected.onclick();assert.deepEqual([...selected],["GPU A","任意命名"]);assert.match(elements.siteStatus.textContent,/尚未確認翻譯服務/);
 await elements.clearStart.onclick();assert.equal(events[0][0],"clearCache");assert.deepEqual(JSON.parse(JSON.stringify(events[1])),["start",[6006,6007]]);
 success=false;events.length=0;await elements.clearStart.onclick();assert.equal(events.length,1);assert.equal(events[0][0],"clearCache");
 console.log("Actual dashboard handlers: connected ports selected even if service check pending, clear-cache before start, no start on unconfirmed cache clear.");
})().catch(e=>{console.error(e);process.exitCode=1});

;(async()=>{
 // Actual companion connection and submit handlers; no real credentials/SSH.
 const elements=new Map(),$=id=>{if(!elements.has(id))elements.set(id,{value:"",textContent:"",dataset:{},focus(){this.focused=true},replaceChildren(){},append(){}});return elements.get(id)};
 $("localStatus").textContent="尚未連接本機助手";$("localStatus").dataset.state="offline";
 $("name").value="Test GPU";$("command").value="ssh -p 50562 root@example.com";$("port").value="6006";$("password").value="example-only";$("mode").value="confirm";$("rate").value="0";
 let mode="offline";const requests=[];
 const ctx={$:id=>$(id),helperConnected:false,refreshPromise:null,pairing:false,pairCode:"",jobs:[],profiles:[],passwords:new Map(),prefs:{retries:2,interval:60,monitor:true},Option:class{},renderRows(){},renderJobs(){},preview(){},confirm:()=>true,AbortSignal,parseCommand:cmd=>{if(!cmd)throw Error("請貼上登入指令")},
 fetch:async(url,opts)=>{const path=url.split("/").pop();requests.push({path,body:JSON.parse(opts.body)});if(mode==="offline")throw Error("offline");if(mode==="invalid")return {status:403,ok:false};return {ok:true,status:200,json:async()=>path==="status"?{jobs:[],profiles:[],dpapi:true}:{ok:true}}}};
 vm.createContext(ctx);vm.runInContext(script.slice(script.indexOf("const helperHint="),script.indexOf("async function retryJob(")),ctx);
 const submit=()=>$("form").onsubmit({preventDefault(){}});
 await submit();assert.match($("connectionStatus").textContent,/尚未連接/);assert.equal(requests.length,0);assert.ok($("token").focused);assert.equal($("password").value,"example-only");
 $("token").value="mock-code";await $("pair").onclick();assert.match($("localStatus").textContent,/無法連接/);assert.equal(ctx.helperConnected,false);
 mode="invalid";await $("pair").onclick();assert.match($("localStatus").textContent,/驗證碼不正確/);assert.equal(ctx.pairCode,"");await submit();assert.match($("connectionStatus").textContent,/驗證碼不正確/);
 mode="valid";$("token").value="mock-code";await $("pair").onclick();assert.equal(ctx.helperConnected,true);assert.equal($("token").value,"");assert.equal($("localStatus").dataset.state,"online");assert.equal($("helperBadge").textContent,"本機助手已連線");
 $("port").value="18766";await submit();assert.match($("connectionStatus").textContent,/18766/);assert.equal(requests.filter(r=>r.path==="start").length,0);
 $("port").value="6006";await submit();assert.equal(requests.filter(r=>r.path==="start").length,1);assert.equal(requests.find(r=>r.path==="start").body.mode,"confirm");assert.equal($("password").value,"");assert.match($("connectionStatus").textContent,/尚未啟動 Novelia/);
 const result=$("connectionStatus").textContent;await ctx.refreshJobs();assert.equal($("connectionStatus").textContent,result);
 mode="offline";await ctx.refreshJobs();assert.equal(ctx.helperConnected,false);assert.equal($("helperBadge").dataset.state,"error");assert.equal($("connectionStatus").textContent,result);await submit();assert.match($("connectionStatus").textContent,/無法連接/);assert.equal(requests.filter(r=>r.path==="start").length,1);
 const manifest=JSON.parse(fs.readFileSync("extension/manifest.json","utf8"));assert.equal(manifest.version,fs.readFileSync("VERSION.txt","utf8").trim());for(const [n,file] of Object.entries(manifest.icons)){const png=fs.readFileSync("extension/"+file);assert.equal(png.toString("hex",0,8),"89504e470d0a1a0a");assert.equal(png.readUInt32BE(16),Number(n));assert.equal(png.readUInt32BE(20),Number(n));assert.equal(manifest.action.default_icon[n],file)}
 console.log("AutoDL UI handlers: disconnected, offline, invalid code, paired, port validation, start feedback, poll persistence, disconnect, and extension icons passed.");
})().catch(e=>{console.error(e);process.exitCode=1});

;(async()=>{
 // Exercise the actual card renderer and editor against a small DOM implementation.
 // Unlike a fresh-list render, moving or removing a focused node clears focus here.
 const doc={activeElement:null};
 class Node {
   constructor(tag,text="",cls=""){this.tag=tag;this.textContent=text;this.className=cls;this.children=[];this.parentNode=null;this.dataset={};this.hidden=false;this.value="";this.disabled=false;this.selectionStart=null;this.selectionEnd=null;this.classList={toggle:(k,on)=>{const s=new Set(this.className.split(" ").filter(Boolean));if(on)s.add(k);else s.delete(k);this.className=[...s].join(" ")},add:k=>this.classList.toggle(k,true)}}
   get firstChild(){return this.children[0]||null}
   get nextSibling(){return this.parentNode?.children[this.parentNode.children.indexOf(this)+1]||null}
   get isConnected(){return !!this.parentNode}
   append(...nodes){for(const n of nodes)this.insertBefore(n,null)}
   insertBefore(n,ref){if(n===ref)return;if(n.parentNode)n.remove();const i=ref===null?this.children.length:this.children.indexOf(ref);assert.ok(i>=0);this.children.splice(i,0,n);n.parentNode=this;return n}
   remove(){if(this.contains(doc.activeElement))doc.activeElement=null;if(this.parentNode){const a=this.parentNode.children;a.splice(a.indexOf(this),1);this.parentNode=null}}
   replaceChildren(...nodes){for(const n of [...this.children])n.remove();this.append(...nodes)}
   contains(n){return !!n&&(n===this||this.children.some(c=>c.contains(n)))}
   setAttribute(k,v){this[k]=v}
   focus(){doc.activeElement=this}
   setSelectionRange(a,b){this.selectionStart=a;this.selectionEnd=b}
   scrollIntoView(){this.scrolled=true}
   querySelector(s){if(s==='[data-action="edit"]'&&this.dataset.action==="edit")return this;for(const n of this.children){const x=n.querySelector(s);if(x)return x}return null}
 }
 const nodes=new Map(),$=id=>{if(!nodes.has(id))nodes.set(id,new Node(id));return nodes.get(id)},root=new Node("root");
 $("editor").hidden=true;$("editorHome").append($("editor"));root.append($("editorHome"),$("translators"));
 for(const id of ["trName","trUrl","trConcurrency","editorTitle","editorNotice","editorStatus","editorOpenSite","cancelEditor","saveTranslator"])$("editor").append($(id));
 $("tabs").value="1";$("translatorFilter").value="all";
 const mk=(name,i)=>({i,name,url:"http://127.0.0.1:"+(6006+i),group:"auto",port:6006+i,concurrency:2,count:"0 / 2",active:0,state:"stopped",available:{start:true,edit:true,remove:true,test:true,trial:true,stop:false}});
 const entries=[mk("A",0),mk("B",1),mk("C",2)];let allow=false,fail=false,calls=[],scans=0;
 const context={$,
   document:{get activeElement(){return doc.activeElement},querySelectorAll:()=>[]},
   el:(tag,text,cls)=>new Node(tag,text,cls),btn:(text,fn)=>{const b=new Node("button",text);b.onclick=fn;return b},
   key:(r,tid=$("tabs").value)=>JSON.stringify([String(tid),r.name,r.url]),shown:r=>$("translatorFilter").value==="all"||$("translatorFilter").value===r.group,
   records:entries,selected:new Set(),health:new Map(),jobs:[],helperConnected:false,siteBusy:false,prefs:{precheck:true},nativeActions:{},labels:{},activeScan:0,scanWorking:false,
   updateSelection(){},siteAction(){},removeTranslator(){},confirm:()=>allow,URL,chrome:{tabs:{update:async()=>{}}},
   page:async(a,arg,tid)=>{calls.push([a,arg,tid]);if(fail)throw Error("原站未接受");return {ok:true}},scanRows:async()=>{scans++;context.renderRows()}
 };
 vm.createContext(context);vm.runInContext(script.slice(script.indexOf("const translatorCards="),script.indexOf("function updateSelection()"))+"\n"+script.slice(script.indexOf("let editorTarget=null"),script.indexOf("async function removeTranslator")),context);
 const host=()=> $("editor").parentNode;
 context.renderRows();assert.equal($("translators").children.length,3);const before=$("translators").children[1];
 assert.equal(context.openEditor(entries[1]),true);assert.equal(host(),before);
 $("trName").value="B 新名稱";$("trName").setSelectionRange(2,2);assert.equal(doc.activeElement,$("trName"));
 // Polling and other controls can change without reparenting the editor.
 context.records=entries.map(r=>({...r,active:0}));context.renderRows();assert.equal(host(),before);assert.equal(doc.activeElement,$("trName"));assert.equal($("trName").value,"B 新名稱");
 $("translatorFilter").value="share";context.renderRows();assert.equal(host(),before);assert.equal($("translators").children.length,1);assert.equal($("trName").value,"B 新名稱");
 // Do not silently discard edited data when changing the target.
 assert.equal(context.openEditor(entries[2]),false);assert.equal(host(),before);
 // A transiently unavailable record preserves the draft, but cannot be saved.
 context.records=[entries[0],entries[2]];context.renderRows();assert.equal(host(),before);assert.equal($("saveTranslator").disabled,true);await $("translatorForm").onsubmit({preventDefault(){}});assert.equal(calls.length,0);
 context.records=entries;context.renderRows();assert.equal($("saveTranslator").disabled,false);
 fail=true;await $("translatorForm").onsubmit({preventDefault(){}});assert.equal(host(),before);assert.equal($("editorOpenSite").hidden,false);assert.match($("editorStatus").textContent,/本次輸入已保留/);assert.equal($("trName").value,"B 新名稱");
 fail=false;await $("translatorForm").onsubmit({preventDefault(){}});assert.equal($("editor").hidden,true);assert.equal($("editor").parentNode,$("editorHome"));assert.equal($("translators").children[0],before);assert.match(before.children[1].textContent,/已儲存/);assert.equal(calls.at(-1)[1].config.name,"B 新名稱");assert.equal(calls.at(-1)[1].name,"B");assert.equal(scans,1);
 // Add still uses the top form, and cancellation respects unsaved input.
 context.openEditor(null);assert.equal(host(),$("editorHome"));$("trName").value="draft";$("cancelEditor").onclick();assert.equal($("editor").hidden,false);allow=true;$("cancelEditor").onclick();assert.equal($("editor").hidden,true);
 console.log("Inline translator editor: exact card, focus and draft during polling/filtering, missing-record guard, save failure, rename in place, add and cancel passed.");
})().catch(e=>{console.error(e);process.exitCode=1});

;(async()=>{
 const {THEME_PRESETS,THEME_FIELDS,normalizeTheme,themeVariables,contrast,mountAppearance}=require("./extension/appearance.js");
 for(const preset of Object.keys(THEME_PRESETS)){
   const v=themeVariables({preset});for(const [fg,bg] of [["ink","panel"],["page-ink","page"],["header-ink","header"],["auto-ink","auto"],["novelia-ink","novelia"],["primary-ink","primary-hover"],["auto-ink","auto-hover"],["auto-text","auto-bg"],["novelia-text","novelia-bg"],["warning-text","warning-bg"],["success-text","success-bg"],["error-text","error-bg"],["info-text","info-bg"]])assert.ok(contrast(v[fg],v[bg])>=4.5,preset+" "+fg);
 }
 const invalid=normalizeTheme({preset:"custom",colors:{page:"bad",auto:"#ffffff"}});assert.equal(invalid.colors.page,THEME_PRESETS.classic.page);
 const extreme=themeVariables({preset:"custom",colors:{page:"#808080",panel:"#747474",header:"#eeeeee",auto:"#ffffff",novelia:"#000000"}});assert.ok(contrast(extreme["ink"],extreme.panel)>=4.5);assert.ok(contrast(extreme["novelia-text"],extreme["novelia-bg"])>=4.5);
 const items=new Map(),style=new Map(),item=id=>{if(!items.has(id))items.set(id,{value:"",textContent:""});return items.get(id)};
 const doc={getElementById:item,documentElement:{style:{setProperty:(k,v)=>style.set(k,v)}}};let saved={preset:"night"},writes=0;
 const storage={get:async()=>({ntmAppearance:saved}),set:async obj=>{writes++;saved=obj.ntmAppearance}};
 await mountAppearance(doc,storage);assert.equal(style.get("--page"),THEME_PRESETS.night.page);assert.equal(item("themePreset").value,"night");
 item("themePreset").value="ocean";item("themePreset").onchange();assert.equal(style.get("--auto"),THEME_PRESETS.ocean.auto);assert.equal(writes,0);
 item(THEME_FIELDS.auto).value="#ff0000";item(THEME_FIELDS.auto).oninput();assert.equal(item("themePreset").value,"custom");assert.equal(style.get("--auto"),"#ff0000");await item("saveTheme").onclick();assert.equal(saved.colors.auto,"#ff0000");assert.equal(writes,1);
 await mountAppearance(doc,storage);assert.equal(style.get("--auto"),"#ff0000");
 item("resetTheme").onclick();assert.equal(style.get("--page"),THEME_PRESETS.classic.page);assert.equal(writes,1);await item("saveTheme").onclick();assert.equal(saved.preset,"classic");assert.equal(writes,2);
 console.log("Appearance: six presets, contrast, custom colors, live previews, explicit save, reload persistence and reset passed.");
})().catch(e=>{console.error(e);process.exitCode=1});

;(()=>{
 // Exercise real saved-profile handlers, including the blank dropdown regression.
 class Node {
   constructor(text=""){this.textContent=text;this.value="";this.dataset={};this.children=[];this.checked=false;this.classList={add(){}}}
   replaceChildren(...nodes){this.children=nodes;this.value=""}
   append(...nodes){this.children.push(...nodes)}
   focus(){this.focused=true}
   scrollIntoView(){this.scrolled=true}
 }
 const elems=new Map(),$=id=>{if(!elems.has(id))elems.set(id,new Node());return elems.get(id)};
 const ctx={$,
   helperConnected:true,profiles:[
     {name:"Recent GPU",port:6007,command:"ssh -p 1111 root@new.example.com",remember_command:true,remember_password:true,has_password:true,last_used:200,rate:2},
     {name:"Old GPU",port:6006,command:"ssh -p 2222 root@old.example.com",remember_command:true,remember_password:true,has_password:true,last_used:100,rate:1}
   ],jobs:[],passwords:new Map(),prefs:{},Option:class extends Node{constructor(label,value){super(label);this.value=String(value)}},
   el:(tag,text)=>new Node(text),autoBtn:(label,action)=>Object.assign(new Node(label),{click:action}),preview(){},
   parseCommand:cmd=>{const m=cmd.match(/^ssh -p (\d+) (\w+)@([\w.]+)$/);if(!m)throw Error("invalid");return m.slice(1)}
 };
 vm.createContext(ctx);vm.runInContext(script.slice(script.indexOf("const helperHint="),script.indexOf("async function retryJob(")),ctx);
 ctx.renderProfiles();
 const cards=$("profileCards");assert.equal(cards.children.length,2);
 assert.match(cards.children[0].children[0].children[0].textContent,/Recent GPU/);
 cards.children[0].children[1].children[0].click();
 assert.equal($("command").value,ctx.profiles[0].command);assert.equal($("port").value,6007);
 assert.equal($("password").value,"");assert.match($("profilePasswordStatus").textContent,/可直接登入/);
 $("password").value="temporary";$("password").oninput();assert.match($("profilePasswordStatus").textContent,/本次密碼/);
 $("profiles").value="";$("profiles").onchange();assert.equal($("command").value,"");assert.equal($("password").value,"");assert.equal($("rate").value,"0");assert.equal($("port").value,6008);assert.equal(ctx.profiles.length,2);
 $("profileSearch").value="old";$("profileSearch").oninput();assert.equal(cards.children.length,1);
 cards.children[0].children[1].children[1].click();assert.equal($("name").value,"Old GPU");assert.equal($("port").value,6006);assert.equal($("command").value,"");assert.equal($("password").value,"");assert.match($("profileFormTitle").textContent,/沿用 6006/);
 $("command").value="ssh -p 3333 root@another.example.com";$("command").oninput();assert.match($("profilePasswordStatus").textContent,/登入指令已變更/);
 $("password").value="draft";ctx.renderProfiles();assert.equal($("password").value,"draft");assert.equal($("command").value,"ssh -p 3333 root@another.example.com");
 $("newProfile").onclick();assert.equal($("command").value,"");assert.equal($("password").value,"");assert.equal($("port").value,6008);
 console.log("Saved AutoDL cards: recent order, search, saved password hint, dropdown reset, reuse port, changed credentials and draft preservation passed.");
})();


;(async()=>{
 const views=["sakura","autodlCloud","autodlLocal","youdao","settings","update"];
 const panels=views.map(panel=>({dataset:{panel},hidden:panel!=="sakura"}));
 const nav=views.map(view=>({dataset:{view},classList:{toggle(){}},addEventListener(){}}));
 const nodes=new Map(),$=id=>{if(!nodes.has(id))nodes.set(id,{});return nodes.get(id)};
 let data={},resolve;const events=[];
 const ctx={$,document:{querySelectorAll:s=>s==="[data-panel]"?panels:nav,dispatchEvent:e=>events.push(e.detail)},CustomEvent:class{constructor(type,opts){this.detail=opts.detail}},chrome:{storage:{local:{get:async()=>data,set:async obj=>Object.assign(data,obj)}}},scanYoudao(){}};
 vm.createContext(ctx);vm.runInContext(script.slice(script.indexOf("const views="),script.indexOf("function renderHome(")),ctx);
 await ctx.initNavigation();assert.equal(panels.find(p=>!p.hidden).dataset.panel,"sakura");
 data={ntmStartup:{mode:"custom",panel:"autodlLocal"}};await ctx.initNavigation();assert.equal(panels.find(p=>!p.hidden).dataset.panel,"autodlLocal");
 data={ntmStartup:{mode:"last"},ntmLastView:"autodlCloud"};await ctx.initNavigation();assert.equal(panels.find(p=>!p.hidden).dataset.panel,"autodlCloud");
 ctx.chrome.storage.local.get=()=>new Promise(r=>resolve=r);
 const init=ctx.initNavigation();ctx.view("settings");resolve({ntmStartup:{mode:"default"}});await init;
 assert.equal(panels.find(p=>!p.hidden).dataset.panel,"settings");assert.equal(data.ntmLastView,"settings");
 console.log("Startup navigation: default, custom, last used, and manual navigation during load passed.");
})().catch(e=>{console.error(e);process.exitCode=1});

;(async()=>{
 const status={textContent:""},calls=[],records=[{name:"A"},{name:"B"}],health=new Map();
 const ctx={$:id=>id==="tabs"?{value:"1"}:status,siteBusy:false,cancelled:false,health,key:r=>r.name,prefs:{testTimeout:45,precheck:true},renderRows(){},scanRows:async()=>{},sleep:async()=>{},page:async(a,r)=>{calls.push([a,r.name]);return r.name==="A"?{status:"unavailable",message:"暫時不能測試"}:{status:"pass",message:"成功"}}};
 vm.createContext(ctx);vm.runInContext(script.slice(script.indexOf("async function testRow("),script.indexOf('document.querySelectorAll("[data-batch]")',script.indexOf("async function testRow("))),ctx);
 await ctx.siteAction(records,"test");assert.equal(health.get("A").status,"unavailable");assert.equal(health.get("B").status,"pass");assert.match(status.textContent,/暫未測試／未確認 1；失敗 0/);assert.equal(calls.length,2);
 // Saved legacy precheck=true and a blocked previous test must not trigger another test.
 const starts=[{i:0,name:"A",url:"http://localhost:6006",state:"stopped"},{i:1,name:"B",url:"http://localhost:6007",state:"stopped"}];
 health.set("A",{status:"blocked",message:"上次測試未結束"});
 calls.length=0;const running=new Set();
 ctx.page=async(a,r)=>{if(a==="list")return {rows:starts.map(x=>({...x,state:running.has(x.name)?"running":"stopped"}))};calls.push([a,r.name]);if(a==="start")running.add(r.name);else throw Error("unexpected "+a);return {ok:true}};
 await ctx.siteAction(starts,"start");assert.deepEqual(calls,[["start","A"],["start","B"]]);assert.equal(health.has("A"),false);assert.match(status.textContent,/確認 2/);assert.ok(!status.textContent.includes("暫未測試"));
 const bm=fs.readFileSync("../../ntm/releases/sakura-runtime-1.4.1.js","utf8");
 const bs={busy:false,closed:false,cancel:false,allowed:()=>true,status:{},route:"test",location:{href:"test"},render(){},scan(){},sleep:async()=>{},health:new Map([["A",{status:"blocked"}]]),key:r=>r.name,pre:{checked:true},test:()=>{throw Error("must not test")},webpage:(a,r)=>{if(a==="list")return {rows:starts.map(x=>({...x,state:"running"}))};assert.equal(a,"start");return {ok:true}}};
 vm.createContext(bs);vm.runInContext(bm.slice(bm.indexOf("async function action(rows,act)"),bm.indexOf("const editor=make",bm.indexOf("async function action(rows,act)"))),bs);
 await bs.action(starts,"start");assert.match(bs.status.textContent,/已確認 2/);assert.equal(bs.health.has("A"),false);
 console.log("Batch tests: unavailable translator recorded separately, next translator tested successfully.");
})().catch(e=>{console.error(e);process.exitCode=1});

;(()=>{
  const hits=[];
  const tile=(n,d,t)=>({innerText:'#'+n+'\n'+d+'/'+t,disabled:false,getAttribute:()=>null,click:()=>hits.push(n)});
  const t9=tile(9,59,60),t10=tile(10,4,117);
  const makeCard=(name,tiles)=>({innerText:'处理中 · 等待0 / 完成0 / 错误0 / 总计2',querySelector:s=>s==='.truncate'?{textContent:name}:null,closest:()=>({innerText:tiles.map(t=>t.innerText).join(' '),querySelectorAll:()=>tiles})});
  const cards=[makeCard('Book A',[t9,t10]),makeCard('Book B',[tile(9,1,20)])];
  const ctx={URL,Date,location:{origin:"https://n.novelia.cc",pathname:"/workspace/sakura-pipeline"},document:{querySelector:()=>({querySelectorAll:()=>[]}),querySelectorAll:s=>s===".task-item .task-card"?cards:[]}};
  vm.createContext(ctx);vm.runInContext(src,ctx);
  const tasks=ctx.webpage("list").tasks;
  assert.equal(tasks[0].total,2);assert.equal(tasks[0].chapters[0].done,59);assert.equal(tasks[0].chapters[1].total,117);
  assert.equal(hits.length,0);
  assert.ok(ctx.webpage("chapterDetail",{name:"Book A",number:10}).ok);
  assert.ok(ctx.webpage("chapterDetail",{name:"Book B",number:10}).error);
  assert.deepEqual(hits,[10]);cards.push(makeCard('Book A',[t9]));assert.ok(ctx.webpage("chapterDetail",{name:"Book A",number:9}).error);
  vm.runInContext(script.slice(script.indexOf("function chapterTotals("),script.indexOf("function renderHome(")),ctx);
  const sum=ctx.chapterTotals([{total:2,done:1},{total:5,done:5},{total:null,done:null},{total:2,done:4}]);
  assert.equal(sum.total,7);assert.equal(sum.done,6);assert.equal(sum.known,2);
  console.log("Novel chapters: independent segment counts, no automatic click, exact unique book/chapter target, partial totals.");
})();

;(()=>{
 const fields={editor:{hidden:true},checkGpu:{disabled:false},password:{value:""}},ctx={
   $:id=>fields[id],updateState:{busy:false},updateManual:false,siteBusy:false,editorSaving:false,pairing:false,records:[],tasks:[],lastInteraction:Date.now()-16000,activeView:"autodlCloud",Date
 };
 vm.createContext(ctx);
 vm.runInContext(script.slice(script.indexOf("function updateBlockers("),script.indexOf("async function requestPrepare(")),ctx);
 assert.equal(ctx.canAutoApply(),true,"all views may update when idle");
 ctx.lastInteraction=Date.now();assert.match(ctx.updateBlockers().join(" "),/15 秒/);
 ctx.updateManual=true;assert.equal(ctx.canAutoApply(),true,"manual ignores UI idle time");
 ctx.updateState.busy=true;assert.match(ctx.updateBlockers().join(" "),/本機連線/);
 ctx.updateState.busy=false;ctx.records=[{state:"running",active:1}];assert.equal(ctx.canAutoApply(),true,"enabled but idle translator permits update");
 ctx.tasks=[{state:"处理中",translating:1}];assert.match(ctx.updateBlockers().join(" "),/Novelia.*1 本/);ctx.tasks=[];
 ctx.records=[];ctx.ntmCloudUpdateBlockers=()=>["正在搜尋顯卡"];assert.match(ctx.updateBlockers().join(" "),/搜尋顯卡/);
 ctx.ntmCloudUpdateBlockers=()=>[];fields.password.value="test";assert.match(ctx.updateBlockers().join(" "),/密碼/);
 fields.password.value="";fields.editor.hidden=false;assert.match(ctx.updateBlockers().join(" "),/編輯/);
 fields.editor.hidden=true;assert.equal(ctx.canAutoApply(),true);
 console.log("Automatic updates: idle 15s, manual immediate when safe, active work and draft blockers explained.");
})();

// Browser-session pairing survives a dashboard reload and is not saved to persistent local storage.
(async()=>{
 const saved={},token="A".repeat(43),src=script.slice(script.indexOf("const sessionPairKey="),script.indexOf("function requireHelper()"));
 let restored=0;
 const session={get:async key=>({[key]:saved[key]}),set:async data=>Object.assign(saved,data),remove:async key=>delete saved[key]};
 const ctx={chrome:{storage:{session,local:{set(){throw Error("Never persist pairing token to local storage")}}}},pairCode:"",pairing:false,setHelper(){},refreshJobs:async()=>{restored++;return true;}};
 vm.createContext(ctx);vm.runInContext(src,ctx);
 await ctx.rememberPair("not-a-token");assert.deepEqual(saved,{});
 await ctx.rememberPair(token);assert.equal(saved.ntmLocalPair,token);
 assert.equal(await ctx.restorePair(),true);assert.equal(ctx.pairCode,token);assert.equal(restored,1);
 await ctx.restorePair();assert.equal(restored,1);
 // A stale rejection from another tab must not erase a newly paired token.
 await ctx.forgetPair("B".repeat(43));assert.equal(saved.ntmLocalPair,token);
 await ctx.forgetPair(token);assert.equal(saved.ntmLocalPair,undefined);
 ctx.pairCode="";assert.equal(await ctx.restorePair(),false);
 console.log("Pairing: browser-session-only validated code, refresh reconnect, rejection cleanup and no durable storage.");
})().catch(e=>{console.error(e);process.exitCode=1});

// Version display is derived from the installed manifest, not stale static HTML.
(()=>{
 const html=fs.readFileSync("extension/dashboard.html","utf8"),m=JSON.parse(fs.readFileSync("extension/manifest.json","utf8")),fields={headerVersion:{},currentVersion:{}};
 assert.match(html,/<small id="headerVersion"><\/small>/);
 const a=script.indexOf("const installedVersion="),b=script.indexOf("function cmpVersion",a);
 vm.runInNewContext(script.slice(a,b),{$:id=>fields[id],chrome:{runtime:{getManifest:()=>m}}});
 assert.equal(fields.headerVersion.textContent,m.version);assert.equal(fields.currentVersion.textContent,m.version);
 console.log("Version display: dashboard header and update page agree with actual manifest.");
})();

// Existing supported helper is sufficient; no misleading requirement to install a newer helper.
(async()=>{
 const lines=[],ctx={updateStatus:m=>lines.push(m),helperConnected:false,pairCode:"existing",refreshJobs:async()=>{ctx.helperConnected=true},restorePair:async()=>false};
 vm.createContext(ctx);
 vm.runInContext(script.slice(script.indexOf("function updateReleaseMessage("),script.indexOf("async function checkPublished(")),ctx);
 assert.match(ctx.updateReleaseMessage("1.6.11",true,false,false),/目前已安裝/);
 assert.match(ctx.updateReleaseMessage("1.6.11",true,true,true),/已連接目前/);
 assert.match(ctx.updateReleaseMessage("1.6.11",true,true,false),/不支援/);
 vm.runInContext(script.slice(script.indexOf("async function connectForUpdate("),script.indexOf('$("applyUpdate").onclick=')),ctx);
 assert.equal(await ctx.connectForUpdate(),true);
 ctx.helperConnected=false;ctx.pairCode="";assert.equal(await ctx.connectForUpdate(),false);assert.match(lines.at(-1),/不需要手動安裝新版/);
 console.log("Update connection: existing paired helper reconnected, correct guidance for offline and unsupported helper.");
})().catch(e=>{console.error(e);process.exitCode=1});

// Import fills the existing manual form without logging in or storing a password in browser storage.
(()=>{
 const nodes=new Map(),$=id=>{if(!nodes.has(id))nodes.set(id,{value:"",hidden:true,textContent:"",focus(){this.focused=true},scrollIntoView(){},dataset:{}});return nodes.get(id)};
 const notes=[],c={$,
  newProfile:()=>{$("name").value="AutoDL-1";$("port").value=6009;$("command").value="";$("password").value="old"},
  parseCommand:v=>{if(!/^ssh -p \d+ root@[\w.]+$/.test(v))throw Error("invalid")},
  hidePassword:()=>{$("password").type="password";$("showPassword").checked=false},preview(){},updatePasswordStatus(){},
  setAction:(m,s)=>notes.push([m,s]),helperConnected:true};
 vm.createContext(c);vm.runInContext(script.slice(script.indexOf("function importAutoDLConnection("),script.indexOf('$("profiles").onchange=')),c);
 const open=()=>{};
 c.importAutoDLConnection({name:"西北B區 / G41機",command:"ssh -p 12345 root@sample.example.com",password:"Fixture!Only9",rate:1.58},open);
 assert.equal($("name").value,"西北B區 / G41機");assert.equal($("port").value,6009);assert.equal($("password").value,"Fixture!Only9");assert.equal($("password").type,"password");assert.equal($("openImportedHost").hidden,true);assert.match(notes.at(-1)[0],/已帶入主機名稱、SSH 指令及密碼/);
 c.importAutoDLConnection({name:"北京B區 / 872機",command:"ssh -p 12345 root@sample.example.com",password:""},open);
 assert.equal($("password").value,"");assert.equal($("openImportedHost").hidden,false);assert.match(notes.at(-1)[0],/未能讀到密碼/);
 c.importAutoDLConnection({name:"內蒙B區 / 281機",command:"bad",password:"Fixture!Only9"},open);
 assert.equal($("command").value,"");assert.equal($("password").value,"");assert.match(notes.at(-1)[0],/未能讀到 SSH/);
 console.log("AutoDL import form: name, free port, masked credentials, partial fallback, no login dispatched.");
})();
