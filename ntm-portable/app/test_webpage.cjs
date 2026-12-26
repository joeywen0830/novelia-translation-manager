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
const sandbox={URL,location:{origin:"https://n.novelia.cc",pathname:"/workspace/sakura-pipeline"},document:{querySelector:()=>({querySelectorAll:()=>rows}),querySelectorAll:s=>s.includes("dialog")?[]:notifications}};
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
  sandbox.setTimeout=(f)=>setTimeout(f,10);sandbox.clearTimeout=clearTimeout;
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
  notifications=[note("loading","正在测试翻译器…")];assert.ok(sandbox.webpage("test",{...list[0],timeout:5}).error);
  assert.ok((await sandbox.webpage("edit",{...list[0],config:{name:"A",url:"https://example.com",concurrency:101}})).error);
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
