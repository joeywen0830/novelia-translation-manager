"use strict";
const $=id=>document.getElementById(id), WORKSPACE="https://n.novelia.cc/workspace/sakura-pipeline", FAVORITE="https://n.novelia.cc/favorite/local/default";
const defaults={precheck:true,monitor:true,interval:60,retries:2,testTimeout:90};
let prefs={...defaults},pairCode="",records=[],profiles=[],jobs=[],passwords=new Map(),siteBusy=false,cancelled=false,busy=false,activeScan=0,health=new Map();
const labels={connecting:"連線中",ready:"等待確認",connected:"已連線",trust:"需確認主機身分",error:"異常",stopped:"已停止",stopping:"停止中",reconnecting:"重連中"};
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function el(tag,text,cls){const n=document.createElement(tag);if(text!==undefined)n.textContent=text;if(cls)n.className=cls;return n}
function btn(label,action,cls){const b=el("button",label,cls);b.type="button";b.addEventListener("click",()=>Promise.resolve(action()).catch(e=>{$("localStatus").textContent=e.message}));return b}
function parseCommand(s){const m=s.trim().match(/^ssh\s+(?:-p\s+(\d+)\s+([\w.-]+)@([\w.-]+)|([\w.-]+)@([\w.-]+)\s+-p\s+(\d+))$/i);if(!m)throw Error("請貼上 AutoDL 網站提供的 SSH 登入指令");const [p,u,h]=m[1]?[m[1],m[2],m[3]]:[m[6],m[4],m[5]];if(+p<1||+p>65535||h.startsWith("-"))throw Error("登入指令格式不正確");return [p,u,h]}
function preview(){try{const [p,u,h]=parseCommand($("command").value),port=Number($("port").value);if(!Number.isInteger(port)||port<1024||port>65535||port===18766)throw Error("請輸入 1024 到 65535 之間的連接埠，不可使用 18766");$("preview").textContent="在 Novelia 新增或設定翻譯器時使用這個網址：http://127.0.0.1:"+port;$("technicalPreview").textContent="ssh -N -L 127.0.0.1:"+port+":127.0.0.1:6006 -p "+p+" "+u+"@"+h}catch(e){$("preview").textContent=$("command").value.trim()?e.message:"請先貼上 AutoDL 登入指令。";$("technicalPreview").textContent=""}}
for(const id of ["command","port"])$(id).addEventListener("input",preview);
$("command").addEventListener("input",()=>{$("password").value=""});
$("showPassword").addEventListener("change",()=>$("password").type=$("showPassword").checked?"text":"password");
function view(name){for(const p of document.querySelectorAll("[data-panel]"))p.hidden=p.dataset.panel!==name;for(const b of document.querySelectorAll("[data-view]"))b.classList.toggle("primary",b.dataset.view===name);if(name==="youdao")scanYoudao()}
for(const b of document.querySelectorAll("[data-view]"))b.addEventListener("click",()=>view(b.dataset.view));
async function initSettings(){const p=await chrome.storage.local.get("ntmPrefs");prefs={...defaults,...p.ntmPrefs};for(const k of Object.keys(defaults)){if(typeof defaults[k]==="boolean")$(k).checked=!!prefs[k];else $(k).value=prefs[k]}}
$("saveSettings").addEventListener("click",async()=>{prefs={precheck:$("precheck").checked,monitor:$("monitor").checked,interval:Math.max(30,Math.min(600,Number($("interval").value)||60)),retries:Math.max(0,Math.min(5,Number($("retries").value)||0)),testTimeout:Math.max(5,Math.min(120,Number($("testTimeout").value)||90))};await chrome.storage.local.set({ntmPrefs:prefs});$("settingsStatus").textContent="已儲存。AutoDL 自動檢查設定將在下一次連線時生效。"});
function webpage(action,arg){
  if(location.origin!=="https://n.novelia.cc"||location.pathname.replace(/\/$/,"")!=="/workspace/sakura-pipeline")return {error:"請先開啟 Sakura 工作區"};
  const list=document.querySelector('ul[aria-label="翻译器列表"]');if(!list)return {error:"找不到翻譯器清單，請重新整理 Novelia"};
  const usable=b=>!!b&&!b.disabled&&b.getAttribute("aria-busy")!=="true"&&b.getAttribute("aria-disabled")!=="true";
  const labels={start:"启动",stop:"停止",test:"测试",trial:"试译",edit:"设置",remove:"删除"};
  const read=()=>{
    const rows=Array.from(list.querySelectorAll(":scope > li"));
    return {rows,map:rows.map((row,i)=>{
      const title=row.querySelector("div.text-default"),source=Array.from(row.querySelectorAll("span")).find(s=>/^https?:\/\/[^\s]+$/.test(s.textContent.trim())),url=source?.textContent.trim()||"";
      const name=url&&title?title.textContent.split(url)[0].trim():"未辨識";
      const by=a=>row.querySelector('button[aria-label="'+labels[a]+'"]');
      const count=(row.innerText.match(/\b(\d+)\s*\/\s*(\d+)\b/)||[]);
      let group="other";try{const u=new URL(url);if(u.hostname==="sakura-share.one")group="share";else if(["127.0.0.1","localhost"].includes(u.hostname)&&/^autodl(?:\b|[-_\d])/i.test(name))group="auto"}catch{}
      const available=Object.fromEntries(Object.keys(labels).map(a=>[a,usable(by(a))]));
      return {i,name,url,group,state:by("stop")?"running":by("start")?"stopped":"unknown",count:count[0]||"",concurrency:count[2]?Number(count[2]):null,available,disabled:!usable(by("start")||by("stop"))}
    })}
  };
  const first=read(),map=first.map,rows=first.rows;
  if(action==="list")return {rows:map};
  if(!["start","stop","test","trial","edit","add","remove"].includes(action))return {error:"未知操作"};
  const same=(r,t)=>r&&t&&r.name===t.name&&r.url===t.url;
  let t=null,b=null;
  if(action!=="add"){
    t=map[arg?.i];
    if(!same(t,arg)||!t.url||t.name==="未辨識"||map.filter(r=>same(r,t)).length!==1)return {error:"找不到唯一對應的翻譯器，請重新整理清單"};
    if(action==="start"&&t.state==="running"||action==="stop"&&t.state==="stopped")return {ok:true,skipped:true};
    b=rows[t.i].querySelector('button[aria-label="'+labels[action]+'"]');
    if(!usable(b))return {error:"這個按鈕目前無法使用，請稍後再試"};
  }
  const pause=ms=>new Promise(r=>setTimeout(r,ms));
  async function until(fn,ms=3000){const end=Date.now()+ms;do{const v=fn();if(v)return v;await pause(60)}while(Date.now()<end);return null}
  const dialogs=()=>Array.from(document.querySelectorAll('[role="dialog"]')).filter(d=>d.getAttribute("data-state")!=="closed");
  if(action==="start"||action==="stop"){if(dialogs().length)return {error:"請先關閉 Novelia 的對話視窗"};b.click();return {ok:true}}
  if(action==="trial")return (async()=>{
    if(dialogs().length)return {error:"請先關閉 Novelia 的對話視窗"};
    b.click();const d=await until(()=>dialogs().find(x=>/试译|試譯/.test(x.textContent)));return d?{ok:true}:{error:"未能確認試譯視窗已開啟，請到 Novelia 查看"}
  })();
  if(action==="remove")return (async()=>{
    if(t.state!=="stopped")return {error:"請先停止這個翻譯器再刪除"};
    if(dialogs().length)return {error:"請先關閉 Novelia 的對話視窗"};
    b.click();const gone=await until(()=>!read().map.some(r=>same(r,t)));
    return gone?{ok:true}:{error:"尚未確認刪除，請到 Novelia 查看是否有確認視窗"}
  })();
  if(action==="add"||action==="edit")return (async()=>{
    if(dialogs().length)return {error:"請先關閉 Novelia 已開啟的對話視窗"};
    if(t&&t.state!=="stopped")return {error:"請先停止這個翻譯器再修改設定"};
    const name=String(arg?.config?.name||"").trim(),url=String(arg?.config?.url||"").trim(),n=Number(arg?.config?.concurrency);
    if(!name||name.length>120||!Number.isInteger(n)||n<1||n>100)return {error:"請填寫名稱及 1～100 的同時翻譯數"};
    try{const u=new URL(url);if(!["http:","https:"].includes(u.protocol)||u.username||u.password||u.hash)throw Error()}catch{return {error:"請填寫有效的 http:// 或 https:// 翻譯器網址"}}
    if(map.some(r=>r!==t&&r.name===name))return {error:"這個名稱已被使用，請換一個名稱"};
    if(action==="add"){
      const candidates=Array.from(document.querySelectorAll("main button")).filter(x=>x.textContent.trim()==="添加"&&usable(x));
      if(candidates.length!==1)return {error:"無法辨認原站的新增翻譯器按鈕"};
      b=candidates[0];
    }
    b.click();
    const heading=action==="add"?"添加Sakura翻译器":"更新Sakura翻译器";
    const d=await until(()=>dialogs().find(x=>x.querySelector('[role="heading"],h2,h3')?.textContent.trim()===heading));
    if(!d)return {error:"未能開啟原站設定視窗"};
    const bad=message=>({error:message+"；原站視窗保留供你確認，未自動重試"});
    const field=d.querySelector('input[name="id"]'),endpoint=d.querySelector('input[name="endpoint"]'),spin=d.querySelector('input[role="spinbutton"]');
    const send=Array.from(d.querySelectorAll("button")).filter(x=>x.textContent.trim()===(action==="add"?"添加":"更新"));
    if(!field||!endpoint||!spin||send.length!==1)return bad("原站設定欄位已改變");
    if(t&&(field.value!==t.name||endpoint.value!==t.url))return bad("原站開啟的不是所選翻譯器");
    const set=(e,v)=>{Object.getOwnPropertyDescriptor(HTMLInputElement.prototype,"value").set.call(e,v);e.dispatchEvent(new Event("input",{bubbles:true}));e.dispatchEvent(new Event("change",{bubbles:true}))};
    set(field,name);set(endpoint,url);
    const current=()=>Number(spin.getAttribute("aria-valuenow"));
    for(let i=0;i<100&&current()!==n;i++){
      const old=current(),step=d.querySelector('button[aria-label="'+(old<n?"增加":"减少")+'"]');
      if(!Number.isInteger(old)||!usable(step))return bad("同時翻譯數無法調整");
      step.click();if(!await until(()=>current()===old+(old<n?1:-1),700))return bad("原站未接受同時翻譯數");
    }
    if(field.value!==name||endpoint.value!==url||current()!==n||!usable(send[0])||[field,endpoint,spin].some(e=>e.getAttribute("aria-invalid")==="true"))return bad("設定尚未通過原站檢查");
    send[0].click();
    const saved=await until(()=>!dialogs().includes(d)&&read().map.some(r=>r.name===name&&r.url===url&&r.concurrency===n),5000);
    return saved?{ok:true}:{error:"尚未確認儲存結果，請到 Novelia 查看，勿重複新增"};
  })();
  // Novelia's real test toast can change from loading to a translation sample.
  // Inspect individual toast elements, not aggregate regions or stale announcements.
  if(dialogs().length)return {error:"請先關閉 Novelia 的對話視窗"};
  if(rows.some((r,i)=>i!==t.i&&!usable(r.querySelector('button[aria-label="测试"]'))&&r.querySelector('button[aria-label="测试"]')?.getAttribute("aria-busy")==="true"))return {error:"其他翻譯器正在測試，請等候完成"};
  const notices=()=>Array.from(document.querySelectorAll('[role="region"][aria-label*="通知"] li[data-status]'));
  if(notices().some(x=>x.getAttribute("data-status")==="loading"&&/正在测试翻译器|正在測試翻譯器/.test(x.innerText)))return {error:"Novelia 正在測試另一個翻譯器，請等候完成"};
  return new Promise(resolve=>{
    const snapshot=x=>[x.getAttribute("data-status"),(x.innerText||x.textContent||"").trim()];
    const before=new Map(notices().map(x=>[x,snapshot(x).join("|")]));
    let finished=false,timer,observer;
    const finish=(status,message)=>{if(finished)return;finished=true;clearTimeout(timer);observer.disconnect();resolve({ok:true,status,message:message.slice(0,500)})};
    const inspect=()=>{for(const x of notices()){
      const [status,txt]=snapshot(x);if(!txt||before.get(x)===status+"|"+txt)continue;
      if(status==="loading")continue;
      const testError=/^(?:翻译器错误|翻譯器錯誤|测试失败|測試失敗|测试错误|測試錯誤)/.test(txt);
      if(testError)return finish("fail",txt);
      const sample=/^原文\s*[:：][\s\S]+(?:译文|譯文)\s*[:：]\s*\S/.test(txt);
      const explicit=/^(?:测试|測試|翻译器测试|翻譯器測試)\s*(?:成功|正常|通过|通過)/.test(txt);
      if((sample&&["success","info","default"].includes(status))||(status==="success"&&explicit))return finish("pass",txt);
    }};
    observer=new MutationObserver(inspect);observer.observe(document.body,{childList:true,subtree:true,characterData:true,attributes:true,attributeFilter:["data-status","data-state"]});
    timer=setTimeout(()=>finish("unknown","等候測試結果逾時。翻譯器可能仍在測試；請到 Novelia 確認，不會自動啟動。"),Math.max(5,Math.min(120,arg.timeout||90))*1000);
    try{b.click();inspect()}catch{finish("fail","無法按下原站測試按鈕")}
  });
}
async function page(action,arg,tabId){const id=Number(tabId||$("tabs").value);if(!id)throw Error("請先開啟 Sakura 工作區");const result=await chrome.scripting.executeScript({target:{tabId:id},func:webpage,args:[action,arg||null]});const d=result[0]?.result;if(!d||d.error)throw Error(d?.error||"無法讀取工作區");return d}
async function scanTabs(){const prev=$("tabs").value,ts=(await chrome.tabs.query({url:"https://n.novelia.cc/workspace/sakura-pipeline*"})).filter(t=>new URL(t.url).pathname.replace(/\/$/,"")==="/workspace/sakura-pipeline");$("tabs").replaceChildren();if(!ts.length){$("tabs").append(new Option("尚未開啟工作區",""));records=[];renderRows();$("siteStatus").textContent="請開啟 Sakura 工作區並登入。";return}
for(const t of ts)$("tabs").append(new Option(t.title+" · "+t.id,t.id));if(ts.some(t=>String(t.id)===prev))$("tabs").value=prev;await scanRows()}
function key(r,tid=$("tabs").value){return [tid,r.i,r.name,r.url].join("|")}
async function scanRows(){const seq=++activeScan,tid=$("tabs").value;try{const d=await page("list",null,tid);if(seq!==activeScan)return;records=d.rows;renderRows();renderJobs();$("siteStatus").textContent="共 "+records.length+" 個翻譯器（共享 "+records.filter(x=>x.group==="share").length+"；AutoDL "+records.filter(x=>x.group==="auto").length+"）"}catch(e){if(seq!==activeScan)return;records=[];renderRows();$("siteStatus").textContent=e.message}}
function renderRows(){const box=$("translators");box.replaceChildren();for(const r of records.filter(r=>$("translatorFilter").value==="all"||r.group===$("translatorFilter").value)){const row=el("div",undefined,"listrow"),info=el("div"),h=el("strong",r.name);h.append(el("span",r.state==="running"?"運作中":r.state==="stopped"?"停止":"未知","chip "+(r.state==="running"?"connected":"")));const s=health.get(key(r));info.append(h,el("small",r.url+" · 目前／同時翻譯數 "+(r.count||"未知")));if(s)info.append(el("small",({pass:"測試成功",fail:"測試失敗",unknown:"未確認",testing:"測試中"}[s.status]||s.status)+" · "+s.message));const a=el("div",undefined,"actions");for(const [act,title] of [["start",prefs.precheck?"測試成功後啟動":"啟動"],["stop","停止"],["test","測試"],["trial","試翻一小段"],["override","不測試，直接啟動"]]){const b=btn(title,()=>siteAction([r],act));b.disabled=siteBusy||!r.url||r.name==="未辨識"||!r.available?.[act==="override"?"start":act];a.append(b)}const edit=btn("修改設定",()=>openEditor(r));edit.disabled=siteBusy||r.state!=="stopped"||!r.available?.edit;const del=btn("刪除",()=>removeTranslator(r));del.disabled=siteBusy||r.state!=="stopped"||!r.available?.remove;a.append(edit,del);row.append(info,a);box.append(row)}$("addTranslator").disabled=siteBusy||!$("tabs").value;for(const b of document.querySelectorAll("[data-batch]"))b.disabled=siteBusy;$("cancelBatch").disabled=!siteBusy}
async function testRow(r,tid){health.set(key(r,tid),{status:"testing",message:"等待 Novelia 測試結果（共享可能需要等待一段時間）"});$("siteStatus").textContent="正在測試 "+r.name+"，請稍候…";renderRows();let d;try{d=await page("test",{...r,timeout:prefs.testTimeout},tid)}catch(e){d={status:"fail",message:e.message}}health.set(key(r,tid),{status:d.status||"unknown",message:d.message||"Novelia 尚未確認結果"});renderRows();return d.status==="pass"}
async function siteAction(rows,action){if(siteBusy)return;if(action==="override"&&!confirm("未經測試或尚未辨識到測試成功。確認仍要啟動？"))return;siteBusy=true;cancelled=false;renderRows();const tid=$("tabs").value;let sent=0,skipped=0,failed=0,verified=0,lastError="";
try{for(const r of rows){if(cancelled)break;try{
    if(action==="test"){if(await testRow(r,tid))verified++;else failed++;sent++;continue}
    if(action==="start"&&r.state==="running"){skipped++;continue}
    if(action==="start"&&prefs.precheck&&!(await testRow(r,tid))){failed++;continue}
    if(cancelled)break;
    const act=action==="override"?"start":action,d=await page(act,r,tid);if(d.skipped){skipped++;continue}sent++;
    if(act==="trial"){await chrome.tabs.update(Number(tid),{active:true});verified++;break}
    let confirmed=false;for(let i=0;i<12;i++){await sleep(350);const n=(await page("list",null,tid)).rows[r.i];if(!n||n.name!==r.name||n.url!==r.url)break;if(n.state===(act==="start"?"running":"stopped")){verified++;confirmed=true;break}}if(!confirmed){failed++;lastError=r.name+"：尚未確認啟動或停止結果"}
}catch(e){failed++;lastError=e.message}await sleep(400)}}finally{siteBusy=false;await scanRows();$("siteStatus").textContent="已送出 "+sent+"；確認 "+verified+"；略過 "+skipped+"；未通過／失敗 "+failed+(cancelled?"；已取消剩餘操作":"")+(lastError?"；"+lastError:"")}}
document.querySelectorAll("[data-batch]").forEach(b=>b.addEventListener("click",()=>{const [g,a]=b.dataset.batch.split(":");siteAction(records.filter(r=>g==="all"||r.group===g),a)}));$("cancelBatch").onclick=()=>{cancelled=true;$("siteStatus").textContent="等待本次操作結束，不再送出新的操作"};
let editorTarget=null,editorTab="";
$("translatorFilter").onchange=renderRows;
function openEditor(r){
  if(siteBusy||!$("tabs").value)return;
  editorTarget=r?{...r}:null;editorTab=$("tabs").value;
  $("editor").hidden=false;$("editorTitle").textContent=r?"修改 "+r.name:"新增翻譯器";
  $("trName").value=r?.name||"";$("trUrl").value=r?.url||"";$("trConcurrency").value=r?.concurrency||1;
  $("editorStatus").textContent="";$("trName").focus();$("editor").scrollIntoView({block:"nearest"});
}
$("addTranslator").onclick=()=>openEditor(null);
$("cancelEditor").onclick=()=>{$("editor").hidden=true};
$("translatorForm").onsubmit=async e=>{
 e.preventDefault();if(siteBusy)return;
 if(editorTab!==$("tabs").value){$("editorStatus").textContent="Novelia 分頁已變更，請重新開啟編輯設定";return}
 const config={name:$("trName").value.trim(),url:$("trUrl").value.trim(),concurrency:Number($("trConcurrency").value)};
 siteBusy=true;renderRows();$("saveTranslator").disabled=true;$("cancelEditor").disabled=true;$("editorStatus").textContent="正在儲存到 Novelia，請稍候…";
 try{await page(editorTarget?"edit":"add",{...editorTarget,config},editorTab);$("editor").hidden=true;await scanRows();$("siteStatus").textContent="已確認 "+config.name+" 的設定成功儲存到 Novelia。";health.clear()}
 catch(e){$("editorStatus").textContent=e.message;await chrome.tabs.update(Number(editorTab),{active:true}).catch(()=>{})}
 finally{siteBusy=false;$("saveTranslator").disabled=false;$("cancelEditor").disabled=false;renderRows()}
};
async function removeTranslator(r){
 if(siteBusy||!confirm("刪除 Novelia 的翻譯器「"+r.name+"」？此操作不會停止 AutoDL 計費。"))return;
 const tid=$("tabs").value;siteBusy=true;renderRows();
 try{await page("remove",r,tid);await scanRows();$("siteStatus").textContent="已確認刪除 "+r.name;}
 catch(e){$("siteStatus").textContent=e.message}
 finally{siteBusy=false;renderRows()}
}
$("scan").onclick=scanTabs;$("tabs").onchange=scanRows;$("openWorkspace").onclick=async()=>{await chrome.tabs.create({url:WORKSPACE});$("siteStatus").textContent="開啟後請登入並重新整理清單"};
async function api(path,data={}){if(!pairCode)throw Error("請先輸入 NTM_Start.exe 顯示的驗證碼");let r;try{r=await fetch("http://127.0.0.1:18766/"+path,{method:"POST",headers:{"Authorization":"Bearer "+pairCode,"Content-Type":"application/json"},body:JSON.stringify(data),cache:"no-store",signal:AbortSignal.timeout(5000)})}catch{throw Error("無法連到本機助手，請確認 NTM_Start.exe 已開啟")}const d=await r.json();if(!r.ok)throw Error(d.error||"本機助手發生錯誤");return d}
function renderProfiles(){const prev=$("profiles").value;$("profiles").replaceChildren(new Option("建立新的連線設定",""));for(const p of profiles)$("profiles").append(new Option(p.name+" · "+p.port+(p.has_password?" · 已加密儲存密碼":""),p.port));if(profiles.some(p=>String(p.port)===prev))$("profiles").value=prev}
async function refreshJobs(){if(!pairCode||busy)return;busy=true;try{const d=await api("status");jobs=d.jobs;profiles=d.profiles;renderProfiles();renderJobs();$("localStatus").textContent="本機助手已連接 · "+jobs.filter(j=>j.state==="connected").length+" 台 AutoDL 已連線"+(d.dpapi?"":" · 此電腦不支援 Windows 密碼加密") }catch(e){$("localStatus").textContent=e.message;jobs=[];renderJobs()}finally{busy=false}}
$("pair").onclick=()=>{pairCode=$("token").value.trim();$("token").value="";refreshJobs()};
function pickProfile(p){$("name").value=p.name||"";$("port").value=p.port;$("command").value=p.command||"";$("password").value="";$("rate").value=p.rate||0;$("rememberCommand").checked=p.remember_command;$("rememberPassword").checked=p.remember_password;preview()}
$("profiles").onchange=()=>{const p=profiles.find(p=>p.port===Number($("profiles").value));if(p)pickProfile(p)};
function nextPort(){let p=6006;while(jobs.some(j=>j.port===p)||profiles.some(j=>j.port===p)||p===18766)p++;return p}
$("newSlot").onclick=()=>{$("profiles").value="";const n=nextPort();$("name").value="AutoDL-"+(n-6005);$("port").value=n;$("command").value="";$("password").value="";$("rate").value="0";$("rememberCommand").checked=true;$("rememberPassword").checked=true;preview()};
$("forget").onclick=async()=>{try{const port=Number($("port").value);if(!confirm("清除 "+port+" 這組連線的登入指令與密碼？不會停止 AutoDL 租用或計費。"))return;await api("forget",{port});for(const k of passwords.keys())if(k.startsWith(port+"|"))passwords.delete(k);$("command").value="";$("password").value="";preview();await refreshJobs()}catch(e){$("localStatus").textContent=e.message}};
const passKey=(p)=>p.port+"|"+p.command;
async function launch(p){const r=await api("start",p);for(const k of passwords.keys())if(k.startsWith(p.port+"|")&&k!==passKey(p))passwords.delete(k);if(p.password)passwords.set(passKey(p),p.password);return r}
function formData(){return {name:$("name").value,port:Number($("port").value),command:$("command").value.trim(),password:$("password").value,rate:Number($("rate").value),mode:$("mode").value,remember_command:$("rememberCommand").checked,remember_password:$("rememberPassword").checked,retries:prefs.retries,interval:prefs.interval,monitor:prefs.monitor}}
$("form").onsubmit=async e=>{e.preventDefault();const b=e.submitter;b.disabled=true;try{const p=formData();parseCommand(p.command);if(jobs.some(j=>j.port===p.port&&["connecting","connected","ready","reconnecting","stopping"].includes(j.state)))throw Error("這個連接埠還在使用中，請先中斷舊連線，再更換登入指令");await launch(p);$("password").value="";await refreshJobs()}catch(err){$("localStatus").textContent=err.message}finally{b.disabled=false}};
async function retryJob(j,approved){try{await launch({...j,approved,password:passwords.get(passKey(j))||""});await refreshJobs()}catch(e){pickProfile({...j,remember_command:j.remember_command,remember_password:j.remember_password});$("password").focus();throw e}}
async function copy(t){await navigator.clipboard.writeText(t);$("localStatus").textContent="已複製 "+t}
function renderJobs(){const box=$("jobs");box.replaceChildren();for(const j of jobs){const row=el("div",undefined,"listrow"),info=el("div"),h=el("strong",j.name);h.append(el("span",labels[j.state]||j.state,"chip "+j.state));const url="http://127.0.0.1:"+j.port;info.append(h,el("small",url+" · "+j.message));
if(j.gpus?.length)for(const gpu of j.gpus)info.append(el("div",gpu.name+" · 顯示卡記憶體 "+gpu.memory_used+"/"+gpu.memory_total+" MiB · 使用率 "+gpu.utilization+"%","details"));
else if(j.state==="ready")info.append(el("small","未取得顯卡資訊，請到 AutoDL 確認"));
if(j.service)info.append(el("small",(j.service.ok?"翻譯服務有回應":"翻譯服務沒有正常回應")+" · "+j.service.message));
if(j.port_ok!==null)info.append(el("small",j.port_ok?"本機連接埠可使用":"本機連接埠已被占用"));
if(j.rate>0)info.append(el("small","估計 ¥"+(Math.max(0,(Date.now()/1000-j.started)/3600)*j.rate).toFixed(2)+"（從本次檢查開始估算，非實際帳單）"));
if(j.save_warning)info.append(el("small",j.save_warning));
const a=el("div",undefined,"actions");a.append(btn("複製網址",()=>copy(url)));
if(j.state==="trust"){info.append(el("small","主機身分識別碼（SSH 指紋）："+j.fingerprint+(j.changed_key?"（識別碼已變更）":"")));a.append(btn("確認主機身分後連線",async()=>{if(confirm("請核對 AutoDL 主機的身分識別碼（SSH 指紋）：\n"+j.fingerprint+"\n確認正確才繼續"))await retryJob(j,j.fingerprint)},"primary"))}
if(j.state==="ready"){a.append(btn("確認顯卡，建立本機連線",async()=>{let override=false;if(!j.service?.ok||!j.gpus?.length){override=confirm("顯卡或翻譯服務檢查未完整通過，仍要建立本機連線嗎？");if(!override)return}await api("approve",{id:j.id,override});await refreshJobs()},"primary"))}
if(j.state==="connected"){a.append(btn("重新檢查翻譯服務",async()=>{await api("probe",{id:j.id});await refreshJobs()}));const matching=records.filter(r=>r.url.replace(/\/$/,"")===url||r.url.replace(/\/$/,"")==="http://localhost:"+j.port);if(matching.length){a.append(btn("測試 Novelia 翻譯器",()=>{view("sakura");return siteAction(matching,"test")}));a.append(btn("啟動 Novelia 翻譯器",()=>{view("sakura");return siteAction(matching,"start")},"primary"));a.append(btn("停止 Novelia 翻譯器",()=>siteAction(matching,"stop")))}else info.append(el("small","尚未找到對應 Novelia 翻譯器；請新增此網址並重新整理清單"))}
if(["connected","connecting","ready","reconnecting","stopping","trust"].includes(j.state)){const b=btn("中斷本機連線",async()=>{if(confirm("只會中斷本機連線，不會停止 AutoDL 計費。確定嗎？")){await api("stop",{id:j.id});await refreshJobs()}});b.disabled=j.state==="stopping";a.append(b)}
if(["error","stopped"].includes(j.state))a.append(btn("重新檢查",()=>retryJob(j)));
a.append(btn("編輯／更換資料",()=>{pickProfile({...j,remember_command:j.remember_command,remember_password:j.remember_password});$("password").focus()}));
row.append(info,a);box.append(row)}}
$("approveAll").onclick=async()=>{try{const ready=jobs.filter(j=>j.state==="ready"&&j.service?.ok&&j.gpus?.length);if(!ready.length)throw Error("目前沒有通過檢查且等待確認的 AutoDL 主機");if(!confirm("確認連接 "+ready.length+" 台已通過檢查的 AutoDL 主機？這不會開始 Novelia 翻譯。"))return;let n=0;for(const j of ready){try{await api("approve",{id:j.id});n++}catch{}}await refreshJobs();$("localStatus").textContent="已送出 "+n+" 台 AutoDL 主機的連線確認。"}catch(e){$("localStatus").textContent=e.message}};
$("stopAll").onclick=async()=>{try{if(confirm("中斷所有本機 AutoDL 連線？租用中的主機仍可能計費。")){await api("stop-all");await refreshJobs()}}catch(e){$("localStatus").textContent=e.message}};
async function scanYoudao(){const ts=await chrome.tabs.query({url:"https://n.novelia.cc/favorite/local*"});$("youdaoTabs").replaceChildren();for(const t of ts){if(/^\/favorite\/local(?:\/|$)/.test(new URL(t.url).pathname))$("youdaoTabs").append(new Option(t.title+" · "+t.id,t.id))}if(!$("youdaoTabs").options.length)$("youdaoTabs").append(new Option("請先開啟收藏頁",""))}
$("scanYoudao").onclick=scanYoudao;
$("openFavorite").onclick=()=>chrome.tabs.create({url:FAVORITE});
$("runYoudao").onclick=async()=>{try{const id=Number($("youdaoTabs").value);if(!id)throw Error("請先開啟收藏頁");await chrome.scripting.executeScript({target:{tabId:id},world:"MAIN",files:["youdao-runtime-2.0.0.js"]});await chrome.tabs.update(id,{active:true});$("youdaoStatus").textContent="已送出面板開啟指令，請在收藏頁確認。"}catch(e){$("youdaoStatus").textContent=e.message}};
setInterval(refreshJobs,2500);preview();initSettings();scanTabs();scanYoudao();


const RELEASE_REPO="joeywen0830/novelia-translation-manager";
let releaseUrl="";
$("currentVersion").textContent=chrome.runtime.getManifest().version;
function cmpVersion(a,b){const x=a.split(".").map(Number),y=b.split(".").map(Number);for(let i=0;i<3;i++){if(x[i]!==y[i])return x[i]-y[i]}return 0}
$("checkUpdate").onclick=async()=>{const b=$("checkUpdate");b.disabled=true;$("downloadUpdate").disabled=true;releaseUrl="";try{
 const r=await fetch("https://api.github.com/repos/"+RELEASE_REPO+"/releases?per_page=50",{cache:"no-store",signal:AbortSignal.timeout(10000)});if(!r.ok)throw Error("HTTP "+r.status);const all=await r.json();
 const valid=all.filter(x=>!x.draft&&!x.prerelease&&/^ntm-v\d+\.\d+\.\d+$/.test(x.tag_name)&&x.assets?.some(a=>a.name==="NTM-Portable-v"+x.tag_name.slice(5)+"-win-x64.zip")&&x.assets?.some(a=>a.name==="portable-manifest.json")).sort((a,b)=>cmpVersion(b.tag_name.slice(5),a.tag_name.slice(5)));
 if(!valid.length)throw Error("GitHub 尚未發布可下載的免安裝版本");
 const v=valid[0].tag_name.slice(5),newer=cmpVersion(v,chrome.runtime.getManifest().version)>0;
 $("updateStatus").textContent=newer?"發現新版 "+v+"；請使用 Update_NTM.cmd 安裝。":"目前已是最新免安裝版："+v;
 if(newer){releaseUrl="https://github.com/"+RELEASE_REPO+"/releases/tag/ntm-v"+v;$("downloadUpdate").disabled=false}
 }catch(e){$("updateStatus").textContent="檢查失敗："+e.message}finally{b.disabled=false}};
$("downloadUpdate").onclick=()=>{if(releaseUrl)chrome.tabs.create({url:releaseUrl})};
