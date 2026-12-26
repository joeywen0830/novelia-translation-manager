(function SakuraBookmarklet() {
"use strict";
const VERSION="1.3.1", ID="ntm-sakura-bookmarklet";
const allowed=()=>location.origin==="https://n.novelia.cc"&&location.pathname.replace(/\/$/,"")==="/workspace/sakura-pipeline";
if(!allowed()){alert("請開啟 Sakura 工作區");return}
const previous=document.getElementById(ID);
if(previous){previous.hidden=false;previous.dispatchEvent(new Event("ntm-reopen"));return}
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

const host=document.createElement("div");host.id=ID;
Object.assign(host.style,{position:"fixed",right:"18px",bottom:"18px",zIndex:"2147483646",width:"min(540px,calc(100vw - 36px))",maxHeight:"min(84vh,780px)"});
document.documentElement.append(host);
const shadow=host.attachShadow({mode:"open"});
const style=document.createElement("style");
style.textContent=":host{all:initial;font:14px/1.5 system-ui,sans-serif;color:#173f45}.panel{background:#fff;border:1px solid #9bbab5;border-radius:14px;box-shadow:0 6px 30px #0003;overflow:hidden;display:flex;flex-direction:column;max-height:min(84vh,780px)}.head{display:flex;justify-content:space-between;align-items:center;padding:10px 12px;background:#136d61;color:white;gap:8px}.head b{font-size:16px}.head>div{display:flex;gap:5px}.body{overflow:auto;padding:12px;background:#fff;color:#173f45}.bar{display:flex;gap:5px;flex-wrap:wrap;margin:8px 0}button{font:inherit;border:1px solid #b4c7c3;border-radius:6px;padding:5px 8px;background:#fff;color:#164b46;cursor:pointer}button:disabled{opacity:.45;cursor:default}button.primary{background:#146e60;color:#fff;border-color:#146e60}.head button{padding:2px 7px}.row{border-top:1px solid #e2e9e8;padding:8px 0;display:flex;gap:9px;align-items:flex-start}.info{min-width:0;flex:1}.info strong,.info small{display:block;overflow-wrap:anywhere}.info small{color:#52696b}.mark{font-size:12px;margin-left:6px;color:#185f52}.bad{color:#a4311e}.status{font-size:13px;color:#385c62;background:#edf5f3;padding:7px;border-radius:6px}.note{font-size:12px;color:#526d70;margin:8px 0}.checks{display:flex;gap:12px;align-items:center;flex-wrap:wrap}label{display:flex;align-items:center;gap:5px}select{font:inherit;padding:5px;border:1px solid #b4c7c3;border-radius:6px;color:#164b46;background:white}input[type=checkbox]{accent-color:#146e60} .editor{background:#f4faf8;padding:10px;border:1px solid #b4c7c3;border-radius:8px;margin-bottom:10px}.editor label{display:grid;gap:4px;margin:7px 0}.editor input{font:inherit;min-width:0;padding:6px;border:1px solid #b4c7c3;border-radius:6px} [hidden]{display:none!important}";
shadow.append(style);
const panel=document.createElement("div");panel.className="panel";shadow.append(panel);
const make=(tag,t,cls)=>{const n=document.createElement(tag);if(t!==undefined)n.textContent=t;if(cls)n.className=cls;return n};
const button=(t,fn,cls)=>{const b=make("button",t,cls);b.type="button";b.addEventListener("click",fn);return b};
const head=make("div",undefined,"head"),heading=make("b","NTM Sakura 智慧書籤 "+VERSION),headBtns=make("div"),body=make("div",undefined,"body");
headBtns.append(button("收合",()=>{body.hidden=!body.hidden;headBtns.firstChild.textContent=body.hidden?"展開":"收合"}),button("關閉",()=>{cancel=true;closed=true;clearInterval(timer);host.remove()}));
head.append(heading,headBtns);panel.append(head,body);
const status=make("div","等待讀取翻譯器清單","status"),toolbar=make("div",undefined,"bar"),checks=make("div",undefined,"checks"),list=make("div"),note=make("div","共享可直接使用；AutoDL 請先用本機助手連線。修改或刪除前請先停止該翻譯器。停止翻譯不會停止租用費用。","note");
const filter=make("select");for(const [v,t] of [["share","共享"],["auto","AutoDL"],["other","其他"],["all","全部"]]){const o=make("option",t);o.value=v;filter.append(o)}
const label=make("label","顯示");label.append(filter);
const preLabel=make("label"),pre=document.createElement("input");pre.type="checkbox";pre.checked=true;
try{pre.checked=localStorage.getItem("ntm.sakura.bookmarklet.precheck")!=="false"}catch{}
pre.onchange=()=>{try{localStorage.setItem("ntm.sakura.bookmarklet.precheck",String(pre.checked))}catch{}};
preLabel.append(pre,document.createTextNode("啟動前測試"));
checks.append(label,preLabel);body.append(status,checks,toolbar,list,note);
let records=[],selected=new Set(),health=new Map(),busy=false,cancel=false,closed=false;
const route=location.href;
const key=r=>[r.i,r.name,r.url].join("|"),visible=()=>records.filter(r=>filter.value==="all"||r.group===filter.value);
const sleep=ms=>new Promise(r=>setTimeout(r,ms));
function scan(announce=true){if(closed||!allowed()||location.href!==route){dispose();return}const d=webpage("list");if(d.error){records=[];status.textContent=d.error;render();return}records=d.rows;const keys=new Set(records.map(key));for(const k of selected)if(!keys.has(k))selected.delete(k);if(announce)status.textContent="共 "+records.length+" 個翻譯器 · 共享 "+records.filter(r=>r.group==="share").length+" · AutoDL "+records.filter(r=>r.group==="auto").length;render()}
const batchButtons=[];
function addBatch(t,fn,cls){const b=button(t,fn,cls);batchButtons.push(b);toolbar.append(b)}
addBatch("重新整理清單",()=>scan());addBatch("新增翻譯器",()=>openEditor(null),"primary");addBatch("勾選全部顯示項目",()=>{for(const r of visible())selected.add(key(r));render()});
addBatch("取消勾選",()=>{selected.clear();render()});
addBatch("測試勾選項目",()=>action(visible().filter(r=>selected.has(key(r))),"test"));
addBatch("啟動勾選項目",()=>action(visible().filter(r=>selected.has(key(r))),"start"),"primary");
addBatch("停止勾選項目",()=>action(visible().filter(r=>selected.has(key(r))),"stop"));
addBatch("啟動全部共享",()=>action(records.filter(r=>r.group==="share"),"start"),"primary");
addBatch("停止全部共享",()=>action(records.filter(r=>r.group==="share"),"stop"));
addBatch("測試所有 AutoDL",()=>action(records.filter(r=>r.group==="auto"),"test"));addBatch("啟動所有 AutoDL",()=>action(records.filter(r=>r.group==="auto"),"start"));addBatch("停止所有 AutoDL",()=>action(records.filter(r=>r.group==="auto"),"stop"));
const cancelBtn=button("取消剩餘操作",()=>{cancel=true;status.textContent="停止送出後續操作，等待目前測試結束"});toolbar.append(cancelBtn);
function render(){if(closed)return;list.replaceChildren();for(const r of visible()){
 const line=make("div",undefined,"row"),check=document.createElement("input");check.type="checkbox";check.checked=selected.has(key(r));check.disabled=busy;check.setAttribute("aria-label","選擇 "+r.name);check.onchange=()=>{if(check.checked)selected.add(key(r));else selected.delete(key(r))};
 const info=make("div",undefined,"info"),title=make("strong",r.name);title.append(make("span",r.state==="running"?"運作中":r.state==="stopped"?"已停止":"未知","mark"));info.append(title,make("small",r.url+" · 目前／同時翻譯數 "+(r.count||"未知")));const h=health.get(key(r));if(h)info.append(make("small",({pass:"測試成功",fail:"測試失敗",unknown:"未確認",testing:"測試中"}[h.status]||"")+" · "+h.message,h.status==="fail"?"bad":""));
 const controls=make("div",undefined,"bar");controls.style.margin="4px 0 0";
 for(const [a,t] of [["test","測試"],["trial","試翻一小段"],["start","啟動"],["stop","停止"],["override","不測試直接啟動"]]){
  const b=button(t,()=>action([r],a),a==="start"?"primary":"");b.disabled=busy||!r.url||r.name==="未辨識"||!r.available?.[a==="override"?"start":a];controls.append(b)}
 const edit=button("修改設定",()=>openEditor(r)),del=button("刪除",()=>removeTranslator(r));edit.disabled=busy||r.state!=="stopped"||!r.available?.edit;del.disabled=busy||r.state!=="stopped"||!r.available?.remove;controls.append(edit,del);info.append(controls);line.append(check,info);list.append(line)
 }for(const b of batchButtons)b.disabled=busy;cancelBtn.disabled=!busy;filter.disabled=busy;pre.disabled=busy}
async function test(r){health.set(key(r),{status:"testing",message:"等待 Novelia 測試結果，共享可能需要等待一段時間"});status.textContent="正在測試 "+r.name+"，請稍候…";render();let d;try{d=await webpage("test",{...r,timeout:90})}catch(e){d={status:"fail",message:e.message}}
 const h={status:d.status||"unknown",message:d.message||d.error||"無明確測試結果"};health.set(key(r),h);render();return h.status==="pass"}
async function action(rows,act){
 if(busy||closed||!allowed())return;if(!rows.length){status.textContent="請先勾選翻譯器";return}
 if(act==="override"&&!confirm("未經測試或未取得明確結果，仍然啟動？"))return;
 busy=true;cancel=false;render();let sent=0,ok=0,skipped=0,errors=0,lastError="";
 try{for(const r of rows){if(cancel||closed||!allowed()||location.href!==route)break;
   try{if(act==="test"){if(await test(r))ok++;else errors++;sent++;continue}
   if(act==="start"&&r.state==="running"||act==="stop"&&r.state==="stopped"){skipped++;continue}
   if(act==="start"&&pre.checked&&!(await test(r))){errors++;continue}
   if(cancel||closed||location.href!==route)break;
   const operation=act==="override"?"start":act,d=await webpage(operation,r);
   if(d.error){errors++;lastError=d.error;continue}if(d.skipped){skipped++;continue}sent++;
   if(operation==="trial"){ok++;body.hidden=true;headBtns.firstChild.textContent="展開";break}
   let confirmed=false;for(let i=0;i<12;i++){await sleep(350);if(closed||!allowed()||location.href!==route)break;const current=webpage("list").rows?.[r.i];if(!current||current.name!==r.name||current.url!==r.url)break;if(current.state===(operation==="start"?"running":"stopped")){ok++;confirmed=true;break}}if(!confirmed){errors++;lastError=r.name+"：尚未確認啟動或停止結果"}
   }catch(e){errors++;lastError=e.message}
   await sleep(400)
 }}finally{busy=false;if(!closed){scan(false);status.textContent="已送出 "+sent+" · 已確認 "+ok+" · 略過 "+skipped+" · 未通過／失敗 "+errors+(cancel?" · 已取消剩餘操作":"")+(lastError?" · "+lastError:"")}}
}
const editor=make("div",undefined,"editor");editor.hidden=true;body.insertBefore(editor,list);
let editorTarget=null;
const editorHeading=make("strong"),form=make("form"),editorStatus=make("div",undefined,"status");
function field(title,type){const l=make("label",title),i=make("input");i.type=type;i.required=true;l.append(i);form.append(l);return i}
const en=field("翻譯器名稱","text"),eu=field("翻譯器網址","url"),ec=field("同時翻譯數（併發數）","number");
en.maxLength=120;ec.min=1;ec.max=100;ec.step=1;
const save=make("button","儲存到 Novelia","primary");save.type="submit";
const cancelEditor=button("取消",()=>editor.hidden=true),editorButtons=make("div",undefined,"bar");
editorButtons.append(save,cancelEditor);form.append(make("div","1～100，請依顯卡性能及原站規則調整。","note"),editorButtons,editorStatus);editor.append(editorHeading,form);
function openEditor(r){if(busy)return;editorTarget=r?{...r}:null;editor.hidden=false;editorHeading.textContent=r?"修改 "+r.name:"新增翻譯器";en.value=r?.name||"";eu.value=r?.url||"";ec.value=r?.concurrency||1;editorStatus.textContent="";en.focus();editor.scrollIntoView({block:"nearest"})}
form.onsubmit=async e=>{
 e.preventDefault();if(busy||closed||!allowed())return;
 const config={name:en.value.trim(),url:eu.value.trim(),concurrency:Number(ec.value)};
 busy=true;render();save.disabled=true;cancelEditor.disabled=true;editorStatus.textContent="正在儲存到 Novelia…";
 try{const d=await webpage(editorTarget?"edit":"add",{...editorTarget,config});if(d.error)throw Error(d.error);editor.hidden=true;health.clear();scan(false);status.textContent="已確認 "+config.name+" 的設定成功儲存到 Novelia。"}
 catch(e){editorStatus.textContent=e.message;body.hidden=true;headBtns.firstChild.textContent="展開";alert(e.message)}
 finally{busy=false;save.disabled=false;cancelEditor.disabled=false;render()}
};
async function removeTranslator(r){if(busy||!confirm("刪除 Novelia 翻譯器「"+r.name+"」？此操作不會停止 AutoDL 計費。"))return;busy=true;render();try{const d=await webpage("remove",r);if(d.error)throw Error(d.error);scan(false);status.textContent="已確認刪除 "+r.name}catch(e){status.textContent=e.message}finally{busy=false;render()}}
filter.onchange=render;
function dispose(){closed=true;cancel=true;clearInterval(timer);host.remove()}
host.addEventListener("ntm-reopen",()=>{body.hidden=false;headBtns.firstChild.textContent="收合";if(!busy)scan()});
const timer=setInterval(()=>{if(!allowed()||location.href!==route||!host.isConnected){dispose();return}if(!busy)scan(false)},3000);
scan();
})();
