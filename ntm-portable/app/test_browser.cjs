// Local Chromium integration test; no real Novelia or GPU network calls.
const fs=require("node:fs"),assert=require("node:assert/strict"),{chromium}=require("playwright");
const script=fs.readFileSync("extension/dashboard.js","utf8");
const bridge=script.slice(script.indexOf("function webpage("),script.indexOf("async function page("));
const bookmark=fs.readFileSync("../../ntm/releases/sakura-runtime-1.4.0.js","utf8");
const fixture=`<!doctype html><main><button id="add">添加</button><ul aria-label="翻译器列表"></ul></main><div role="region" aria-label="通知（F8）"><ol></ol></div><script>
let data=[{name:"共享",url:"https://sakura-share.one",n:1,run:false},{name:"AutoDL-1",url:"http://127.0.0.1:6006",n:2,run:false}];
const list=document.querySelector("ul"),el=(tag,text)=>{const e=document.createElement(tag);if(text)e.textContent=text;return e};
const button=(label,f)=>{const b=el("button",label);b.setAttribute("aria-label",label);b.onclick=f;return b};
function draw(){list.replaceChildren();data.forEach((r,i)=>{
const li=el("li"),title=el("div",r.name+" ");title.className="text-default";title.append(el("span",r.url),el("span","0 / "+r.n));li.append(title);
li.append(button(r.run?"停止":"启动",()=>{r.run=!r.run;draw()}));
const test=button("测试",()=>{test.disabled=true;const n=el("li","正在测试翻译器…");n.dataset.status="loading";document.querySelector("ol").append(n);setTimeout(()=>{n.dataset.status=r.name==="共享"?"success":"error";n.textContent=r.name==="共享"?"原文：テスト。\\n译文：測試。":"翻译器错误：NetworkError";test.disabled=false},100)});
li.append(test,button("试译",()=>{const d=el("div","试译 · "+r.name);d.setAttribute("role","dialog");d.append(button("关闭",()=>d.remove()));document.body.append(d)}),button("设置",()=>edit(i)),button("删除",()=>{data.splice(i,1);draw()}));list.append(li)
})}
function edit(i){const r=data[i]||{name:"",url:"",n:1};const d=el("div");d.setAttribute("role","dialog");d.append(el("h2",i===undefined?"添加Sakura翻译器":"更新Sakura翻译器"));
const a=el("input"),b=el("input"),c=el("input");a.name="id";b.name="endpoint";a.value=r.name;b.value=r.url;c.setAttribute("role","spinbutton");let n=r.n;function val(){c.value=n;c.setAttribute("aria-valuenow",n)}val();
d.append(a,b,c,button("增加",()=>{n++;val()}),button("减少",()=>{n--;val()}),button("关闭",()=>d.remove()));
d.append(button(i===undefined?"添加":"更新",()=>{const v={name:a.value,url:b.value,n,run:false};if(i===undefined)data.push(v);else data[i]=v;d.remove();draw()}));document.body.append(d);
}
document.querySelector("#add").onclick=()=>edit();draw();
</script>`;
(async()=>{const browser=await chromium.launch({...(process.env.CHROMIUM_PATH?{executablePath:process.env.CHROMIUM_PATH}:{}),headless:true,args:["--no-sandbox"]});
try{
 const page=await browser.newPage();const errors=[];page.on("pageerror",e=>errors.push(e.message));
 await page.route("https://n.novelia.cc/workspace/sakura-pipeline",r=>r.fulfill({contentType:"text/html",body:fixture}));
 await page.goto("https://n.novelia.cc/workspace/sakura-pipeline");await page.addScriptTag({content:bridge});
 const call=(action,arg)=>page.evaluate(([a,b])=>webpage(a,b),[action,arg]);
 const list=async()=>(await call("list")).rows;let rows=await list();
 assert.equal((await call("test",{...rows[0],timeout:5})).status,"pass");assert.equal((await call("test",{...rows[0],timeout:5})).status,"pass");assert.equal((await call("test",{...rows[1],timeout:5})).status,"fail");
 assert.equal((await call("start",rows[1])).ok,true);rows=await list();assert.equal(rows[1].state,"running");
 assert.ok((await call("edit",{...rows[1],config:{name:"x",url:rows[1].url,concurrency:3}})).error);
 assert.equal((await call("stop",rows[1])).ok,true);
 rows=await list();assert.equal((await call("edit",{...rows[1],config:{name:"AutoDL-2",url:"http://127.0.0.1:6007",concurrency:5}})).ok,true);
 rows=await list();assert.equal(rows[1].name,"AutoDL-2");assert.equal(rows[1].concurrency,5);assert.equal(rows[1].url,"http://127.0.0.1:6007");
 assert.equal((await call("add",{config:{name:"Temp",url:"http://127.0.0.1:65500",concurrency:3}})).ok,true);
 rows=await list();assert.equal(rows[2].concurrency,3);
 assert.equal((await call("trial",rows[2])).ok,true);await page.getByRole("button",{name:"关闭"}).click();
 assert.equal((await call("remove",rows[2])).ok,true);assert.equal((await list()).length,2);
 assert.equal((await call("remove",rows[2])).error!==undefined,true);
 console.log("Chromium simulated site: actual bridge test success/failure/repeated, start/stop, running edit blocked, name/url/concurrency edit, add, trial, delete and stale target passed.");
 // Test the same operations through actual bookmarklet controls.
 await page.reload();await page.addScriptTag({content:bookmark});
 const host=page.locator("#ntm-sakura-bookmarklet");await host.getByRole("button",{name:"新增翻譯器"}).click();
 await host.getByLabel("翻譯器名稱").fill("Temp2");await host.getByLabel("翻譯器網址").fill("http://127.0.0.1:65501");await host.getByLabel("同時翻譯數（併發數）").fill("4");
 await host.getByRole("button",{name:"儲存到 Novelia"}).click();await host.getByText("已確認 Temp2 的設定成功儲存到 Novelia。").waitFor();
 await host.locator("select").selectOption("all");const card=host.locator(".row").filter({hasText:"Temp2"});
 await card.getByRole("button",{name:"修改設定"}).click();await host.getByLabel("同時翻譯數（併發數）").fill("2");await host.getByRole("button",{name:"儲存到 Novelia"}).click();
 await card.getByText("目前／同時翻譯數 0 / 2",{exact:false}).waitFor();
 const shared=host.locator(".row").filter({hasText:"https://sakura-share.one"});await shared.getByRole("button",{name:"測試",exact:true}).click();await shared.getByText("測試成功",{exact:false}).waitFor();
 await shared.getByRole("button",{name:"啟動",exact:true}).click();await shared.getByText("運作中",{exact:false}).waitFor();await shared.getByRole("button",{name:"停止",exact:true}).click();await shared.getByText("已停止",{exact:false}).waitFor();
 await card.getByRole("button",{name:"試翻一小段"}).click();await page.getByRole("dialog").waitFor();await page.getByRole("button",{name:"关闭"}).click();await host.getByRole("button",{name:"展開"}).click();
 page.once("dialog",d=>d.accept());await card.getByRole("button",{name:"刪除"}).click();await host.getByText("已確認刪除 Temp2").waitFor();
 assert.equal(errors.length,0,errors.join("\n"));
 console.log("Chromium bookmarklet UI: add, edit, test, start, stop, trial, delete and result feedback passed.");
 // Dashboard extension controls, via a mock of the browser extension bridge.
 await page.reload();await page.addScriptTag({content:bridge});
 const dash=await browser.newPage();dash.on("pageerror",e=>errors.push(e.message));
 const api=async ([a,b])=>page.evaluate(([x,y])=>webpage(x,y),[a,b]);
 await dash.exposeFunction("testExtensionExecute",api);
 await dash.addInitScript(()=>{
   const mock={storage:{local:{get:async k=>({[k]:JSON.parse(sessionStorage.getItem(k)||"null")}),set:async o=>{for(const [k,v] of Object.entries(o))sessionStorage.setItem(k,JSON.stringify(v))}}},runtime:{getManifest:()=>({version:"1.4.2"})},tabs:{query:async q=>q.url.includes("sakura")?[{id:1,title:"Sakura",url:"https://n.novelia.cc/workspace/sakura-pipeline"}]:[],create:async()=>{},update:async()=>{}},scripting:{executeScript:async opts=>[{result:await window.testExtensionExecute(opts.args)}]}};
   Object.assign(window.chrome|| (window.chrome={}),mock);
   window.helperMock={mode:"offline",calls:[]};
   const realFetch=window.fetch.bind(window);
   window.fetch=async (url,opts)=>{
     if(!String(url).startsWith("http://127.0.0.1:18766/"))return realFetch(url,opts);
     const path=String(url).split("/").pop(), h=window.helperMock;
     h.calls.push(path);
     if(h.mode==="offline")throw Error("offline");
     if(h.mode==="invalid")return new Response(JSON.stringify({error:"invalid"}),{status:403});
     return new Response(JSON.stringify(path==="status"?{jobs:[],profiles:[],dpapi:true}:{ok:true}),{status:200});
   };
 });
 await dash.route("https://ntm-test.invalid/**",async r=>{
   const name=new URL(r.request().url()).pathname.slice(1), allowed={"dashboard.html":"text/html","dashboard.js":"text/javascript","appearance.js":"text/javascript","style.css":"text/css"};
   if(/^icons\/ntm-(16|32|48|128)\.png$/.test(name))return r.fulfill({contentType:"image/png",body:fs.readFileSync("extension/"+name)});
   if(!allowed[name])return r.fulfill({status:404,body:""});
   return r.fulfill({contentType:allowed[name],body:fs.readFileSync("extension/"+name,"utf8")});
 });
 await dash.goto("https://ntm-test.invalid/dashboard.html");
 await dash.locator("#checkGpu").click();await dash.locator("#connectionStatus").filter({hasText:"尚未連接本機助手"}).waitFor();
 assert.deepEqual(await dash.evaluate(()=>helperMock.calls),[]);
 await dash.locator("#command").fill("ssh -p 50562 root@example.com");await dash.locator("#password").fill("example-only");
 await dash.locator("#token").fill("mock-code");await dash.locator("#pair").click();
 await dash.locator("#localStatus").filter({hasText:"無法連接本機助手"}).waitFor();
 await dash.evaluate(()=>helperMock.mode="invalid");await dash.locator("#pair").click();await dash.locator("#localStatus").filter({hasText:"驗證碼不正確"}).waitFor();
 await dash.evaluate(()=>helperMock.mode="valid");await dash.locator("#token").fill("mock-code");await dash.locator("#pair").click();await dash.locator("#localStatus").filter({hasText:"本機助手已連接"}).waitFor();
 assert.equal(await dash.locator("#password").inputValue(),"example-only");await dash.locator("#checkGpu").click();await dash.locator("#connectionStatus").filter({hasText:"尚未啟動 Novelia 翻譯"}).waitFor();
 await dash.waitForTimeout(2700);assert.match(await dash.locator("#connectionStatus").textContent(),/尚未啟動 Novelia/);
 await dash.evaluate(()=>helperMock.mode="offline");await dash.locator("#localStatus").filter({hasText:"無法連接本機助手"}).waitFor();
 assert.equal(await dash.evaluate(()=>helperMock.calls.filter(x=>x==="start").length),1);
 // Shared translator still works with no local assistant.
 const sharedCard=dash.locator("#translators .listrow").filter({hasText:"https://sakura-share.one"});
 await sharedCard.getByRole("button",{name:"測試翻譯器",exact:true}).click();await sharedCard.getByText("測試成功",{exact:false}).waitFor();
 await sharedCard.getByRole("button",{name:"測試成功後啟動翻譯"}).click();await sharedCard.getByText("運作中",{exact:false}).waitFor();
 await sharedCard.getByRole("button",{name:"停止翻譯",exact:true}).click();await sharedCard.locator(".chip").filter({hasText:"停止"}).waitFor();
 await dash.getByRole("button",{name:"新增翻譯器",exact:true}).click();
 await dash.locator("#trName").fill("Temp3");await dash.locator("#trUrl").fill("http://127.0.0.1:65502");await dash.locator("#trConcurrency").fill("4");await dash.locator("#saveTranslator").click();
 const dc=dash.locator("#translators .listrow").filter({hasText:"Temp3"});await dc.getByText("目前／同時翻譯數 0 / 4",{exact:false}).waitFor();
 await dc.getByRole("button",{name:"修改翻譯器"}).click();
 const dcHost=dash.locator("#translators .translator-card").filter({hasText:"Temp3"});
 await dcHost.locator("#editor").waitFor();await dash.locator("#trConcurrency").fill("2");await dash.locator("#trConcurrency").focus();
 await dash.waitForTimeout(3200);assert.equal(await dash.locator("#trConcurrency").inputValue(),"2");assert.equal(await dash.evaluate(()=>document.activeElement.id),"trConcurrency");
 await dash.locator("#saveTranslator").click();await dc.getByText("目前／同時翻譯數 0 / 2",{exact:false}).waitFor();await dcHost.locator(".edit-result").filter({hasText:"已儲存"}).waitFor();
 await dc.getByRole("button",{name:"試翻一小段"}).click();await page.getByRole("dialog").waitFor();await page.getByRole("button",{name:"关闭"}).click();
 dash.once("dialog",d=>d.accept());await dc.getByRole("button",{name:"刪除翻譯器"}).click();await dc.waitFor({state:"detached"});
 await dash.getByRole("button",{name:"設定",exact:true}).click();
 await dash.locator("#themePreset").selectOption("night");assert.equal(await dash.evaluate(()=>document.documentElement.style.getPropertyValue("--page")),"#111827");
 await dash.locator("#themeAuto").fill("#aa5500");assert.equal(await dash.locator("#themePreset").inputValue(),"custom");await dash.locator("#saveTheme").click();
 await dash.locator("#themeStatus").filter({hasText:"配色已儲存"}).waitFor();await dash.reload();
 await dash.waitForFunction(()=>document.documentElement.style.getPropertyValue("--auto")==="#aa5500");
 assert.equal(errors.length,0,errors.join("\n"));
 console.log("Chromium extension dashboard: pairing feedback and persistence, no local assistant required for shared translation, test/start/stop/add/edit/trial/delete passed.");
}finally{await browser.close()}})().catch(e=>{console.error(e);process.exitCode=1});

